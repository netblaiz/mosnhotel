import { z } from 'zod';

const priority = z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);
const status = z.enum(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']);

export const listMaintenanceSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z
    .object({
      propertyId: z.string().uuid().optional(),
      status: z.union([z.literal('active'), status]).optional(),
      priority: priority.optional(),
      page: z.coerce.number().int().positive().default(1),
      pageSize: z.coerce.number().int().positive().max(100).default(25),
    })
    .strict(),
});

export const createMaintenanceSchema = z.object({
  query: z.object({}).optional(),
  params: z.object({}).optional(),
  body: z
    .object({
      propertyId: z.string().uuid(),
      roomId: z.string().uuid().optional(),
      title: z.string().min(1).max(120),
      description: z.string().max(2000).optional(),
      priority: priority.default('MEDIUM'),
    })
    .strict(),
});

export const updateMaintenanceSchema = z.object({
  query: z.object({}).optional(),
  params: z.object({ requestId: z.string().uuid() }),
  body: z
    .object({
      status: status.optional(),
      priority: priority.optional(),
      assignedTo: z.string().max(120).nullable().optional(),
    })
    .strict()
    .refine((b) => Object.keys(b).length > 0, { message: 'Nothing to update' }),
});