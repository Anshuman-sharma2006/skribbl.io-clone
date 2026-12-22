import type { AppSocket } from '../../types/events.js';
import type { RoomManager } from '../../services/RoomManager.js';
import type { GameService } from '../../services/GameService.js';
import { getMembership, handleSocketEvent } from '../handlerUtils.js';

export function registerChatHandlers(
  socket: AppSocket,
  roomManager: RoomManager,
  gameService: GameService,
): void {
  socket.on('chat', (payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room, player } = getMembership(socket, roomManager);
      gameService.processChat(room, player, payload);
      return undefined;
    });
  });
}
