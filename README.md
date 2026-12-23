# Doodle Club

Doodle Club is a real-time multiplayer drawing and guessing game. The client
uses React, TypeScript, and Vite. The server uses Node.js, TypeScript, Express,
and Socket.IO.

## Play online

- **Game:** [https://client-ecru-zeta-28.vercel.app/](https://client-ecru-zeta-28.vercel.app/)
- **Game server:** [https://skribbl-clone-server-dtrv.onrender.com](https://skribbl-clone-server-dtrv.onrender.com)
- **Server health:** [https://skribbl-clone-server-dtrv.onrender.com/api/health](https://skribbl-clone-server-dtrv.onrender.com/api/health)

## Run locally

You need Node.js and npm installed. Open two terminals from the project root.

### 1. Start the server

```powershell
cd server
npm install
Copy-Item .env.example .env
npm run dev
```

By default, the server listens on `http://localhost:3001`.

### 2. Start the client

In a second terminal:

```powershell
cd client
npm install
Copy-Item .env.example .env
npm run dev
```

Open the local URL printed by Vite, usually `http://localhost:5173`. The client
`.env` file sets `VITE_SERVER_URL=http://localhost:3001` for local play.

## Useful commands

Run these from the appropriate `server` or `client` directory:

| Directory | Command | Purpose |
| --- | --- | --- |
| `server` | `npm run dev` | Run the server in development mode |
| `server` | `npm test` | Run server tests |
| `server` | `npm run build` | Compile the server TypeScript |
| `client` | `npm run dev` | Run the Vite development server |
| `client` | `npm run lint` | Lint the client |
| `client` | `npm run build` | Type-check and build the client |

## Configuration

- Server: `PORT` selects the listening port; `CORS_ORIGIN` sets allowed browser
  origins. See [server/.env.example](server/.env.example).
- Client: `VITE_SERVER_URL` sets the server URL the browser connects to. See
  [client/.env.example](client/.env.example). Vite reads this at build time, so
  set it to the deployed server URL when building the production client.

## Architecture and game flow

For diagrams and a walkthrough of drawing synchronization, rounds and scoring,
Socket.IO events, guess matching, deployment, and the main code paths, see
[Architecture overview.md](Architecture overview.md).

## Deployment notes

The client is configured for Vercel rewrites in [client/vercel.json](client/vercel.json).
The server Render service is described in [server/render.yaml](server/render.yaml).
Game rooms and scores are currently held in server memory, so a server restart
clears active games.
