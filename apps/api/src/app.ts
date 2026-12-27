import express, { Express, Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import { applySecurityMiddleware } from './middleware/security.middleware';
import { createRateLimiter } from './middleware/rateLimiter.middleware';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.middleware';
import { v1Router } from './routes/v1';
import { logger } from './config/logger';
import pinoHttp from 'pino-http';

export function createApp(): Express {
  const app = express();

  applySecurityMiddleware(app);

  // Body size limits — OWASP A05: prevent oversized-payload DoS. QR images
  // are returned as data URLs, never accepted as request bodies, so payloads
  // stay small.
  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: false, limit: '256kb' }));
  app.use(cookieParser());

  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as Request).requestId ?? randomUUID(),
      customLogLevel: (_req, res) => (res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
    }),
  );

  // Global baseline rate limit; auth and QR-verify endpoints layer stricter
  // limits on top (see rateLimiter.middleware.ts).
  app.use('/api', createRateLimiter({ prefix: 'global' }));

  app.get('/healthz', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.use('/api/v1', v1Router);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
