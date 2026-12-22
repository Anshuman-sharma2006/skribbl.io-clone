import { createServer as createHttpServer } from 'node:http';
import { Server as SocketServer } from 'socket.io';
import { createApp } from './app.js';
import { getEnvironment } from './config/env.js';
import { RoomManager } from './services/RoomManager.js';
import { GameService } from './services/GameService.js';
import { WordService } from './services/WordService.js';
import { SocketManager } from './sockets/SocketManager.js';
import type { AppServer } from './types/events.js';

export interface Runtime {
  httpServer: ReturnType<typeof createHttpServer>;
  io: AppServer;
  roomManager: RoomManager;
}

export function createRuntime(): Runtime {
  const roomManager = new RoomManager();
  const app = createApp(roomManager);
  const httpServer = createHttpServer(app);
  const environment = getEnvironment();
  const io = new SocketServer(httpServer, {
    cors: {
      origin:
        environment.corsOrigin === '*'
          ? '*'
          : environment.corsOrigin.split(',').map((origin) => origin.trim()),
      methods: ['GET', 'POST'],
    },
  }) as AppServer;
  const gameService = new GameService(
    io,
    roomManager,
    new WordService(),
  );
  new SocketManager(io, roomManager, gameService).register();

  return { httpServer, io, roomManager };
}

export function startServer(): Runtime {
  const runtime = createRuntime();
  const environment = getEnvironment();

  runtime.httpServer.listen(environment.port, () => {
    console.log(
      `[server] listening on http://localhost:${environment.port} (${environment.nodeEnv})`,
    );
  });

  const shutdown = (signal: string): void => {
    console.log(`[server] received ${signal}, shutting down`);
    runtime.io.close();
    runtime.httpServer.close();
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
  return runtime;
}
