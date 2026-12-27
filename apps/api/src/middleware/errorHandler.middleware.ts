import { NextFunction, Request, Response } from 'express';
import { ApiError } from '../utils/apiError';
import { logger } from '../config/logger';
import { isProduction } from '../config/env';

/**
 * Centralized error handler. Operational errors (ApiError) return their
 * structured shape; unexpected errors are logged with full detail server-side
 * but never leak stack traces / internals to the client (OWASP A05).
 */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ApiError) {
    if (err.statusCode >= 500) {
      logger.error({ err, requestId: req.requestId }, err.message);
    } else {
      logger.warn({ code: err.code, requestId: req.requestId }, err.message);
    }
    res.status(err.statusCode).json({
      error: { code: err.code, message: err.message, details: err.details, requestId: req.requestId },
    });
    return;
  }

  logger.error({ err, requestId: req.requestId }, 'Unhandled error');
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: isProduction ? 'An unexpected error occurred' : (err as Error)?.message,
      requestId: req.requestId,
    },
  });
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `Route not found: ${req.method} ${req.path}` } });
}
