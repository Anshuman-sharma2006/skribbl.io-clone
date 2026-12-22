export type WordMode = 'normal' | 'hidden' | 'combination';

export interface RoomSettings {
  maxPlayers: number;
  rounds: number;
  drawTime: number;
  wordCount: number;
  hints: number;
  wordMode: WordMode;
  isPrivate: boolean;
}

export interface PublicPlayer {
  id: string;
  name: string;
  isHost: boolean;
  score: number;
  hasGuessed: boolean;
}

export interface PublicRoom {
  id: string;
  playerCount: number;
  maxPlayers: number;
  settings: RoomSettings;
}

export interface RoomData {
  id: string;
  hostId: string;
  settings: RoomSettings;
  players: PublicPlayer[];
}

export interface RoomJoinedData {
  roomId: string;
  playerId: string;
  resumeToken: string;
  isHost: boolean;
  room: RoomData;
}

export type GamePhase =
  | 'lobby'
  | 'word_selection'
  | 'drawing'
  | 'round_end'
  | 'game_over';

export interface PublicGameState {
  phase: GamePhase;
  round: number;
  totalRounds: number;
  drawerId: string | null;
  hint: string;
  wordLength: number;
  wordMode: WordMode;
  remainingSeconds: number;
  scores: PublicPlayer[];
}

export interface LeaderboardEntry {
  playerId: string;
  playerName: string;
  score: number;
  isHost: boolean;
}

export interface DrawingStartAction {
  action: 'start';
  strokeId: string;
  playerId: string;
  x: number;
  y: number;
  color: string;
  size: number;
}

export interface DrawingMoveAction {
  action: 'move';
  strokeId: string;
  playerId: string;
  x: number;
  y: number;
}

export interface DrawingEndAction {
  action: 'end';
  strokeId: string;
  playerId: string;
}

export type DrawingAction =
  | DrawingStartAction
  | DrawingMoveAction
  | DrawingEndAction;

export interface AckResponse<T = undefined> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

export interface ChatMessage {
  id: string;
  kind: 'chat' | 'guess' | 'correct' | 'system';
  playerId?: string;
  playerName?: string;
  text: string;
  points?: number;
}

export interface RoundEndData {
  reason: string;
  word: string;
  scores: LeaderboardEntry[];
  nextDrawer: string | null;
}

export interface GameOverData {
  winner: LeaderboardEntry | null;
  leaderboard: LeaderboardEntry[];
}

export interface ClientToServerEvents {
  create_room: (
    payload: { hostName: string; settings?: Partial<RoomSettings> },
    ack?: (response: AckResponse<RoomJoinedData>) => void,
  ) => void;
  join_room: (
    payload: { roomId: string; playerName: string },
    ack?: (response: AckResponse<RoomJoinedData>) => void,
  ) => void;
  start_game: (
    payload: Record<string, never>,
    ack?: (response: AckResponse) => void,
  ) => void;
  word_chosen: (
    payload: { word: string },
    ack?: (response: AckResponse) => void,
  ) => void;
  guess: (
    payload: { text: string },
    ack?: (response: AckResponse) => void,
  ) => void;
  chat: (
    payload: { text: string },
    ack?: (response: AckResponse) => void,
  ) => void;
  draw_start: (
    payload: {
      x: number;
      y: number;
      color: string;
      size: number;
      strokeId: string;
    },
    ack?: (response: AckResponse) => void,
  ) => void;
  draw_move: (
    payload: { x: number; y: number; strokeId: string },
    ack?: (response: AckResponse) => void,
  ) => void;
  draw_end: (
    payload: { strokeId: string },
    ack?: (response: AckResponse) => void,
  ) => void;
  canvas_clear: (
    payload: Record<string, never>,
    ack?: (response: AckResponse) => void,
  ) => void;
  draw_undo: (
    payload: Record<string, never>,
    ack?: (response: AckResponse) => void,
  ) => void;
  get_canvas_state: (
    payload: Record<string, never>,
    ack?: (response: AckResponse) => void,
  ) => void;
  get_public_rooms: (
    payload: Record<string, never>,
    ack?: (response: AckResponse<PublicRoom[]>) => void,
  ) => void;
}

export interface ServerToClientEvents {
  connect: () => void;
  disconnect: (reason: string) => void;
  connect_error: (error: Error) => void;
  error: (payload: { code: string; message: string }) => void;
  resume_rejected: () => void;
  room_joined: (payload: RoomJoinedData) => void;
  player_joined: (payload: {
    player: PublicPlayer;
    players: PublicPlayer[];
  }) => void;
  player_left: (payload: {
    playerId: string;
    players: PublicPlayer[];
  }) => void;
  room_state: (payload: RoomData) => void;
  game_state: (payload: PublicGameState) => void;
  round_start: (payload: {
    drawerId: string;
    drawTime: number;
    round: number;
  }) => void;
  word_options: (payload: {
    wordOptions: string[];
    drawTime: number;
  }) => void;
  drawer_word: (payload: { word: string }) => void;
  word_chosen: (payload: { drawerId: string; wordMode: string }) => void;
  round_end: (payload: RoundEndData) => void;
  game_over: (payload: GameOverData) => void;
  guess_result: (payload: {
    correct: boolean;
    playerId: string;
    playerName: string;
    points: number;
  }) => void;
  chat_message: (payload: {
    playerId: string;
    playerName: string;
    text: string;
    type: 'guess' | 'chat';
  }) => void;
  draw_data: (payload: {
    action: 'start' | 'move' | 'end';
    playerId: string;
    strokeId: string;
    x?: number;
    y?: number;
    color?: string;
    size?: number;
  }) => void;
  canvas_clear: (payload: { playerId: string }) => void;
  draw_undo: (payload: { playerId: string; strokeId: string }) => void;
  canvas_state: (payload: { actions: DrawingAction[] }) => void;
}
