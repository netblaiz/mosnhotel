import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/apiError';
import * as reservationService from './reservation.service';

export const createReservationHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const reservation = await reservationService.createReservation({
    tenantId: req.auth.tenantId,
    actorStaffId: req.auth.userId,
    ...req.body,
  });
  res.status(201).json(reservation);
});

export const createGroupBookingHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const result = await reservationService.createGroupBooking({
    tenantId: req.auth.tenantId,
    actorStaffId: req.auth.userId,
    ...req.body,
  });
  res.status(201).json(result);
});

export const getReservationHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const reservation = await reservationService.getReservation(req.auth.tenantId, req.params.reservationId);
  res.status(200).json(reservation);
});

export const listReservationsHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const { propertyId, status, page, pageSize } = req.query as unknown as {
    propertyId?: string;
    status?: string;
    page: number;
    pageSize: number;
  };
  const result = await reservationService.listReservations(req.auth.tenantId, { propertyId, status, page, pageSize });
  res.status(200).json(result);
});
