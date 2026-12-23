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
  const assertCanJoinAsPlayer = (): void => {
    if (socket.data.spectatorRoomId) {
      throw new AppError(
        'Leave the watched game before joining as a player.',
        'SPECTATOR_ACTIVE',
        409,
      );
    }
  };

  socket.on('create_room', (payload, ack) => {
    handleSocketEvent(socket, ack as Ack<RoomJoinedData> | undefined, () => {
      assertCanJoinAsPlayer();
      if (!isPlainObject(payload)) {
        throw new AppError('Invalid room payload.', 'VALIDATION_ERROR', 400);
      }

      const membership = roomManager.createRoom({
        hostName: payload.hostName,
        avatarId: payload.avatarId,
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
      assertCanJoinAsPlayer();
      if (!isPlainObject(payload)) {
        throw new AppError('Invalid join-room payload.', 'VALIDATION_ERROR', 400);
      }

      const membership = roomManager.joinRoom({
        roomId: payload.roomId,
        playerName: payload.playerName,
        avatarId: payload.avatarId,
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
      if (membership.room.vsScreenOpen) {
        socket.to(membership.room.id).emit(
          'vote_kick_states',
          roomManager.getVoteKickStates(membership.room),
        );
        socket.emit(
          'vote_kick_states',
          roomManager.getVoteKickStates(membership.room),
        );
      }
      return data;
    });
  });

  socket.on('spectate_room', (payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      if (!isPlainObject(payload)) {
        throw new AppError('Invalid spectator payload.', 'VALIDATION_ERROR', 400);
      }
      if (roomManager.findRoomBySocket(socket.id)) {
        throw new AppError(
          'Leave your current room before spectating.',
          'ALREADY_IN_ROOM',
          409,
        );
      }
      if (socket.data.spectatorRoomId) {
        throw new AppError(
          'Leave your current game before spectating another.',
          'ALREADY_SPECTATING',
          409,
        );
      }

      const room = roomManager.getSpectatableRoom(payload.roomId);
      void socket.join(room.id);
      socket.data.spectatorRoomId = room.id;
      const data = { room: room.toPublic() };
      socket.emit('spectator_joined', data);
      gameService.restoreSpectatorState(room, socket.id);
      return data;
    });
  });

  socket.on('open_vs_screen', (_payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room, player } = getMembership(socket, roomManager);
      roomManager.openVsScreen(room, player);
      socket.nsp.to(room.id).emit('room_state', room.toPublic());
      socket.nsp.to(room.id).emit(
        'vote_kick_states',
        roomManager.getVoteKickStates(room),
      );
      socket.nsp.to(player.socketId).emit(
        'reports_updated',
        roomManager.getRoomReports(room, player),
      );
      return undefined;
    });
  });

  socket.on('close_vs_screen', (_payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room, player } = getMembership(socket, roomManager);
      roomManager.closeVsScreen(room, player);
      socket.nsp.to(room.id).emit('room_state', room.toPublic());
      return undefined;
    });
  });

  const removePlayerFromRoom = (
    roomId: string,
    targetPlayerId: string,
    targetSocketId: string,
    reason: 'kick' | 'ban' | 'vote-kick',
    message: string,
  ): void => {
    const targetSocket = socket.nsp.sockets.get(targetSocketId);
    if (targetSocket) {
      targetSocket.data.roomId = undefined;
      targetSocket.data.playerId = undefined;
    }

    const announceRemoval = () => {
      if (targetSocket) {
        socket.nsp.to(targetSocketId).emit('removed_from_room', { reason, message });
      }

      const room = roomManager.getRoom(roomId);
      socket.nsp.to(roomId).emit('player_left', {
        playerId: targetPlayerId,
        players: room.getPlayers().map((entry) => entry.toPublic()),
      });
      socket.nsp.to(roomId).emit('room_state', room.toPublic());
      socket.nsp.to(roomId).emit(
        'vote_kick_states',
        roomManager.getVoteKickStates(room),
      );
    };

    if (!targetSocket) {
      announceRemoval();
      return;
    }

    const leaveResult = targetSocket.leave(roomId);
    if (leaveResult && typeof leaveResult.then === 'function') {
      void leaveResult.then(announceRemoval).catch((error: unknown) => {
        console.error('[room-player-removal-error]', error);
        targetSocket.disconnect(true);
        announceRemoval();
      });
      return;
    }

    announceRemoval();
  };

  socket.on('kick_player', (payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room, player } = getMembership(socket, roomManager);
      const target = roomManager.kickPlayer(
        room,
        player,
        payload?.targetPlayerId,
      );
      const targetId = target.id;
      const targetSocketId = target.socketId;
      removePlayerFromRoom(
        room.id,
        targetId,
        targetSocketId,
        'kick',
        'The host removed you from the room.',
      );
      return undefined;
    });
  });

  socket.on('ban_player', (payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room, player } = getMembership(socket, roomManager);
      const target = roomManager.banPlayer(
        room,
        player,
        payload?.targetPlayerId,
      );
      const targetId = target.id;
      const targetSocketId = target.socketId;
      removePlayerFromRoom(
        room.id,
        targetId,
        targetSocketId,
        'ban',
        'The host banned you from this room.',
      );
      return undefined;
    });
  });

  socket.on('report_player', (payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room, player } = getMembership(socket, roomManager);
      roomManager.reportPlayer(
        room,
        player,
        payload?.targetPlayerId,
        payload?.reason,
      );
      const host = room.getPlayer(room.hostId);
      if (host) {
        socket.nsp
          .to(host.socketId)
          .emit('reports_updated', roomManager.getRoomReports(room, host));
      }
      return undefined;
    });
  });

  socket.on('get_room_reports', (_payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room, player } = getMembership(socket, roomManager);
      return roomManager.getRoomReports(room, player);
    });
  });

  socket.on('vote_kick_player', (payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room, player } = getMembership(socket, roomManager);
      const result = roomManager.voteKick(
        room,
        player,
        payload?.targetPlayerId,
      );
      if (result.removedPlayer) {
        removePlayerFromRoom(
          room.id,
          result.removedPlayer.id,
          result.removedPlayer.socketId,
          'vote-kick',
          'The room voted to remove you.',
        );
      }
      socket.nsp.to(room.id).emit(
        'vote_kick_states',
        roomManager.getVoteKickStates(room),
      );
      return {
        targetPlayerId: result.targetPlayerId,
        votes: result.votes,
        votesNeeded: result.votesNeeded,
      };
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
