import type { AppServer, AppSocket } from '../types/events.js';
import { RECONNECT_GRACE_MS } from '../config/constants.js';
import type { RoomManager } from '../services/RoomManager.js';
import type { GameService } from '../services/GameService.js';
import { createRoomJoinedData } from './handlerUtils.js';
import { registerRoomHandlers } from './handlers/roomHandlers.js';
import { registerGameHandlers } from './handlers/gameHandlers.js';
import { registerChatHandlers } from './handlers/chatHandlers.js';
import { registerDrawingHandlers } from './handlers/drawingHandlers.js';

export class SocketManager {
  private readonly reconnectTimers = new Map<
    string,
    { socketId: string; timer: NodeJS.Timeout }
  >();

  constructor(
    private readonly io: AppServer,
    private readonly roomManager: RoomManager,
    private readonly gameService: GameService,
  ) {}

  register(): void {
    this.io.on('connection', (socket) => {
      this.registerSocket(socket);
    });
  }

  private registerSocket(socket: AppSocket): void {
    console.info(`[socket] connected ${socket.id}`);
    socket.onAny((eventName) => {
      console.info(`[socket] ${socket.id} ${eventName}`);
    });

    registerRoomHandlers(socket, this.roomManager, this.gameService);
    registerGameHandlers(socket, this.roomManager, this.gameService);
    registerChatHandlers(socket, this.roomManager, this.gameService);
    registerDrawingHandlers(socket, this.roomManager, this.gameService);

    void this.restoreSession(socket).catch((error: unknown) => {
      console.error('[socket-resume-error]', error);
      socket.emit('error', {
        code: 'RESUME_ERROR',
        message: 'Your previous game session could not be restored.',
      });
    });

    socket.on('disconnect', (reason) => {
      console.info(`[socket] disconnected ${socket.id}`);
      const membership = this.roomManager.findRoomBySocket(socket.id);
      if (!membership) {
        return;
      }

      if (
        reason === 'client namespace disconnect' ||
        reason === 'server namespace disconnect'
      ) {
        this.removePlayer(socket.id);
        return;
      }

      const disconnected = this.roomManager.markDisconnected(socket.id);
      if (!disconnected) {
        return;
      }

      const timer = setTimeout(() => {
        this.reconnectTimers.delete(disconnected.player.id);
        this.removePlayer(socket.id);
      }, RECONNECT_GRACE_MS);
      timer.unref();
      this.reconnectTimers.set(disconnected.player.id, {
        socketId: socket.id,
        timer,
      });
    });
  }

  private async restoreSession(socket: AppSocket): Promise<void> {
    const resumeToken = socket.handshake.auth?.resumeToken;
    if (typeof resumeToken !== 'string' || resumeToken.length === 0) {
      return;
    }

    const pendingMembership = this.roomManager.findRoomByResumeToken(resumeToken);
    if (!pendingMembership) {
      socket.emit('resume_rejected');
      return;
    }

    const pending = this.reconnectTimers.get(pendingMembership.player.id);
    if (
      !pendingMembership.player.isConnected &&
      (!pending || pending.socketId !== pendingMembership.player.socketId)
    ) {
      socket.emit('resume_rejected');
      return;
    }

    if (pending) {
      clearTimeout(pending.timer);
      this.reconnectTimers.delete(pendingMembership.player.id);
    }

    const previousSocketId = pendingMembership.player.socketId;
    const membership = this.roomManager.resumePlayer(resumeToken, socket.id);
    if (!membership) {
      socket.emit('resume_rejected');
      return;
    }

    const previousSocket = this.io.sockets.sockets.get(previousSocketId);
    if (previousSocket) {
      previousSocket.disconnect(true);
    }

    await socket.join(membership.room.id);
    socket.data.roomId = membership.room.id;
    socket.data.playerId = membership.player.id;
    socket.emit('room_joined', createRoomJoinedData(membership.room, membership.player));
    this.gameService.restorePlayerState(membership.room, membership.player);
  }

  private removePlayer(socketId: string): void {
    const disconnected = this.roomManager.disconnect(socketId);
    if (!disconnected) {
      return;
    }

    const { room, player, roomDeleted } = disconnected;
    this.gameService.handleDisconnect(room, player, roomDeleted);
    if (!roomDeleted) {
      this.io.to(room.id).emit('player_left', {
        playerId: player.id,
        players: room.getPlayers().map((entry) => entry.toPublic()),
      });
      this.io.to(room.id).emit('room_state', room.toPublic());
      if (room.vsScreenOpen) {
        this.io.to(room.id).emit(
          'vote_kick_states',
          this.roomManager.getVoteKickStates(room),
        );
      }
    }
  }
}
