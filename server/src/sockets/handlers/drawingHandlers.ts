import type { AppSocket } from '../../types/events.js';
import type { RoomManager } from '../../services/RoomManager.js';
import type { GameService } from '../../services/GameService.js';
import { getMembership, handleSocketEvent } from '../handlerUtils.js';

export function registerDrawingHandlers(
  socket: AppSocket,
  roomManager: RoomManager,
  gameService: GameService,
): void {
  socket.on('draw_start', (payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room, player } = getMembership(socket, roomManager);
      gameService.recordDraw(room, player, 'start', payload);
      return undefined;
    });
  });

  socket.on('draw_move', (payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room, player } = getMembership(socket, roomManager);
      gameService.recordDraw(room, player, 'move', payload);
      return undefined;
    });
  });

  socket.on('draw_end', (payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room, player } = getMembership(socket, roomManager);
      gameService.recordDraw(room, player, 'end', payload);
      return undefined;
    });
  });

  socket.on('canvas_clear', (_payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room, player } = getMembership(socket, roomManager);
      gameService.clearCanvas(room, player);
      return undefined;
    });
  });

  socket.on('draw_undo', (_payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room, player } = getMembership(socket, roomManager);
      gameService.undoStroke(room, player);
      return undefined;
    });
  });

  socket.on('get_canvas_state', (_payload, ack) => {
    handleSocketEvent(socket, ack, () => {
      const { room } = getMembership(socket, roomManager);
      gameService.sendCanvasState(room, socket.id);
      return undefined;
    });
  });
}
