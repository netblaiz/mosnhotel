import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/apiError';
import * as maintenanceService from './maintenance.service';

type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
type Status = 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export const listMaintenanceHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const q = req.query as unknown as {
    propertyId?: string;
    status?: maintenanceService.MaintenanceStatusFilter;
    priority?: Priority;
    page: number;
    pageSize: number;
  };
  const result = await maintenanceService.listMaintenance({ tenantId: req.auth.tenantId, ...q });
  res.status(200).json(result);
});

export const createMaintenanceHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const body = req.body as {
    propertyId: string;
    roomId?: string;
    title: string;
    description?: string;
    priority: Priority;
  };
  const request = await maintenanceService.createMaintenance({
    tenantId: req.auth.tenantId,
    actorStaffId: req.auth.userId,
    ...body,
  });
  res.status(201).json(request);
});

export const updateMaintenanceHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const patch = req.body as { status?: Status; priority?: Priority; assignedTo?: string | null };
  const request = await maintenanceService.updateMaintenance({
    tenantId: req.auth.tenantId,
    requestId: req.params.requestId,
    actorStaffId: req.auth.userId,
    patch,
  });
  res.status(200).json(request);
});