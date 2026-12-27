import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { requireModule } from '../../middleware/module.middleware';
import { validate } from '../../middleware/validate.middleware';
import { createMaintenanceSchema, listMaintenanceSchema, updateMaintenanceSchema } from './maintenance.validation';
import { createMaintenanceHandler, listMaintenanceHandler, updateMaintenanceHandler } from './maintenance.controller';

export const maintenanceRouter = Router();

maintenanceRouter.use(requireAuth, requireModule('MAINTENANCE'));

maintenanceRouter.get('/', requirePermission('maintenance:read'), validate(listMaintenanceSchema), listMaintenanceHandler);
maintenanceRouter.post('/', requirePermission('maintenance:write'), validate(createMaintenanceSchema), createMaintenanceHandler);
maintenanceRouter.patch(
  '/:requestId',
  requirePermission('maintenance:write'),
  validate(updateMaintenanceSchema),
  updateMaintenanceHandler,
);