import { AppError } from '../utils/errors.js';
import type {
  DrawingAction,
  PublicPlayer,
  RoomSettings,
} from '../types/domain.js';
import { Game } from './Game.js';
import { Player } from './Player.js';

export interface RoomOptions {
  id: string;
  hostId: string;
  settings: RoomSettings;
}

export class Room {
  readonly id: string;
  hostId: string;
  readonly settings: RoomSettings;
  readonly players = new Map<string, Player>();
  game: Game | null = null;
  vsScreenOpen = false;
  drawingHistory: DrawingAction[] = [];

  constructor({ id, hostId, settings }: RoomOptions) {
    this.id = id;
    this.hostId = hostId;
    this.settings = { ...settings };
  }

  addPlayer(player: Player): void {
    if (this.players.size >= this.settings.maxPlayers) {
      throw new AppError('Room is full.', 'ROOM_FULL', 409);
    }
    if (this.players.has(player.id)) {
      throw new AppError('Player already exists.', 'PLAYER_EXISTS', 409);
    }

    this.players.set(player.id, player);
  }

  removePlayer(playerId: string): Player | null {
    const player = this.players.get(playerId);
    if (!player) {
      return null;
    }

    this.players.delete(playerId);
    if (player.isHost && this.players.size > 0) {
      const nextHost = this.players.values().next().value;
      if (nextHost) {
        nextHost.isHost = true;
        this.hostId = nextHost.id;
      }
    }

    return player;
  }

  getPlayer(playerId: string): Player | null {
    return this.players.get(playerId) ?? null;
  }

  getPlayers(): Player[] {
    return [...this.players.values()];
  }

  startGame(): Game {
    if (this.game) {
      throw new AppError('Game has already started.', 'GAME_STARTED', 409);
    }
    if (this.players.size < 2) {
      throw new AppError(
        'At least two players are required to start a game.',
        'NOT_ENOUGH_PLAYERS',
        409,
      );
    }

    const game = new Game(
      this.settings,
      this.getPlayers().map((player) => player.id),
    );
    game.start();
    this.vsScreenOpen = false;
    this.game = game;
    this.drawingHistory = [];
    return game;
  }

  toPublic(): {
    id: string;
    hostId: string;
    settings: RoomSettings;
    vsScreenOpen: boolean;
    players: PublicPlayer[];
  } {
    return {
      id: this.id,
      hostId: this.hostId,
      settings: { ...this.settings },
      vsScreenOpen: this.vsScreenOpen,
      players: this.getPlayers().map((player) => player.toPublic()),
    };
  }
}
