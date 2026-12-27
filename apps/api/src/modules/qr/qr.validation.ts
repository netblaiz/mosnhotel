import { z } from 'zod';

export const issueQrSchema = z.object({
  body: z
    .object({
      reservationId: z.string().uuid(),
      guestId: z.string().uuid(),
      purpose: z.enum(['CHECK_IN', 'CHECK_OUT', 'ROOM_ACCESS', 'SECURITY_EXIT']),
    })
    .strict(),
  query: z.object({}).optional(),
  params: z.object({}).optional(),
});

export const verifyQrSchema = z.object({
  body: z
    .object({
      scannedValue: z.string().min(10).max(4000),
      expectedPurpose: z.enum(['CHECK_IN', 'CHECK_OUT', 'ROOM_ACCESS', 'SECURITY_EXIT']),
      checkpointType: z.enum(['MAIN_ENTRANCE', 'ROOM_DOOR', 'SECURITY_EXIT', 'PARKING', 'FRONT_DESK']),
      propertyId: z.string().uuid(),
      deviceId: z.string().max(200).optional(),
    })
    .strict(),
  query: z.object({}).optional(),
  params: z.object({}).optional(),
});

export const revokeQrSchema = z.object({
  body: z.object({ reason: z.string().min(1).max(500) }).strict(),
  query: z.object({}).optional(),
  params: z.object({ qrTokenId: z.string().uuid() }),
});
