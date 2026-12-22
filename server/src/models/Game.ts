import { AppError } from '../utils/errors.js';
import { normalizeWord } from '../utils/validation.js';
import type {
  GamePhase,
  LeaderboardEntry,
  PublicGameState,
  RoomSettings,
} from '../types/domain.js';
import type { Player } from './Player.js';

export class Game {
  phase: GamePhase = 'lobby';
  round = 0;
  readonly totalRounds: number;
  readonly settings: RoomSettings;
  readonly drawerOrder: string[];
  drawerIndex = 0;
  drawerId: string | null = null;
  word: string | null = null;
  wordOptions: string[] = [];
  hint = '';
  roundEndsAt = 0;
  timer: NodeJS.Timeout | null = null;
  hintTimer: NodeJS.Timeout | null = null;

  private readonly guessedPlayerIds = new Set<string>();
  private readonly revealedIndexes = new Set<number>();

  constructor(settings: RoomSettings, playerIds: string[]) {
    this.settings = { ...settings };
    this.totalRounds = settings.rounds;
    this.drawerOrder = [...playerIds];
  }

  start(): void {
    if (this.phase !== 'lobby') {
      throw new AppError('Game has already started.', 'GAME_STARTED', 409);
    }

    this.phase = 'word_selection';
    this.round = 1;
    this.drawerIndex = 0;
    this.drawerId = this.drawerOrder[0] ?? null;
    this.resetRound();
  }

  setWordOptions(options: string[]): void {
    this.wordOptions = [...options];
  }

  chooseWord(value: unknown): void {
    if (this.phase !== 'word_selection') {
      throw new AppError('Word selection is not available.', 'WORD_SELECTION_UNAVAILABLE', 409);
    }

    const word = normalizeWord(value);
    if (!this.wordOptions.includes(word)) {
      throw new AppError('Choose one of the available words.', 'INVALID_WORD', 400);
    }

    this.word = word;
    this.phase = 'drawing';
    this.roundEndsAt = Date.now() + this.settings.drawTime * 1_000;
    this.revealedIndexes.clear();
    this.hint = this.createMask();
  }

  getDrawer(): string | null {
    return this.drawerId;
  }

  getRemainingSeconds(): number {
    if (this.phase !== 'drawing') {
      return 0;
    }

    return Math.max(0, Math.ceil((this.roundEndsAt - Date.now()) / 1_000));
  }

  isCorrectGuess(value: unknown): boolean {
    if (!this.word) {
      return false;
    }

    return normalizeWord(value) === this.word;
  }

  awardGuess(player: Player): number | null {
    if (
      this.phase !== 'drawing' ||
      this.word === null ||
      player.id === this.drawerId ||
      this.guessedPlayerIds.has(player.id)
    ) {
      return null;
    }

    const remainingSeconds = this.getRemainingSeconds();
    const timeRatio = remainingSeconds / this.settings.drawTime;
    const points = Math.max(100, Math.round(500 * timeRatio));

    player.score += points;
    player.hasGuessed = true;
    this.guessedPlayerIds.add(player.id);
    return points;
  }

  hasEveryoneGuessed(players: Player[]): boolean {
    const guessers = players.filter((player) => player.id !== this.drawerId);
    return guessers.length > 0 && guessers.every((player) => player.hasGuessed);
  }

  revealHint(): void {
    if (
      this.phase !== 'drawing' ||
      this.word === null ||
      this.settings.hints === 0 ||
      this.settings.wordMode === 'hidden'
    ) {
      return;
    }

    const revealCount = this.settings.wordMode === 'combination' ? 2 : 1;
    const candidates = [...this.word]
      .map((character, index) => ({ character, index }))
      .filter(
        ({ character, index }) =>
          character !== ' ' && !this.revealedIndexes.has(index),
      );

    for (let count = 0; count < revealCount && candidates.length > 0; count += 1) {
      const selectedIndex = Math.floor(Math.random() * candidates.length);
      const selected = candidates.splice(selectedIndex, 1)[0];
      if (selected) {
        this.revealedIndexes.add(selected.index);
      }
    }

    this.hint = this.createMask();
  }

  endRound(): boolean {
    if (this.phase !== 'drawing' && this.phase !== 'word_selection') {
      return false;
    }

    this.phase = 'round_end';
    return true;
  }

  prepareNextRound(players: Player[]): boolean {
    if (this.phase !== 'round_end') {
      return false;
    }

    if (this.round >= this.totalRounds) {
      this.phase = 'game_over';
      this.drawerId = null;
      return false;
    }

    this.round += 1;
    this.drawerIndex += 1;
    this.drawerId = this.drawerOrder[this.drawerIndex % this.drawerOrder.length] ?? null;
    this.phase = 'word_selection';
    this.resetRound(players);
    return true;
  }

  removePlayer(playerId: string, players?: Player[]): boolean {
    const removedIndex = this.drawerOrder.indexOf(playerId);
    if (removedIndex === -1) {
      return false;
    }

    const wasDrawer = this.drawerId === playerId;
    this.drawerOrder.splice(removedIndex, 1);
    if (this.drawerOrder.length < 2) {
      this.phase = 'game_over';
      this.drawerId = null;
      return wasDrawer;
    }

    if (removedIndex < this.drawerIndex) {
      this.drawerIndex -= 1;
    }

    if (
      wasDrawer &&
      (this.phase === 'drawing' || this.phase === 'word_selection')
    ) {
      this.drawerIndex = removedIndex % this.drawerOrder.length;
      this.drawerId = this.drawerOrder[this.drawerIndex] ?? null;
      this.phase = 'word_selection';
      this.resetRound(players);
    }

    return wasDrawer;
  }

  getPublicState(players: Player[]): PublicGameState {
    return {
      phase: this.phase,
      round: this.round,
      totalRounds: this.totalRounds,
      drawerId: this.drawerId,
      hint: this.hint,
      wordLength: this.word?.length ?? 0,
      wordMode: this.settings.wordMode,
      remainingSeconds: this.getRemainingSeconds(),
      scores: players.map((player) => player.toPublic()),
    };
  }

  getLeaderboard(players: Player[]): LeaderboardEntry[] {
    return [...players]
      .sort((left, right) => right.score - left.score)
      .map((player) => ({
        playerId: player.id,
        playerName: player.name,
        score: player.score,
        isHost: player.isHost,
      }));
  }

  private resetRound(players?: Player[]): void {
    this.word = null;
    this.wordOptions = [];
    this.hint = '';
    this.roundEndsAt = 0;
    this.guessedPlayerIds.clear();
    this.revealedIndexes.clear();
    if (players) {
      for (const player of players) {
        player.hasGuessed = false;
      }
    }
  }

  private createMask(): string {
    if (!this.word) {
      return '';
    }

    return [...this.word]
      .map((character, index) =>
        character === ' ' || this.revealedIndexes.has(index)
          ? character
          : '_',
      )
      .join(' ');
  }
}
