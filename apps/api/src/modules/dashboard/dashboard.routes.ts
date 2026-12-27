import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { requireModule } from '../../middleware/module.middleware';
import { validate } from '../../middleware/validate.middleware';
import { performanceSchema, summarySchema } from './dashboard.validation';
import { performanceHandler, summaryHandler } from './dashboard.controller';

export const dashboardRouter = Router();

// The full dashboard is the Analytics module; tenants without it get the
// plain front-line view in the console instead.
dashboardRouter.use(requireAuth, requireModule('ANALYTICS'), requirePermission('dashboard:read'));

dashboardRouter.get('/summary', validate(summarySchema), summaryHandler);
dashboardRouter.get('/performance', validate(performanceSchema), performanceHandler);