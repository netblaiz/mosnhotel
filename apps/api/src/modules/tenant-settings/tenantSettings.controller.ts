import { Request, Response } from 'express';
import { ModuleKey } from '@prisma/client';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/apiError';
import * as tenantSettingsService from './tenantSettings.service';

export const listModulesHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const modules = await tenantSettingsService.listModules(req.auth.tenantId);
  res.status(200).json(modules);
});

export const setModuleEnabledHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const record = await tenantSettingsService.setModuleEnabled({
    tenantId: req.auth.tenantId,
    moduleKey: req.params.moduleKey as ModuleKey,
    enabled: req.body.enabled,
    actorStaffId: req.auth.userId,
  });
  res.status(200).json(record);
});