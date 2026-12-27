import Redis from 'ioredis';
import { env } from './env';
import { logger } from './logger';

// Redis serves three purposes in this system:
//   1. Rate limiting store (express-rate-limit / rate-limit-redis)
//   2. General response/query caching
//   3. QR nonce single-use enforcement — the atomic SET NX EX pattern used in
//      qr.service.ts is what actually prevents a replayed/screenshotted QR
//      from being accepted twice, even under concurrent scan attempts.
export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
});

redis.on('error', (err) => {
  logger.error({ err }, 'Redis connection error');
});

redis.on('connect', () => {
  logger.info('Redis connected');
});
