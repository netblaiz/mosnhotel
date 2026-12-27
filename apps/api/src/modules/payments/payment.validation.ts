import { z } from 'zod';
import { parseIsoDate } from '../dashboard/dashboard.calc';

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine((v) => parseIsoDate(v) !== null, 'Not a real calendar date');

const method = z.enum(['CARD', 'CASH', 'BANK_TRANSFER', 'OTHER']);

export const listPaymentsSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z
    .object({
      propertyId: z.string().uuid().optional(),
      status: z.enum(['PENDING', 'OVERDUE', 'PAID', 'VOID']).optional(),
      from: isoDate.optional(),
      to: isoDate.optional(),
      page: z.coerce.number().int().positive().default(1),
      pageSize: z.coerce.number().int().positive().max(100).default(25),
    })
    .strict(),
});

export const createPaymentSchema = z.object({
  query: z.object({}).optional(),
  params: z.object({}).optional(),
  body: z
    .object({
      reservationId: z.string().uuid(),
      amount: z.number().positive().max(10_000_000),
      method: method.default('CARD'),
      dueDate: isoDate,
      markPaid: z.boolean().default(false),
      reference: z.string().max(100).optional(),
      note: z.string().max(500).optional(),
    })
    .strict(),
});

export const markPaidSchema = z.object({
  query: z.object({}).optional(),
  params: z.object({ paymentId: z.string().uuid() }),
  body: z.object({ method: method.optional(), reference: z.string().max(100).optional() }).strict(),
});

export const voidPaymentSchema = z.object({
  body: z.object({}).optional(),
  query: z.object({}).optional(),
  params: z.object({ paymentId: z.string().uuid() }),
});