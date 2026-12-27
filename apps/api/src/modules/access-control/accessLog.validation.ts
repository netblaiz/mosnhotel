import { z } from 'zod';

export const listAccessLogsSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z
    .object({
      propertyId: z.string().uuid().optional(),
      checkpointType: z.enum(['MAIN_ENTRANCE', 'ROOM_DOOR', 'SECURITY_EXIT', 'PARKING', 'FRONT_DESK']).optional(),
      result: z
        .enum(['GRANTED', 'DENIED_EXPIRED', 'DENIED_REUSED', 'DENIED_INVALID_SIGNATURE', 'DENIED_REVOKED', 'DENIED_WRONG_PURPOSE'])
        .optional(),
      from: z.string().datetime().optional(),
      to: z.string().datetime().optional(),
      page: z.coerce.number().int().positive().default(1),
      pageSize: z.coerce.number().int().positive().max(100).default(25),
    })
    .strict(),
});
