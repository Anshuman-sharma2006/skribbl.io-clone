import type { AppSocket } from '../../types/events.js';
import type { RoomManager } from '../../services/RoomManager.js';
import type { GameService } from '../../services/GameService.js';
import { getMembership, handleSocketEvent } from '../handlerUtils.js';

export function registerGameHandlers(
  socket: AppSocket,
  roomManager: RoomManager,
  gameService: GameService,
): void {
  socket.on('word_chosen', (payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room, player } = getMembership(socket, roomManager);
      gameService.chooseWord(room, player, payload);
      return undefined;
    });
  });

  socket.on('guess', (payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room, player } = getMembership(socket, roomManager);
      gameService.processGuess(room, player, payload);
      return undefined;
    });
  });
}
