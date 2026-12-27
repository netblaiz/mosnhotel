import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { ApiError } from '../utils/apiError';
import { AuthContext } from '../types/express';

interface AccessTokenPayload {
  sub: string; // userId
  tenantId: string;
  propertyId: string | null;
  roleId: string;
  permissions: string[];
  type: 'access';
}

/**
 * Verifies the Bearer access token and attaches req.auth. Every subsequent
 * handler and repository call uses req.auth.tenantId to scope queries —
 * this is the multi-tenancy isolation boundary (OWASP: Broken Access Control
 * / IDOR prevention across tenants).
 */
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    next(ApiError.unauthorized('Missing bearer token'));
    return;
  }

  const token = header.slice('Bearer '.length);

  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'], // explicit allow-list — never trust the "alg" the client sends
    }) as AccessTokenPayload;

    if (payload.type !== 'access') {
      next(ApiError.unauthorized('Invalid token type'));
      return;
    }

    const auth: AuthContext = {
      userId: payload.sub,
      tenantId: payload.tenantId,
      propertyId: payload.propertyId,
      roleId: payload.roleId,
      permissions: payload.permissions,
    };
    req.auth = auth;
    next();
  } catch {
    next(ApiError.unauthorized('Invalid or expired token'));
  }
}

/**
 * Optional auth: attaches req.auth if a valid token is present, but does not
 * reject the request otherwise. Useful for guest-facing endpoints where a
 * guest may or may not be authenticated (e.g. public property info).
 */
export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    next();
    return;
  }
  requireAuth(req, _res, (err?: unknown) => {
    if (err) {
      req.auth = undefined;
    }
    next();
  });
}
