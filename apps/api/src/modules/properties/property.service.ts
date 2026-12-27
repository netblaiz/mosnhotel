import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { ApiError } from '../../utils/apiError';
import { assertPropertyInTenant } from '../../utils/tenantScope';
import { recordAudit } from '../audit/audit.service';

type RoomStatus = 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE' | 'OUT_OF_ORDER' | 'DIRTY';

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

export function listProperties(tenantId: string) {
  return prisma.property.findMany({
    where: { tenantId },
    orderBy: { name: 'asc' },
    include: { _count: { select: { rooms: true, roomTypes: true } } },
  });
}

export async function createProperty(input: {
  tenantId: string;
  actorStaffId: string;
  name: string;
  city?: string;
  country?: string;
  address?: string;
  timezone: string;
}) {
  const property = await prisma.property.create({
    data: {
      tenantId: input.tenantId,
      name: input.name,
      city: input.city,
      country: input.country,
      address: input.address,
      timezone: input.timezone,
    },
  });
  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.actorStaffId,
    action: 'property.created',
    entityType: 'Property',
    entityId: property.id,
  });
  return property;
}

export async function listRoomTypes(tenantId: string, propertyId: string) {
  await assertPropertyInTenant(tenantId, propertyId);
  return prisma.roomType.findMany({
    where: { tenantId, propertyId },
    orderBy: { name: 'asc' },
    include: { _count: { select: { rooms: true } } },
  });
}

export async function createRoomType(input: {
  tenantId: string;
  actorStaffId: string;
  propertyId: string;
  name: string;
  description?: string;
  basePrice: number;
  currency: string;
  capacity: number;
}) {
  await assertPropertyInTenant(input.tenantId, input.propertyId);
  const roomType = await prisma.roomType.create({
    data: {
      tenantId: input.tenantId,
      propertyId: input.propertyId,
      name: input.name,
      description: input.description,
      basePrice: new Prisma.Decimal(input.basePrice),
      currency: input.currency,
      capacity: input.capacity,
    },
  });
  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.actorStaffId,
    action: 'room_type.created',
    entityType: 'RoomType',
    entityId: roomType.id,
  });
  return roomType;
}

export async function listRooms(tenantId: string, propertyId: string, status?: RoomStatus) {
  await assertPropertyInTenant(tenantId, propertyId);
  return prisma.room.findMany({
    where: { tenantId, propertyId, ...(status ? { status } : {}) },
    orderBy: { roomNumber: 'asc' },
    include: { roomType: { select: { name: true } } },
  });
}

async function assertRoomType(tenantId: string, propertyId: string, roomTypeId: string) {
  const roomType = await prisma.roomType.findFirst({ where: { id: roomTypeId, tenantId, propertyId }, select: { id: true } });
  if (!roomType) throw ApiError.badRequest('That room type does not belong to this property');
}

export async function createRoom(input: {
  tenantId: string;
  actorStaffId: string;
  propertyId: string;
  roomTypeId: string;
  roomNumber: string;
  floor?: string;
}) {
  await assertPropertyInTenant(input.tenantId, input.propertyId);
  await assertRoomType(input.tenantId, input.propertyId, input.roomTypeId);

  try {
    const room = await prisma.room.create({
      data: {
        tenantId: input.tenantId,
        propertyId: input.propertyId,
        roomTypeId: input.roomTypeId,
        roomNumber: input.roomNumber,
        floor: input.floor,
      },
    });
    await recordAudit({
      tenantId: input.tenantId,
      actorType: 'STAFF',
      actorId: input.actorStaffId,
      action: 'room.created',
      entityType: 'Room',
      entityId: room.id,
    });
    return room;
  } catch (err) {
    if (isUniqueViolation(err)) throw ApiError.conflict(`Room ${input.roomNumber} already exists at this property`);
    throw err;
  }
}

/** Creates a run of rooms (e.g. 101–112) in one go; numbers that already exist are skipped. */
export async function createRoomsBulk(input: {
  tenantId: string;
  actorStaffId: string;
  propertyId: string;
  roomTypeId: string;
  from: number;
  to: number;
  prefix: string;
  floor?: string;
}) {
  await assertPropertyInTenant(input.tenantId, input.propertyId);
  await assertRoomType(input.tenantId, input.propertyId, input.roomTypeId);

  const data = [];
  for (let n = input.from; n <= input.to; n++) {
    data.push({
      tenantId: input.tenantId,
      propertyId: input.propertyId,
      roomTypeId: input.roomTypeId,
      roomNumber: `${input.prefix}${n}`,
      floor: input.floor,
    });
  }
  const result = await prisma.room.createMany({ data, skipDuplicates: true });

  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.actorStaffId,
    action: 'room.bulk_created',
    entityType: 'Property',
    entityId: input.propertyId,
    metadata: { requested: data.length, created: result.count },
  });
  return { requested: data.length, created: result.count, skipped: data.length - result.count };
}

export async function updateRoomStatus(input: {
  tenantId: string;
  actorStaffId: string;
  propertyId: string;
  roomId: string;
  status: RoomStatus;
}) {
  const room = await prisma.room.findFirst({
    where: { id: input.roomId, propertyId: input.propertyId, tenantId: input.tenantId },
  });
  if (!room) throw ApiError.notFound('Room not found');

  const updated = await prisma.room.update({ where: { id: room.id }, data: { status: input.status } });
  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.actorStaffId,
    action: 'room.status_changed',
    entityType: 'Room',
    entityId: room.id,
    metadata: { from: room.status, to: input.status },
  });
  return updated;
}