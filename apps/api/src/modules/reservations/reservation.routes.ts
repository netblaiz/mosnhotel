import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { requireModule } from '../../middleware/module.middleware';
import { validate } from '../../middleware/validate.middleware';
import {
  createReservationSchema,
  createGroupBookingSchema,
  getReservationSchema,
  listReservationsSchema,
} from './reservation.validation';
import {
  createReservationHandler,
  createGroupBookingHandler,
  getReservationHandler,
  listReservationsHandler,
} from './reservation.controller';

export const reservationRouter = Router();

reservationRouter.post(
  '/',
  requireAuth,
  requirePermission('reservation:create'),
  validate(createReservationSchema),
  createReservationHandler,
);

// Group booking is an optional, separately-billed module.
reservationRouter.post(
  '/group',
  requireAuth,
  requirePermission('reservation:create'),
  requireModule('GROUP_BOOKING'),
  validate(createGroupBookingSchema),
  createGroupBookingHandler,
);

reservationRouter.get('/', requireAuth, requirePermission('reservation:read'), validate(listReservationsSchema), listReservationsHandler);

reservationRouter.get(
  '/:reservationId',
  requireAuth,
  requirePermission('reservation:read'),
  validate(getReservationSchema),
  getReservationHandler,
);
