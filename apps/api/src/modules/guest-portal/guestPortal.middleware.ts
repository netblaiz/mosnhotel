import { NextFunction, Request, Response } from 'express';
import { verifyPortalToken } from './guestPortal.service';
import { ApiError } from '../../utils/apiError';

/**
 * Verifies the guest's magic-link token, read from the query string on GET
 * requests and the body on POST requests. This is a deliberately narrow
 * auth context — it grants access to exactly one reservation+guest, nothing
 * else, and none of the staff RBAC permissions apply here.
 */
export function requireGuestPortalAuth(req: Request, _res: Response, next: NextFunction): void {
  const raw = (req.query.token as string | undefined) ?? (req.body?.token as string | undefined);
  if (!raw) {
    next(ApiError.unauthorized('Missing access token'));
    return;
  }

  try {
    const payload = verifyPortalToken(raw);
    req.guestPortalAuth = {
      tenantId: payload.tenantId,
      reservationId: payload.reservationId,
      guestId: payload.guestId,
    };
    next();
  } catch (err) {
    next(err);
  }
}