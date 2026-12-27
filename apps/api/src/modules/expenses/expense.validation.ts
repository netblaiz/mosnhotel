import { z } from 'zod';
import { parseIsoDate } from '../dashboard/dashboard.calc';

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine((v) => parseIsoDate(v) !== null, 'Not a real calendar date');

const category = z.enum(['PAYROLL', 'UTILITIES', 'SUPPLIES', 'MAINTENANCE', 'MARKETING', 'OTHER']);

export const listExpensesSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z
    .object({
      propertyId: z.string().uuid().optional(),
      category: category.optional(),
      from: isoDate.optional(),
      to: isoDate.optional(),
      page: z.coerce.number().int().positive().default(1),
      pageSize: z.coerce.number().int().positive().max(100).default(25),
    })
    .strict(),
});

export const createExpenseSchema = z.object({
  query: z.object({}).optional(),
  params: z.object({}).optional(),
  body: z
    .object({
      propertyId: z.string().uuid(),
      category,
      description: z.string().min(1).max(200),
      amount: z.number().positive().max(100_000_000),
      currency: z.string().length(3).default('USD'),
      incurredAt: isoDate,
      vendor: z.string().max(120).optional(),
    })
    .strict(),
});

export const deleteExpenseSchema = z.object({
  body: z.object({}).optional(),
  query: z.object({}).optional(),
  params: z.object({ expenseId: z.string().uuid() }),
});