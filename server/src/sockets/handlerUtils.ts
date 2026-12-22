import { AppError } from '../utils/errors.js';
import type {
  Ack,
  AppSocket,
  RoomJoinedData,
} from '../types/events.js';
import type { RoomManager } from '../services/RoomManager.js';
import type { Room } from '../models/Room.js';
import type { Player } from '../models/Player.js';

export function createRoomJoinedData(
  room: Room,
  player: Player,
): RoomJoinedData {
  return {
    roomId: room.id,
    playerId: player.id,
    resumeToken: player.resumeToken,
    isHost: player.isHost,
    room: room.toPublic(),
  };
}

export function getMembership(
  socket: AppSocket,
  roomManager: RoomManager,
): { room: Room; player: Player } {
  const membership = roomManager.findRoomBySocket(socket.id);
  if (!membership) {
    throw new AppError('You are not in a room.', 'NOT_IN_ROOM', 409);
  }
  return membership;
}

export function handleSocketEvent<T>(
  socket: AppSocket,
  ack: Ack<T> | undefined,
  operation: () => T,
): void {
  try {
    const data = operation();
    ack?.({ ok: true, data });
  } catch (error) {
    const appError = error as AppError;
    const isAppError =
      appError.name === 'AppError' &&
      typeof appError.code === 'string' &&
      typeof appError.statusCode === 'number';
    const response = isAppError
      ? {
          code: appError.code,
          message: appError.message,
        }
      : {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected server error occurred.',
        };

    if (!isAppError) {
      console.error('[socket-error]', error);
    }
    socket.emit('error', response);
    ack?.({ ok: false, error: response });
  }
}
