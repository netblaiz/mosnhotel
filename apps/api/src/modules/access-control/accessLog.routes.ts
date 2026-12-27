import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import { listAccessLogsSchema } from './accessLog.validation';
import { listAccessLogsHandler } from './accessLog.controller';

export const accessLogRouter = Router();

accessLogRouter.get(
  '/',
  requireAuth,
  requirePermission('access_log:read'),
  validate(listAccessLogsSchema),
  listAccessLogsHandler,
);
