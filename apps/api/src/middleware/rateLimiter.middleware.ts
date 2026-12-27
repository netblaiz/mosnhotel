import rateLimit from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { redis } from '../config/redis';
import { env } from '../config/env';
import { ApiError } from '../utils/apiError';

/**
 * OWASP A04/A07: rate limiting mitigates brute-force credential stuffing and
 * generic resource-exhaustion abuse. Backed by Redis so limits are enforced
 * consistently across multiple API instances (horizontal scaling on AWS/GCP).
 */
export function createRateLimiter(opts?: { windowMs?: number; max?: number; prefix?: string }) {
  return rateLimit({
    windowMs: opts?.windowMs ?? env.RATE_LIMIT_WINDOW_MS,
    limit: opts?.max ?? env.RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    store: new RedisStore({
      // @ts-expect-error ioredis call signature differs slightly from the store's expected type
      sendCommand: (...args: string[]) => redis.call(...args),
      prefix: `rl:${opts?.prefix ?? 'default'}:`,
    }),
    handler: (_req, _res, next) => {
      next(ApiError.tooManyRequests());
    },
  });
}

// Stricter limiter specifically for auth endpoints (login/refresh) — the
// primary target of credential-stuffing attacks.
export const authRateLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 10, prefix: 'auth' });

// Refresh needs a valid, unguessable token, so it is far less attractive to
// brute-force than login — and a browser legitimately calls it on every page
// load. Keeping it on login's 10-per-15-minutes budget would lock people out
// of signing in after a handful of reloads.
export const refreshRateLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 120, prefix: 'auth-refresh' });

// Dedicated limiter for QR verification endpoints at physical checkpoints —
// generous enough for legitimate high-traffic front desks/security posts,
// but still bounded to blunt brute-force guessing of QR tokens.
export const qrVerifyRateLimiter = createRateLimiter({ windowMs: 60_000, max: 60, prefix: 'qr-verify' });