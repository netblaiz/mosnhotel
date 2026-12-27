import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/apiError';
import * as qrService from './qr.service';

export const issueQrHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const { reservationId, guestId, purpose } = req.body;

  const result = await qrService.issueQrToken({
    tenantId: req.auth.tenantId,
    reservationId,
    guestId,
    purpose,
    issuedByStaffId: req.auth.userId,
  });

  res.status(201).json({
    qrTokenId: result.qrTokenId,
    qrImage: result.qrImageDataUrl,
    qrValue: result.qrValue,
    expiresAt: result.expiresAt,
  });
});

/**
 * Called by scanning devices/apps at physical checkpoints (front desk tablet,
 * room-door reader, security-exit kiosk). Authenticated as a staff/device
 * identity with the "qr:verify" permission — NOT the guest.
 */
export const verifyQrHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const { scannedValue, expectedPurpose, checkpointType, propertyId, deviceId } = req.body;

  const result = await qrService.verifyQrToken({
    tenantId: req.auth.tenantId,
    scannedValue,
    expectedPurpose,
    checkpointType,
    propertyId,
    scannedByStaffId: req.auth.userId,
    deviceId,
  });

  // 200 even on denial — this is a valid business outcome the client UI must
  // render clearly (e.g. red screen "ACCESS DENIED — expired"), not a server error.
  res.status(200).json(result);
});

export const revokeQrHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  await qrService.revokeQrToken(req.auth.tenantId, req.params.qrTokenId, req.body.reason);
  res.status(204).send();
});
