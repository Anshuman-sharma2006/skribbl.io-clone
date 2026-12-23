export type WordMode = 'normal' | 'hidden' | 'combination';
export type PlayerAvatarId = 'frog' | 'cat' | 'fox' | 'robot' | 'ghost';
export type ReportReason =
  | 'harassment'
  | 'offensive-name'
  | 'spam'
  | 'cheating'
  | 'other';

export interface PlayerReport {
  id: string;
  reporterPlayerId: string;
  reporterName: string;
  targetPlayerId: string;
  targetPlayerName: string;
  reason: ReportReason;
  createdAt: string;
}

export interface VoteKickState {
  targetPlayerId: string;
  votes: number;
  votesNeeded: number;
}

export interface RoomSettings {
  maxPlayers: number;
  rounds: number;
  drawTime: number;
  wordCount: number;
  hints: number;
  wordMode: WordMode;
  isPrivate: boolean;
  allowSpectators: boolean;
}

export interface PublicPlayer {
  id: string;
  name: string;
  avatarId: PlayerAvatarId;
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
