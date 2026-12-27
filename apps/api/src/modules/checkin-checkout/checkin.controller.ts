import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/apiError';
import * as checkinService from './checkin.service';

export const checkInHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const { propertyId, scannedValue, deviceId } = req.body;
  const result = await checkinService.checkInViaQr({
    tenantId: req.auth.tenantId,
    propertyId,
    scannedValue,
    staffId: req.auth.userId,
    deviceId,
  });
  res.status(200).json(result);
});

export const checkOutHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const { propertyId, scannedValue, checkpointType, deviceId } = req.body;

  // A security guard may confirm a departure at the exit, but must not be
  // able to run a front-desk checkout (which changes the reservation).
  const required = checkpointType === 'SECURITY_EXIT' ? 'checkpoint:confirm_exit' : 'reservation:checkout';
  if (!req.auth.permissions.includes(required)) {
    throw ApiError.forbidden(`Missing required permission: ${required}`);
  }

  const result = await checkinService.checkOutViaQr({
    tenantId: req.auth.tenantId,
    propertyId,
    scannedValue,
    checkpointType,
    staffId: req.auth.userId,
    deviceId,
  });
  res.status(200).json(result);
});