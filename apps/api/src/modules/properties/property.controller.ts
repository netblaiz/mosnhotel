import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/apiError';
import * as propertyService from './property.service';

type RoomStatus = 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE' | 'OUT_OF_ORDER' | 'DIRTY';

export const listPropertiesHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  res.status(200).json(await propertyService.listProperties(req.auth.tenantId));
});

export const createPropertyHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const body = req.body as { name: string; city?: string; country?: string; address?: string; timezone: string };
  const property = await propertyService.createProperty({
    tenantId: req.auth.tenantId,
    actorStaffId: req.auth.userId,
    ...body,
  });
  res.status(201).json(property);
});

export const listRoomTypesHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  res.status(200).json(await propertyService.listRoomTypes(req.auth.tenantId, req.params.propertyId));
});

export const createRoomTypeHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const body = req.body as {
    name: string;
    description?: string;
    basePrice: number;
    currency: string;
    capacity: number;
  };
  const roomType = await propertyService.createRoomType({
    tenantId: req.auth.tenantId,
    actorStaffId: req.auth.userId,
    propertyId: req.params.propertyId,
    ...body,
  });
  res.status(201).json(roomType);
});

export const listRoomsHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const { status } = req.query as { status?: RoomStatus };
  res.status(200).json(await propertyService.listRooms(req.auth.tenantId, req.params.propertyId, status));
});

export const createRoomHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const body = req.body as { roomTypeId: string; roomNumber: string; floor?: string };
  const room = await propertyService.createRoom({
    tenantId: req.auth.tenantId,
    actorStaffId: req.auth.userId,
    propertyId: req.params.propertyId,
    ...body,
  });
  res.status(201).json(room);
});

export const createRoomsBulkHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const body = req.body as { roomTypeId: string; from: number; to: number; prefix: string; floor?: string };
  const result = await propertyService.createRoomsBulk({
    tenantId: req.auth.tenantId,
    actorStaffId: req.auth.userId,
    propertyId: req.params.propertyId,
    ...body,
  });
  res.status(201).json(result);
});

export const updateRoomStatusHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const { status } = req.body as { status: RoomStatus };
  const room = await propertyService.updateRoomStatus({
    tenantId: req.auth.tenantId,
    actorStaffId: req.auth.userId,
    propertyId: req.params.propertyId,
    roomId: req.params.roomId,
    status,
  });
  res.status(200).json(room);
});