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

export interface DrawingPoint {
  x: number;
  y: number;
}

export interface DrawingStartAction extends DrawingPoint {
  action: 'start';
  strokeId: string;
  color: string;
  size: number;
  playerId: string;
}

export interface DrawingMoveAction extends DrawingPoint {
  action: 'move';
  strokeId: string;
  playerId: string;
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

export interface LeaderboardEntry {
  playerId: string;
  playerName: string;
  score: number;
  isHost: boolean;
}
