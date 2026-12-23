import type { Server } from 'socket.io';
import { DRAW_POINT_LIMIT, MAX_CHAT_LENGTH, WORD_SELECTION_SECONDS } from '../config/constants.js';
import { Game } from '../models/Game.js';
import { Player } from '../models/Player.js';
import { Room } from '../models/Room.js';
import type {
  DrawingAction,
  DrawingEndAction,
  DrawingMoveAction,
  DrawingStartAction,
} from '../types/domain.js';
import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from '../types/events.js';
import { AppError } from '../utils/errors.js';
import { isPlainObject } from '../utils/validation.js';
import type { RoomManager } from './RoomManager.js';
import type { WordService } from './WordService.js';

type AppServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

export class GameService {
  constructor(
    private readonly io: AppServer,
    private readonly roomManager: RoomManager,
    private readonly wordService: WordService,
  ) {}

  startGame(room: Room, player: Player): void {
    this.assertHost(room, player);
    const game = room.startGame();
    this.io.to(room.id).emit('room_state', room.toPublic());
    game.setWordOptions(this.wordService.getOptions(game.settings.wordCount));
    this.emitRoundStart(room);
  }

  emitRoundStart(room: Room): void {
    const game = room.game;
    if (!game) {
      throw new AppError('Game is unavailable.', 'GAME_UNAVAILABLE', 409);
    }

    const drawerId = game.getDrawer();
    if (!drawerId) {
      throw new AppError('Drawer is unavailable.', 'DRAWER_UNAVAILABLE', 409);
    }

    this.io.to(room.id).emit('game_state', game.getPublicState(room.getPlayers()));
    this.io.to(room.id).emit('round_start', {
      drawerId,
      drawTime: game.settings.drawTime,
      round: game.round,
    });
    const drawer = room.getPlayer(drawerId);
    if (!drawer) {
      throw new AppError('Drawer is unavailable.', 'DRAWER_UNAVAILABLE', 409);
    }
    this.io.to(drawer.socketId).emit('word_options', {
      wordOptions: game.wordOptions,
      drawTime: game.settings.drawTime,
    });

    game.timer = setTimeout(() => {
      if (game.phase === 'word_selection') {
        this.endRound(room, 'word-selection-timeout');
      }
    }, WORD_SELECTION_SECONDS * 1_000);
  }

  chooseWord(room: Room, player: Player, payload: unknown): void {
    this.assertDrawer(room, player);
    if (!isPlainObject(payload)) {
      throw new AppError('A word selection is required.', 'VALIDATION_ERROR', 400);
    }

    const game = room.game;
    if (!game) {
      throw new AppError('Game is unavailable.', 'GAME_UNAVAILABLE', 409);
    }

    game.chooseWord(payload.word);
    this.clearTimer(game);
    this.io.to(room.id).emit('game_state', game.getPublicState(room.getPlayers()));
    this.io.to(room.id).emit('word_chosen', {
      drawerId: player.id,
      wordMode: game.settings.wordMode,
    });
    this.io.to(player.socketId).emit('drawer_word', { word: game.word ?? '' });
    this.scheduleDrawing(room);
  }

  processGuess(room: Room, player: Player, payload: unknown): void {
    const game = room.game;
    if (!game || game.phase !== 'drawing') {
      throw new AppError('Guessing is not available.', 'GUESS_UNAVAILABLE', 409);
    }
    if (!isPlainObject(payload)) {
      throw new AppError('A guess is required.', 'VALIDATION_ERROR', 400);
    }

    const text = this.normalizeChatText(payload.text);
    if (game.isCorrectGuess(text)) {
      const points = game.awardGuess(player);
      if (points === null) {
        throw new AppError('You cannot guess this word.', 'GUESS_NOT_ALLOWED', 409);
      }

      this.io.to(room.id).emit('guess_result', {
        correct: true,
        playerId: player.id,
        playerName: player.name,
        points,
      });
      this.io.to(room.id).emit('game_state', game.getPublicState(room.getPlayers()));
      if (game.hasEveryoneGuessed(room.getPlayers())) {
        this.endRound(room, 'everyone-guessed');
      }
      return;
    }

    this.io.to(player.socketId).emit('guess_result', {
      correct: false,
      playerId: player.id,
      playerName: player.name,
      points: 0,
    });
    this.io.to(room.id).emit('chat_message', {
      playerId: player.id,
      playerName: player.name,
      text,
      type: 'guess',
    });
  }

  processChat(room: Room, player: Player, payload: unknown): void {
    if (!isPlainObject(payload)) {
      throw new AppError('A chat message is required.', 'VALIDATION_ERROR', 400);
    }

    const text = this.normalizeChatText(payload.text);
    this.io.to(room.id).emit('chat_message', {
      playerId: player.id,
      playerName: player.name,
      text,
      type: 'chat',
    });
  }

  recordDraw(
    room: Room,
    player: Player,
    action: 'start' | 'move' | 'end',
    payload: unknown,
  ): void {
    this.assertDrawing(room, player);
    if (!isPlainObject(payload)) {
      throw new AppError('Drawing data is required.', 'VALIDATION_ERROR', 400);
    }

    let drawingAction: DrawingAction;
    if (action === 'start') {
      const point = this.validateStroke(payload);
      drawingAction = {
        action,
        ...point,
        strokeId: this.validateStrokeId(payload.strokeId),
        playerId: player.id,
      } satisfies DrawingStartAction;
    } else if (action === 'move') {
      const point = this.validatePoint(payload);
      drawingAction = {
        action,
        ...point,
        strokeId: this.validateStrokeId(payload.strokeId),
        playerId: player.id,
      } satisfies DrawingMoveAction;
    } else {
      drawingAction = {
        action,
        strokeId: this.validateStrokeId(payload.strokeId),
        playerId: player.id,
      } satisfies DrawingEndAction;
    }

    if (room.drawingHistory.length >= DRAW_POINT_LIMIT) {
      throw new AppError('Drawing history limit reached.', 'DRAW_LIMIT', 429);
    }
    room.drawingHistory.push(drawingAction);

    this.io.to(room.id).emit('draw_data', {
      action,
      playerId: player.id,
      strokeId: drawingAction.strokeId,
      ...('x' in drawingAction ? { x: drawingAction.x } : {}),
      ...('y' in drawingAction ? { y: drawingAction.y } : {}),
      ...('color' in drawingAction ? { color: drawingAction.color } : {}),
      ...('size' in drawingAction ? { size: drawingAction.size } : {}),
    });
  }

  clearCanvas(room: Room, player: Player): void {
    this.assertDrawing(room, player);
    room.drawingHistory = [];
    this.io.to(room.id).emit('canvas_clear', { playerId: player.id });
  }

  undoStroke(room: Room, player: Player): void {
    this.assertDrawing(room, player);
    const lastStart = [...room.drawingHistory]
      .reverse()
      .find((entry) => entry.action === 'start');
    if (!lastStart) {
      return;
    }

    room.drawingHistory = room.drawingHistory.filter(
      (entry) => entry.strokeId !== lastStart.strokeId,
    );
    this.io.to(room.id).emit('draw_undo', {
      playerId: player.id,
      strokeId: lastStart.strokeId,
    });
  }

  sendCanvasState(room: Room, socketId: string): void {
    this.io.to(socketId).emit('canvas_state', {
      actions: room.drawingHistory,
    });
  }

  restorePlayerState(room: Room, player: Player): void {
    const game = room.game;
    if (!game) {
      return;
    }

    this.io.to(player.socketId).emit('game_state', game.getPublicState(room.getPlayers()));
    this.sendCanvasState(room, player.socketId);

    if (game.phase === 'word_selection') {
      this.io.to(player.socketId).emit('round_start', {
        drawerId: game.drawerId ?? '',
        drawTime: game.settings.drawTime,
        round: game.round,
      });
      if (player.id === game.drawerId) {
        this.io.to(player.socketId).emit('word_options', {
          wordOptions: game.wordOptions,
          drawTime: game.settings.drawTime,
        });
      }
    } else if (game.phase === 'drawing' && player.id === game.drawerId) {
      this.io.to(player.socketId).emit('drawer_word', {
        word: game.word ?? '',
      });
    } else if (game.phase === 'game_over') {
      const leaderboard = game.getLeaderboard(room.getPlayers());
      this.io.to(player.socketId).emit('game_over', {
        winner: leaderboard[0] ?? null,
        leaderboard,
      });
    }
  }

  restoreSpectatorState(room: Room, socketId: string): void {
    const game = room.game;
    if (!game) {
      throw new AppError('Game is unavailable.', 'GAME_UNAVAILABLE', 409);
    }

    this.io.to(socketId).emit('game_state', game.getPublicState(room.getPlayers()));
    this.sendCanvasState(room, socketId);

    if (game.phase === 'game_over') {
      const leaderboard = game.getLeaderboard(room.getPlayers());
      this.io.to(socketId).emit('game_over', {
        winner: leaderboard[0] ?? null,
        leaderboard,
      });
    }
  }

  endRound(room: Room, reason: string): void {
    const game = room.game;
    if (!game || !game.endRound()) {
      return;
    }

    this.clearTimer(game);
    const word = game.word ?? '';
    const hasNextRound = game.prepareNextRound(room.getPlayers());
    this.io.to(room.id).emit('round_end', {
      reason,
      word,
      scores: game.getLeaderboard(room.getPlayers()),
      nextDrawer: hasNextRound ? game.drawerId : null,
    });

    if (!hasNextRound) {
      this.io.to(room.id).emit('game_over', {
        winner: game.getLeaderboard(room.getPlayers())[0] ?? null,
        leaderboard: game.getLeaderboard(room.getPlayers()),
      });
      return;
    }

    room.drawingHistory = [];
    game.setWordOptions(this.wordService.getOptions(game.settings.wordCount));
    this.emitRoundStart(room);
  }

  handleDisconnect(
    room: Room,
    player: Player,
    roomDeleted: boolean,
  ): void {
    const game = room.game;
    if (!game) {
      return;
    }

    if (roomDeleted) {
      this.clearTimer(game);
      return;
    }

    const wasDrawer = game.removePlayer(player.id, room.getPlayers());
    if (game.phase === 'game_over') {
      this.clearTimer(game);
      const leaderboard = game.getLeaderboard(room.getPlayers());
      this.io.to(room.id).emit('game_over', {
        winner: leaderboard[0] ?? null,
        leaderboard,
      });
      return;
    }
    if (wasDrawer && game.phase === 'word_selection') {
      this.clearTimer(game);
      room.drawingHistory = [];
      game.setWordOptions(this.wordService.getOptions(game.settings.wordCount));
      this.emitRoundStart(room);
      return;
    }

    this.io.to(room.id).emit('game_state', game.getPublicState(room.getPlayers()));
  }

  private scheduleDrawing(room: Room): void {
    const game = room.game;
    if (!game) {
      return;
    }

    const roundDurationMs = game.settings.drawTime * 1_000;
    game.timer = setTimeout(() => {
      this.endRound(room, 'draw-timeout');
    }, roundDurationMs);

    if (game.settings.hints > 0) {
      const hintInterval = roundDurationMs / (game.settings.hints + 1);
      game.hintTimer = setInterval(() => {
        if (game.phase !== 'drawing') {
          return;
        }
        game.revealHint();
        this.io.to(room.id).emit('game_state', game.getPublicState(room.getPlayers()));
      }, hintInterval);
    }
  }

  private clearTimer(game: Game): void {
    if (game.timer) {
      clearTimeout(game.timer);
      game.timer = null;
    }
    if (game.hintTimer) {
      clearInterval(game.hintTimer);
      game.hintTimer = null;
    }
  }

  private assertHost(room: Room, player: Player): void {
    if (room.hostId !== player.id) {
      throw new AppError('Only the host can start the game.', 'HOST_ONLY', 403);
    }
  }

  private assertDrawer(room: Room, player: Player): void {
    if (!room.game || room.game.drawerId !== player.id) {
      throw new AppError('Only the drawer can choose a word.', 'DRAWER_ONLY', 403);
    }
  }

  private assertDrawing(room: Room, player: Player): void {
    if (!room.game || room.game.phase !== 'drawing') {
      throw new AppError('Drawing is not available.', 'DRAWING_UNAVAILABLE', 409);
    }
    if (room.game.drawerId !== player.id) {
      throw new AppError('Only the drawer can draw.', 'DRAWER_ONLY', 403);
    }
  }

  private normalizeChatText(value: unknown): string {
    if (typeof value !== 'string') {
      throw new AppError('Message text is required.', 'VALIDATION_ERROR', 400);
    }

    const normalized = value.trim().replace(/\s+/g, ' ');
    if (!normalized) {
      throw new AppError('Message cannot be empty.', 'VALIDATION_ERROR', 400);
    }
    if (normalized.length > MAX_CHAT_LENGTH) {
      throw new AppError(
        `Message must be ${MAX_CHAT_LENGTH} characters or fewer.`,
        'VALIDATION_ERROR',
        400,
      );
    }
    return normalized;
  }

  private validatePoint(payload: Record<string, unknown>): {
    x: number;
    y: number;
  } {
    const x = Number(payload.x);
    const y = Number(payload.y);
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      x < 0 ||
      x > 1 ||
      y < 0 ||
      y > 1
    ) {
      throw new AppError(
        'Drawing coordinates must be between 0 and 1.',
        'VALIDATION_ERROR',
        400,
      );
    }

    return { x, y };
  }

  private validateStroke(payload: Record<string, unknown>): {
    x: number;
    y: number;
    color: string;
    size: number;
  } {
    const point = this.validatePoint(payload);
    const color = typeof payload.color === 'string' ? payload.color : '';
    const size = Number(payload.size);
    if (!/^#[0-9a-f]{6}$/i.test(color)) {
      throw new AppError(
        'Stroke color must be a six-digit hex value.',
        'VALIDATION_ERROR',
        400,
      );
    }
    if (!Number.isFinite(size) || size < 1 || size > 50) {
      throw new AppError(
        'Stroke size must be from 1 to 50.',
        'VALIDATION_ERROR',
        400,
      );
    }

    return { ...point, color, size };
  }

  private validateStrokeId(value: unknown): string {
    if (typeof value !== 'string' || value.length === 0 || value.length > 80) {
      throw new AppError('A valid strokeId is required.', 'VALIDATION_ERROR', 400);
    }
    return value;
  }
}
