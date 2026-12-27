import { NextFunction, Request, Response } from 'express';
import { ApiError } from '../utils/apiError';

/**
 * Fine-grained permission check (e.g. "reservation:create", "guest:read_pii",
 * "qr:verify_checkout"). Permissions are baked into the access token at login
 * time (see auth.service.ts) so this check is a pure in-memory array lookup —
 * no extra DB round-trip per request.
 *
 * Usage: router.post('/reservations', requireAuth, requirePermission('reservation:create'), handler)
 */
export function requirePermission(...requiredPermissions: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(ApiError.unauthorized());
      return;
    }
    const hasAll = requiredPermissions.every((p) => req.auth!.permissions.includes(p));
    if (!hasAll) {
      next(ApiError.forbidden(`Missing required permission(s): ${requiredPermissions.join(', ')}`));
      return;
    }
    next();
  };
}

/**
 * Passes if the user holds at least one of the listed permissions. Used where
 * one endpoint serves several roles and the precise permission depends on the
 * request body (see the check-out route, which the handler then narrows).
 */
export function requireAnyPermission(...permissions: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(ApiError.unauthorized());
      return;
    }
    if (!permissions.some((p) => req.auth!.permissions.includes(p))) {
      next(ApiError.forbidden(`Requires one of: ${permissions.join(', ')}`));
      return;
    }
    next();
  };
}

/**
 * Ensures a route param / body tenant reference matches the authenticated
 * user's tenant. Defense-in-depth on top of scoping every query by
 * req.auth.tenantId — catches cases where a tenantId is accidentally
 * accepted from client input.
 */
export function enforceTenantMatch(paramName = 'tenantId') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const body = req.body as Record<string, unknown> | undefined;
    const claimed = req.params[paramName] ?? body?.[paramName];
    if (claimed && req.auth && claimed !== req.auth.tenantId) {
      next(ApiError.forbidden('Tenant mismatch'));
      return;
    }
    next();
  };
}