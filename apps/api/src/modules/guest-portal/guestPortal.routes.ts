import { Router } from 'express';
import { validate } from '../../middleware/validate.middleware';
import { createRateLimiter } from '../../middleware/rateLimiter.middleware';
import { requireGuestPortalAuth } from './guestPortal.middleware';
import { getMyStaySchema, requestQrSchema } from './guestPortal.validation';
import { getMyStayHandler, requestQrHandler } from './guestPortal.controller';

export const guestPortalRouter = Router();

// Public-facing (auth is the magic-link token itself, not a staff session) —
// rate limited more tightly than the general API since it's reachable by
// anyone with a link, not just authenticated staff.
const guestPortalRateLimiter = createRateLimiter({ windowMs: 60_000, max: 30, prefix: 'guest-portal' });

guestPortalRouter.get(
  '/stay',
  guestPortalRateLimiter,
  validate(getMyStaySchema),
  requireGuestPortalAuth,
  getMyStayHandler,
);

guestPortalRouter.post(
  '/qr',
  guestPortalRateLimiter,
  validate(requestQrSchema),
  requireGuestPortalAuth,
  requestQrHandler,
);
