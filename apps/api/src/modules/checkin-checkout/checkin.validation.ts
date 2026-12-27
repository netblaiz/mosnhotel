import { z } from 'zod';

export const checkInSchema = z.object({
  body: z
    .object({
      propertyId: z.string().uuid(),
      scannedValue: z.string().min(10).max(4000),
      deviceId: z.string().max(200).optional(),
    })
    .strict(),
  query: z.object({}).optional(),
  params: z.object({}).optional(),
});

export const checkOutSchema = z.object({
  body: z
    .object({
      propertyId: z.string().uuid(),
      scannedValue: z.string().min(10).max(4000),
      checkpointType: z.enum(['FRONT_DESK', 'SECURITY_EXIT']).default('FRONT_DESK'),
      deviceId: z.string().max(200).optional(),
    })
    .strict(),
  query: z.object({}).optional(),
  params: z.object({}).optional(),
});
