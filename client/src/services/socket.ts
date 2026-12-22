import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '../types/game';

export const SERVER_URL =
  import.meta.env.VITE_SERVER_URL?.trim() || 'http://localhost:3001';

const RESUME_TOKEN_KEY = 'doodle-resume-token';

function getResumeToken(): string | null {
  try {
    return window.sessionStorage.getItem(RESUME_TOKEN_KEY);
  } catch (error) {
    console.warn('[client] Could not read the reconnect token from session storage.', error);
    return null;
  }
}

export function createGameSocket() {
  return io(SERVER_URL, {
    autoConnect: false,
    auth: { resumeToken: getResumeToken() },
    reconnection: true,
    reconnectionAttempts: 8,
    reconnectionDelay: 800,
    timeout: 10_000,
  }) as Socket<ServerToClientEvents, ClientToServerEvents>;
}
