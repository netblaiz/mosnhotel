import { z } from 'zod';
import { parseIsoDate } from './dashboard.calc';

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine((value) => parseIsoDate(value) !== null, 'Not a real calendar date');

export const summarySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z
    .object({
      propertyId: z.string().uuid().optional(),
      from: isoDate.optional(),
      to: isoDate.optional(),
    })
    .strict(),
});

export const performanceSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z
    .object({
      propertyId: z.string().uuid().optional(),
      range: z.enum(['6M', '12M', 'YTD']).default('6M'),
    })
    .strict(),
});