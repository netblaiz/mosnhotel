import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/apiError';
import * as guestService from './guest.service';

export const createGuestHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const guest = await guestService.createGuest({
    tenantId: req.auth.tenantId,
    ...req.body,
    actorStaffId: req.auth.userId,
  });
  res.status(201).json(guest);
});

export const getGuestPiiHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const guest = await guestService.getGuestWithPii(req.auth.tenantId, req.params.guestId, req.auth.userId);
  res.status(200).json(guest);
});

export const listGuestsHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const { search } = req.query as { search?: string };
  const guests = await guestService.listGuests(req.auth.tenantId, search);
  res.status(200).json(guests);
});

export const getGuestHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const guest = await guestService.getGuest(req.auth.tenantId, req.params.guestId);
  res.status(200).json(guest);
});