import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { requirePermission, requireAnyPermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import { qrVerifyRateLimiter } from '../../middleware/rateLimiter.middleware';
import { checkInSchema, checkOutSchema } from './checkin.validation';
import { checkInHandler, checkOutHandler } from './checkin.controller';

export const checkinRouter = Router();

checkinRouter.post(
  '/check-in',
  requireAuth,
  requirePermission('reservation:checkin'),
  qrVerifyRateLimiter,
  validate(checkInSchema),
  checkInHandler,
);

checkinRouter.post(
  '/check-out',
  requireAuth,
  // Front-desk checkout and the security-exit confirmation share this
  // endpoint; the handler enforces the specific permission for each.
  requireAnyPermission('reservation:checkout', 'checkpoint:confirm_exit'),
  qrVerifyRateLimiter,
  validate(checkOutSchema),
  checkOutHandler,
);