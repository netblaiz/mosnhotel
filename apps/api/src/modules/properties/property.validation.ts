import { z } from 'zod';

const roomStatus = z.enum(['AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'OUT_OF_ORDER', 'DIRTY']);
const propertyIdParam = z.object({ propertyId: z.string().uuid() });
const empty = z.object({}).optional();

export const listPropertiesSchema = z.object({ body: empty, query: empty, params: empty });

export const createPropertySchema = z.object({
  query: empty,
  params: empty,
  body: z
    .object({
      name: z.string().min(1).max(120),
      city: z.string().max(80).optional(),
      country: z
        .string()
        .length(2)
        .transform((v) => v.toUpperCase())
        .optional(),
      address: z.string().max(200).optional(),
      timezone: z.string().min(1).max(64).default('UTC'),
    })
    .strict(),
});

export const listRoomTypesSchema = z.object({ body: empty, query: empty, params: propertyIdParam });

export const createRoomTypeSchema = z.object({
  query: empty,
  params: propertyIdParam,
  body: z
    .object({
      name: z.string().min(1).max(80),
      description: z.string().max(500).optional(),
      basePrice: z.number().positive().max(1_000_000),
      currency: z.string().length(3).default('USD'),
      capacity: z.number().int().min(1).max(20).default(2),
    })
    .strict(),
});

export const listRoomsSchema = z.object({
  body: empty,
  params: propertyIdParam,
  query: z.object({ status: roomStatus.optional() }).strict(),
});

export const createRoomSchema = z.object({
  query: empty,
  params: propertyIdParam,
  body: z
    .object({
      roomTypeId: z.string().uuid(),
      roomNumber: z.string().min(1).max(10),
      floor: z.string().max(10).optional(),
    })
    .strict(),
});

export const createRoomsBulkSchema = z.object({
  query: empty,
  params: propertyIdParam,
  body: z
    .object({
      roomTypeId: z.string().uuid(),
      from: z.number().int().min(0).max(99999),
      to: z.number().int().min(0).max(99999),
      prefix: z.string().max(5).default(''),
      floor: z.string().max(10).optional(),
    })
    .strict()
    .refine((b) => b.to >= b.from, { message: '"to" must not be lower than "from"', path: ['to'] })
    .refine((b) => b.to - b.from < 200, { message: 'Add up to 200 rooms at a time', path: ['to'] }),
});

export const updateRoomStatusSchema = z.object({
  query: empty,
  params: z.object({ propertyId: z.string().uuid(), roomId: z.string().uuid() }),
  body: z.object({ status: roomStatus }).strict(),
});