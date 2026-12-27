import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { requireModule } from '../../middleware/module.middleware';
import { validate } from '../../middleware/validate.middleware';
import { createPaymentSchema, listPaymentsSchema, markPaidSchema, voidPaymentSchema } from './payment.validation';
import { createPaymentHandler, listPaymentsHandler, markPaidHandler, voidPaymentHandler } from './payment.controller';

export const paymentRouter = Router();

paymentRouter.use(requireAuth, requireModule('PAYMENTS'));

paymentRouter.get('/', requirePermission('payment:read'), validate(listPaymentsSchema), listPaymentsHandler);
paymentRouter.post('/', requirePermission('payment:write'), validate(createPaymentSchema), createPaymentHandler);
paymentRouter.post('/:paymentId/mark-paid', requirePermission('payment:write'), validate(markPaidSchema), markPaidHandler);
paymentRouter.post('/:paymentId/void', requirePermission('payment:write'), validate(voidPaymentSchema), voidPaymentHandler);