import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import { qrVerifyRateLimiter } from '../../middleware/rateLimiter.middleware';
import { issueQrSchema, verifyQrSchema, revokeQrSchema } from './qr.validation';
import { issueQrHandler, verifyQrHandler, revokeQrHandler } from './qr.controller';

export const qrRouter = Router();

qrRouter.post(
  '/issue',
  requireAuth,
  requirePermission('qr:issue'),
  validate(issueQrSchema),
  issueQrHandler,
);

qrRouter.post(
  '/verify',
  requireAuth,
  requirePermission('qr:verify'),
  qrVerifyRateLimiter,
  validate(verifyQrSchema),
  verifyQrHandler,
);

qrRouter.post(
  '/:qrTokenId/revoke',
  requireAuth,
  requirePermission('qr:revoke'),
  validate(revokeQrSchema),
  revokeQrHandler,
);
