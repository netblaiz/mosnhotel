import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import { createGuestSchema, getGuestSchema, listGuestsSchema } from './guest.validation';
import { createGuestHandler, getGuestPiiHandler, listGuestsHandler, getGuestHandler } from './guest.controller';

export const guestRouter = Router();

guestRouter.post('/', requireAuth, requirePermission('guest:create'), validate(createGuestSchema), createGuestHandler);

guestRouter.get('/', requireAuth, requirePermission('guest:read'), validate(listGuestsSchema), listGuestsHandler);

guestRouter.get('/:guestId', requireAuth, requirePermission('guest:read'), validate(getGuestSchema), getGuestHandler);

// Separate, more tightly permissioned route for PII access vs. basic guest read.
guestRouter.get(
  '/:guestId/pii',
  requireAuth,
  requirePermission('guest:read_pii'),
  validate(getGuestSchema),
  getGuestPiiHandler,
);