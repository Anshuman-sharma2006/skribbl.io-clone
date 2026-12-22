import cors from 'cors';
import express from 'express';
import type { RoomManager } from './services/RoomManager.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import { healthRouter } from './routes/health.js';
import { createRoomsRouter } from './routes/rooms.js';

export function createApp(roomManager: RoomManager): express.Express {
  const app = express();
  const corsOrigin = process.env.CORS_ORIGIN ?? '*';

  app.disable('x-powered-by');
  app.use(requestLogger);
  app.use(
    cors({
      origin:
        corsOrigin === '*'
          ? '*'
          : corsOrigin.split(',').map((origin) => origin.trim()),
      methods: ['GET', 'POST', 'OPTIONS'],
    }),
  );
  app.use(express.json({ limit: '10kb' }));
  app.use('/api/health', healthRouter);
  app.use('/api/rooms', createRoomsRouter(roomManager));
  app.use(errorHandler);
  return app;
}
