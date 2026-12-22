import type { Server, Socket } from 'socket.io';
import type {
  DrawingAction,
  LeaderboardEntry,
  PublicGameState,
  PublicPlayer,
  RoomSettings,
} from './domain.js';

export interface AckResponse<T = undefined> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

export type Ack<T = undefined> = (response: AckResponse<T>) => void;

export interface CreateRoomPayload {
  hostName: string;
  settings?: Partial<RoomSettings>;
}

export interface JoinRoomPayload {
  roomId: string;
  playerName: string;
}

export interface WordChoicePayload {
  word: string;
}

export interface MessagePayload {
  text: string;
}

export interface DrawStartPayload {
  x: number;
  y: number;
  color: string;
  size: number;
  strokeId: string;
}

export interface DrawMovePayload {
  x: number;
  y: number;
  strokeId: string;
}

export interface DrawEndPayload {
  strokeId: string;
}

export interface ClientToServerEvents {
  create_room: (payload: CreateRoomPayload, ack?: Ack<RoomJoinedData>) => void;
  join_room: (payload: JoinRoomPayload, ack?: Ack<RoomJoinedData>) => void;
  start_game: (payload: Record<string, never>, ack?: Ack) => void;
  word_chosen: (payload: WordChoicePayload, ack?: Ack) => void;
  guess: (payload: MessagePayload, ack?: Ack) => void;
  chat: (payload: MessagePayload, ack?: Ack) => void;
  draw_start: (payload: DrawStartPayload, ack?: Ack) => void;
  draw_move: (payload: DrawMovePayload, ack?: Ack) => void;
  draw_end: (payload: DrawEndPayload, ack?: Ack) => void;
  canvas_clear: (payload: Record<string, never>, ack?: Ack) => void;
  draw_undo: (payload: Record<string, never>, ack?: Ack) => void;
  get_canvas_state: (payload: Record<string, never>, ack?: Ack) => void;
  get_public_rooms: (payload: Record<string, never>, ack?: Ack<PublicRoom[]>) => void;
}

export interface RoomJoinedData {
  roomId: string;
  playerId: string;
  resumeToken: string;
  isHost: boolean;
  room: {
    id: string;
    hostId: string;
    settings: RoomSettings;
    players: PublicPlayer[];
  };
}

export interface PublicRoom {
  id: string;
  playerCount: number;
  maxPlayers: number;
  settings: RoomSettings;
}

export interface ServerToClientEvents {
  error: (payload: { code: string; message: string }) => void;
  resume_rejected: () => void;
  room_joined: (payload: RoomJoinedData) => void;
  player_joined: (payload: { player: PublicPlayer; players: PublicPlayer[] }) => void;
  player_left: (payload: { playerId: string; players: PublicPlayer[] }) => void;
  room_state: (payload: RoomJoinedData['room']) => void;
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
  round_end: (payload: {
    reason: string;
    word: string;
    scores: LeaderboardEntry[];
    nextDrawer: string | null;
  }) => void;
  game_over: (payload: {
    winner: LeaderboardEntry | null;
    leaderboard: LeaderboardEntry[];
  }) => void;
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

export interface InterServerEvents {
  ping: () => void;
}

export interface SocketData {
  roomId?: string;
  playerId?: string;
}

export type AppServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

export type AppSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;
