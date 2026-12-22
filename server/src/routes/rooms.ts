import { Router } from 'express';
import type { RoomManager } from '../services/RoomManager.js';

export function createRoomsRouter(roomManager: RoomManager): Router {
  const router = Router();

  router.get('/', (_request, response) => {
    response.json({
      rooms: roomManager.listPublicRooms(),
    });
  });

  return router;
}
