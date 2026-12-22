import type { RequestHandler } from 'express';

export const requestLogger: RequestHandler = (request, response, next) => {
  const startedAt = Date.now();
  const method = request.method;
  const route = request.originalUrl.split('?')[0] ?? request.path;

  response.once('finish', () => {
    const durationMs = Date.now() - startedAt;
    console.info(
      `[http] ${method} ${route} ${response.statusCode} ${durationMs}ms`,
    );
  });

  next();
};
