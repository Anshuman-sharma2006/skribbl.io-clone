# Doodle Club: How the Game Works

This guide explains the current implementation in simple terms. The server is
the source of truth for game rules and scores; clients send actions and render
the server's updates.

## 1. Architecture overview

The app has three main parts:

- **React client:** displays rooms, player controls, chat, scores, and the
  drawing canvas. `useGameSession` owns the live connection and turns incoming
  events into UI state.
- **Socket.IO connection:** carries player actions to the server and broadcasts
  room updates back to connected clients.
- **Node.js server:** Express serves health and public-room endpoints. Socket.IO
  handlers pass game actions to `RoomManager` and `GameService`. The server
  validates the actions and owns the in-memory rooms, game phases, scores, and
  drawing history.

### How the parts work together

```mermaid
flowchart LR
    U[Player action] --> UI[React UI]
    UI --> HOOK[useGameSession]
    HOOK -->|Socket.IO event| HANDLER[Server socket handler]
    HANDLER --> VALIDATE[Membership and rule checks]
    VALIDATE --> LOGIC[RoomManager or GameService]
    LOGIC -->|Private event or room broadcast| HOOK
    HOOK --> STATE[Client state]
    STATE --> VIEW[Canvas and game UI]
```

For strokes, the client transmits normalized points and the other clients draw
those points onto their own HTML canvases. For game actions, the server updates
the game model first, then sends public state or private information to the
appropriate players. This keeps clients synchronized without sending canvas
image files or trusting the browser to decide scores.

## 2. How drawing strokes travel between players

A drawing is sent as a sequence of small events, not as an image or a full
canvas screenshot. A stroke has a unique ID, normalized coordinates, a color,
and a brush size.

### Drawing flow

```mermaid
flowchart TD
    A[Drawer presses pointer on canvas] --> B[Client makes a stroke ID]
    B --> C[Client sends draw_start]
    C --> D[Server checks room, turn, and drawing phase]
    D --> E[Server validates and saves the action]
    E --> F[Server broadcasts draw_data to the room]
    F --> G[Each client adds the action to drawing history]
    G --> H[Canvas redraws all actions]
    I[Drawer moves pointer] --> J[Client sends draw_move points]
    J --> D
    K[Drawer releases pointer] --> L[Client sends draw_end]
    L --> D
```

### What happens at each step

1. On pointer-down, [DrawingCanvas.tsx](client/src/features/game/DrawingCanvas.tsx)
   creates a stroke ID and sends the starting point, brush color, and brush
   size.
2. Pointer positions are converted to numbers between `0` and `1`, relative
   to the canvas width and height. This lets different screen sizes draw the
   same shape in the same relative position.
3. While the pointer moves, the client sends points only when the pointer has
   moved a small amount. Pointer-up or pointer-cancel sends the end of the
   stroke.
4. [drawingHandlers.ts](server/src/sockets/handlers/drawingHandlers.ts) passes
   each event to [GameService.ts](server/src/services/GameService.ts). The
   server checks that the sender is a room member and is the current drawer
   during the drawing phase. It also validates coordinates, color, brush size,
   and stroke ID.
5. The server stores accepted actions in the room's in-memory drawing history
   and broadcasts them to everyone in the Socket.IO room, including the
   drawer.
6. Each client adds received actions to its history. The canvas clears its
   drawing area and replays the action list: start points create strokes,
   move points draw line segments, and end actions close the active stroke.
   Canvas resizing also triggers a redraw.

### Clearing, undo, and joining mid-game

- **Clear:** the drawer can clear the room's drawing history; the server
  broadcasts `canvas_clear`.
- **Undo:** the server removes the most recently started stroke and broadcasts
  its ID; each client removes that stroke's actions and redraws.
- **Canvas sync:** a client can request `get_canvas_state`. The server sends
  the saved actions to that client, such as when restoring a player's session.
- Drawing history is held in server memory and is capped at 5,000 actions per
  room.

Relevant code: [DrawingCanvas.tsx](client/src/features/game/DrawingCanvas.tsx),
[useGameSession.ts](client/src/hooks/useGameSession.ts),
[drawingHandlers.ts](server/src/sockets/handlers/drawingHandlers.ts),
[GameService.ts](server/src/services/GameService.ts), and
[Room.ts](server/src/models/Room.ts).

## 3. How rounds, turns, and scores work

### Game flow

```mermaid
flowchart TD
    A[Host starts game] --> B[Server records players in turn order]
    B --> C[First player becomes drawer]
    C --> D[Server sends word choices to drawer only]
    D --> E{Drawer chooses in time?}
    E -- No --> H[End round]
    E -- Yes --> F[Drawing phase and round timer starts]
    F --> G{Everyone guessed or time expired?}
    G -- No --> F
    G -- Yes --> H
    H --> I{More configured rounds?}
    I -- Yes --> J[Advance drawer and clear canvas]
    J --> C
    I -- No --> K[Game over and leaderboard]
```

### Phases and turn order

The game uses these phases: `lobby`, `word_selection`, `drawing`,
`round_end`, and `game_over`.

1. The host starts the game. The server requires at least two players and
   captures their current order as the drawer order.
2. The first player in that order draws first. Each configured round advances
   the drawer by one position, wrapping back to the first player when needed.
   In this implementation, the `rounds` setting is the total number of turns
   in the game; it is not multiplied by the number of players.
3. The server selects unique word choices from the bundled
   [words.json](server/src/data/words.json) data and sends them only to the
   drawer. The drawer has 15 seconds to choose.
4. When the drawer chooses an offered word, the server starts the configured
   drawing timer and sends the secret word only to the drawer. Other players
   receive public game state, such as the word mask, word length, drawer, and
   remaining time.
5. Hints are revealed on a timer when enabled. Hidden-word mode does not
   reveal letters; combination mode reveals two letters per hint, while normal
   mode reveals one.
6. The round ends when everyone eligible has guessed correctly or the drawing
   timer expires. The server reveals the word, publishes scores, clears the
   canvas, and either starts the next turn or ends the game.

### Scoring

- A correct guess can score only once per player per round. The drawer cannot
  guess their own word.
- Guessers receive points based on the time left: approximately 500 points at
  the beginning, decreasing with time, with a minimum of 100.
- Scores live on the server's player objects and are included in public game
  state and the final leaderboard.

The core rules are in [Game.ts](server/src/models/Game.ts), while
[GameService.ts](server/src/services/GameService.ts) runs the timers, sends
events, and advances rounds.

## 4. How WebSockets keep clients in sync

The app uses Socket.IO, with typed client/server event definitions. By default,
Socket.IO starts with HTTP long-polling and upgrades to WebSocket when the
connection supports it.

### Event flow

```mermaid
flowchart LR
    A[Client UI] --> B[useGameSession]
    B --> C[Socket.IO client]
    C <-->|events| D[Socket.IO server]
    D --> E[Socket handler]
    E --> F[RoomManager or GameService]
    F --> G{Who should receive update?}
    G -- All room members --> H[Broadcast to room]
    G -- Private information --> I[Send to one socket]
    H --> C
    I --> C
    C --> B
    B --> A
```

- The browser connects to the server URL and listens for events such as
  `game_state`, `draw_data`, `round_end`, and `chat_message`.
- The client sends actions such as `guess`, `draw_start`, and `draw_move`.
  Socket handlers look up the sender's room membership and pass work to the
  game services.
- Room-wide updates are broadcast to the room. Private information, such as
  word choices and the drawer's selected word, is sent only to the drawer's
  socket.
- Request/response actions can use acknowledgements. The server returns
  success or a structured error; the client displays errors rather than
  treating rejected actions as successful.
- On disconnect, the client retries the connection. A player's resume token is
  held in browser session storage; the server gives disconnected players up
  to 30 seconds to reconnect and restores their game and canvas state.

Event shapes are defined in [events.ts](server/src/types/events.ts) and
[game.ts](client/src/types/game.ts). Connection and reconnect behavior is in
[socket.ts](client/src/services/socket.ts),
[useGameSession.ts](client/src/hooks/useGameSession.ts), and
[SocketManager.ts](server/src/sockets/SocketManager.ts).

## 5. How word matching works

Before comparing a guess, the server:

1. Requires the message to be a string.
2. Removes whitespace at the beginning and end.
3. Changes it to lowercase.
4. Replaces repeated internal whitespace with a single space.
5. Compares the result with the selected word using exact equality.

For example, `  RED   FOX ` matches `red fox`. `red` does **not** match
`red fox`: partial or substring matching is not implemented.

```mermaid
flowchart TD
    A[Player submits guess] --> B[Trim and normalize spaces]
    B --> C[Convert to lowercase]
    C --> D{Exactly equals secret word?}
    D -- Yes --> E[Award points once and notify room]
    D -- No --> F[Show incorrect feedback to sender]
    F --> G[Publish guess as a chat entry]
```

The comparison is in `normalizeWord` and `Game.isCorrectGuess` in
[validation.ts](server/src/utils/validation.ts) and
[Game.ts](server/src/models/Game.ts). Incorrect guesses are not marked
correct; they are sent through the normal guess/chat feedback path in
[GameService.ts](server/src/services/GameService.ts).

## 6. Deployment setup and constraints

### Current deployment configuration

| Part | Configuration in this repository |
| --- | --- |
| Client | Vite/React app. [vercel.json](client/vercel.json) rewrites routes to `/` so client-side routes can load. |
| Server | Render web service described by [render.yaml](server/render.yaml), with `server` as its root directory. |
| Server build/start | Render runs `npm ci --include=dev && npm run build`, then `npm start`. |
| Health check | Render checks `/api/health`; the server also exposes `/api/rooms` for public room listings. |
| Server port | Reads the platform `PORT`; defaults to `3001` for local development. |
| Client server URL | Reads `VITE_SERVER_URL`; if unset, it uses `http://localhost:3001`. |
| CORS | Reads `CORS_ORIGIN`; it accepts `*` by default or a comma-separated list of allowed origins. |

### Important constraints and production settings

- **Set the production server URL in the client build.** Configure
  `VITE_SERVER_URL` to the deployed server's HTTPS URL. The default points to
  localhost and will not connect users' browsers to the deployed server.
- **Restrict CORS for production.** Set `CORS_ORIGIN` to the client site's
  origin (or comma-separated allowed origins), rather than leaving the
  wildcard default.
- **Room/game data is memory-only.** Rooms, scores, drawing history, bans,
  reports, and votes are kept in server process memory. They disappear when
  the process restarts or is redeployed; there is no database persistence.
- **The server is not ready for multi-instance scaling as-is.** Each server
  process has its own in-memory rooms and Socket.IO connections. Multiple
  instances would need shared game state and a Socket.IO adapter (and suitable
  connection/session routing) to keep players in the same room.
- **HTTPS must match HTTPS.** A deployed HTTPS client should connect to an
  HTTPS/WSS server URL; browsers block insecure active connections from secure
  pages.
- **The Render manifest selects the free plan.** Free-plan availability,
  sleep behavior, quotas, and limits are controlled by Render and can change;
  check the provider's current terms when deploying.

The server creates Express and Socket.IO on the same HTTP server in
[server.ts](server/src/server.ts). Runtime port and CORS defaults are in
[env.ts](server/src/config/env.ts), and the client URL is selected in
[socket.ts](client/src/services/socket.ts).

## 7. Code walkthrough readiness

Use this short path to explain the code from a player's action to what the
other players see:

1. **Start in the UI:** `GameScreen` composes the active game interface.
   `DrawingCanvas` handles pointer input and draws the action history.
2. **Follow state and events:** `useGameSession` creates the socket, sends
   client events, and listens for server updates. The shared event types show
   the payloads each side expects.
3. **Follow the server entry point:** `server.ts` creates the Express app,
   attaches Socket.IO, and registers the socket handlers.
4. **Follow validation:** drawing and game handlers identify the room member
   and call `GameService`, which enforces the active phase and drawer rules.
5. **Follow game rules:** `Game` contains phases, round progression, hint
   behavior, guess comparison, and scoring. `Room` owns players and the active
   game; `RoomManager` looks up and manages rooms.
6. **Follow the response:** `GameService` emits a private event to one socket
   or broadcasts a public update to the room. `useGameSession` updates client
   state, and React renders the result.

### Tech choices in plain language

| Choice | Why it fits this game |
| --- | --- |
| React | Builds the screen from reusable UI components and updates them when game state changes. |
| TypeScript | Gives the client and server explicit types for game state and socket event payloads. |
| HTML canvas | Renders many small stroke segments efficiently and supports drawing at different screen sizes. |
| Socket.IO | Provides room-based real-time messaging, acknowledgements, reconnect behavior, and WebSocket upgrade support. |
| Express | Provides small HTTP endpoints for health checks and public-room listings alongside Socket.IO. |
| In-memory room state | Keeps the prototype simple and responsive without a database; it also means rooms disappear on server restart. |

### Questions to be ready for

- **Why send points instead of an image?** Stroke events are small, replayable,
  and can be rendered at each player's canvas size.
- **Why is the server authoritative?** It prevents clients from choosing their
  own scores, secret words, or drawing permissions.
- **How is the secret word kept private?** Word choices and the selected word
  are sent only to the drawer; the rest of the room receives masked public
  state.
- **What happens when someone disconnects?** The client attempts to reconnect
  with a session token. The server keeps a disconnected player's seat for a
  limited grace period and sends their current game and canvas state after a
  successful resume.
- **What would need to change to scale across multiple server instances?**
  Rooms and game state would need shared persistence, and Socket.IO would need
  a shared adapter so broadcasts reach clients connected to other instances.
