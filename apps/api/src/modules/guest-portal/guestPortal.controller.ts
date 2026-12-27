import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/apiError';
import * as guestPortalService from './guestPortal.service';

export const getMyStayHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.guestPortalAuth) throw ApiError.unauthorized();
  const stay = await guestPortalService.getMyStay(req.guestPortalAuth);
  res.status(200).json(stay);
});

export const requestQrHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.guestPortalAuth) throw ApiError.unauthorized();
  const { purpose } = req.body;
  const result = await guestPortalService.requestSelfServiceQr(req.guestPortalAuth, purpose);
  res.status(201).json(result);
});
