import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import { listModulesSchema, setModuleEnabledSchema } from './tenantSettings.validation';
import { listModulesHandler, setModuleEnabledHandler } from './tenantSettings.controller';

export const tenantSettingsRouter = Router();

tenantSettingsRouter.use(requireAuth, requirePermission('tenant:manage_modules'));

tenantSettingsRouter.get('/modules', validate(listModulesSchema), listModulesHandler);
tenantSettingsRouter.patch('/modules/:moduleKey', validate(setModuleEnabledSchema), setModuleEnabledHandler);