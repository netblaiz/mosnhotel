import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './config/prisma';
import { redis } from './config/redis';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(`API listening on port ${env.PORT} [${env.NODE_ENV}]`);
});

// Graceful shutdown: finish in-flight requests, then close DB/Redis
// connections cleanly. Important in containerised deployments (ECS/GKE) where
// SIGTERM precedes a hard kill.
function shutdown(signal: string): void {
  logger.info(`Received ${signal}, shutting down gracefully...`);

  server.close(() => {
    prisma
      .$disconnect()
      .then(() => {
        redis.disconnect();
        logger.info('Shutdown complete');
        process.exit(0);
      })
      .catch((err: unknown) => {
        logger.error({ err }, 'Error during shutdown');
        process.exit(1);
      });
  });

  // Force-exit if shutdown hangs.
  setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error({ reason }, 'Unhandled promise rejection');
});

process.on('uncaughtException', (err) => {
  logger.error({ err }, 'Uncaught exception — exiting');
  process.exit(1);
});