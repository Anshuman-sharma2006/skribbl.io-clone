export const DEFAULT_PORT = 3001;

export const ROOM_LIMITS = {
  minPlayers: 2,
  maxPlayers: 20,
  minRounds: 2,
  maxRounds: 10,
  minDrawTime: 15,
  maxDrawTime: 240,
  minWordCount: 1,
  maxWordCount: 5,
  minHints: 0,
  maxHints: 5,
} as const;

export const DEFAULT_ROOM_SETTINGS = {
  maxPlayers: 8,
  rounds: 3,
  drawTime: 80,
  wordCount: 3,
  hints: 2,
  wordMode: 'normal',
  isPrivate: false,
  allowSpectators: false,
} as const;

export const MAX_PLAYER_NAME_LENGTH = 24;
export const MAX_CHAT_LENGTH = 160;
export const DRAW_POINT_LIMIT = 5_000;
export const WORD_SELECTION_SECONDS = 15;
export const RECONNECT_GRACE_MS = 30_000;
export const ROOM_CODE_LENGTH = 6;
