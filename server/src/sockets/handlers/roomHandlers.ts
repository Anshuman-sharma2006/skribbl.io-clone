import type { AppSocket, Ack, RoomJoinedData } from '../../types/events.js';
import type { RoomManager } from '../../services/RoomManager.js';
import type { GameService } from '../../services/GameService.js';
import { AppError } from '../../utils/errors.js';
import { isPlainObject } from '../../utils/validation.js';
import {
  createRoomJoinedData,
  getMembership,
  handleSocketEvent,
} from '../handlerUtils.js';

export function registerRoomHandlers(
  socket: AppSocket,
  roomManager: RoomManager,
  gameService: GameService,
): void {
  socket.on('create_room', (payload, ack) => {
    handleSocketEvent(socket, ack as Ack<RoomJoinedData> | undefined, () => {
      if (!isPlainObject(payload)) {
        throw new AppError('Invalid room payload.', 'VALIDATION_ERROR', 400);
      }

      const membership = roomManager.createRoom({
        hostName: payload.hostName,
        settings: payload.settings,
        socketId: socket.id,
      });
      void socket.join(membership.room.id);
      socket.data.roomId = membership.room.id;
      socket.data.playerId = membership.player.id;
      const data = createRoomJoinedData(membership.room, membership.player);
      socket.emit('room_joined', data);
      return data;
    });
  });

  socket.on('join_room', (payload, ack) => {
    handleSocketEvent(socket, ack as Ack<RoomJoinedData> | undefined, () => {
      if (!isPlainObject(payload)) {
        throw new AppError('Invalid join-room payload.', 'VALIDATION_ERROR', 400);
      }

      const membership = roomManager.joinRoom({
        roomId: payload.roomId,
        playerName: payload.playerName,
        socketId: socket.id,
      });
      void socket.join(membership.room.id);
      socket.data.roomId = membership.room.id;
      socket.data.playerId = membership.player.id;
      const data = createRoomJoinedData(membership.room, membership.player);
      socket.emit('room_joined', data);
      socket.to(membership.room.id).emit('player_joined', {
        player: membership.player.toPublic(),
        players: membership.room.getPlayers().map((player) => player.toPublic()),
      });
      return data;
    });
  });

  socket.on('start_game', (_payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room, player } = getMembership(socket, roomManager);
      gameService.startGame(room, player);
      return undefined;
    });
  });

  socket.on('get_public_rooms', (_payload, ack) => {
    handleSocketEvent(socket, ack, () => roomManager.listPublicRooms());
  });
}
