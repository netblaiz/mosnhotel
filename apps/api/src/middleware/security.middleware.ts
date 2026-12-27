import { Express, NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import hpp from 'hpp';
import compression from 'compression';
import { randomUUID } from 'node:crypto';
import { env, isProduction } from '../config/env';
import { ApiError } from '../utils/apiError';
import { logger } from '../config/logger';

const allowedOrigins = env.CORS_ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);

/**
 * Applies the baseline OWASP-aligned security middleware stack. Call once in app.ts
 * before any routes are registered.
 *
 *  - Helmet: sets secure headers (CSP, HSTS, X-Frame-Options, X-Content-Type-Options,
 *    Referrer-Policy, etc.) — OWASP A05 Security Misconfiguration.
 *  - CORS: explicit allow-list, no wildcard in production, credentials handled carefully.
 *  - HPP: strips duplicate/HTTP-parameter-pollution query params — mitigates
 *    param-pollution based validation bypass.
 *  - Request ID: every request gets a correlation ID for audit logs / tracing.
 *  - Body size limits are applied in app.ts alongside express.json().
 */
export function applySecurityMiddleware(app: Express): void {
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // required for correct req.ip behind AWS/GCP load balancers

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: isProduction ? [] : null,
        },
      },
      crossOriginResourcePolicy: { policy: 'same-site' },
      hsts: isProduction ? { maxAge: 63072000, includeSubDomains: true, preload: true } : false,
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );

  app.use(
    cors({
      origin(origin, callback) {
        // Allow non-browser clients (mobile apps, server-to-server) with no Origin header.
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        // Say which origin was refused and what the allow-list holds, so a
        // mismatch (wrong port, 127.0.0.1 vs localhost, trailing slash) is a
        // ten-second diagnosis instead of a guessing game. Server-side only.
        logger.warn({ origin, allowedOrigins }, 'CORS: request origin is not in CORS_ALLOWED_ORIGINS');
        callback(new ApiError(403, 'CORS_FORBIDDEN', 'Origin not allowed'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-Tenant-Slug'],
      maxAge: 600,
    }),
  );

  app.use(hpp());
  app.use(compression());

  app.use((req: Request, _res: Response, next: NextFunction) => {
    req.requestId = (req.headers['x-request-id'] as string) || randomUUID();
    next();
  });
}