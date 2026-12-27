import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/apiError';
import { addUtcDays, parseIsoDate } from '../dashboard/dashboard.calc';
import * as expenseService from './expense.service';

type Category = 'PAYROLL' | 'UTILITIES' | 'SUPPLIES' | 'MAINTENANCE' | 'MARKETING' | 'OTHER';

export const listExpensesHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const q = req.query as unknown as {
    propertyId?: string;
    category?: Category;
    from?: string;
    to?: string;
    page: number;
    pageSize: number;
  };
  const to = q.to ? (parseIsoDate(q.to) as Date) : undefined;
  const result = await expenseService.listExpenses({
    tenantId: req.auth.tenantId,
    propertyId: q.propertyId,
    category: q.category,
    from: q.from ? (parseIsoDate(q.from) as Date) : undefined,
    toExclusive: to ? addUtcDays(to, 1) : undefined,
    page: q.page,
    pageSize: q.pageSize,
  });
  res.status(200).json(result);
});

export const createExpenseHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const body = req.body as {
    propertyId: string;
    category: Category;
    description: string;
    amount: number;
    currency: string;
    incurredAt: string;
    vendor?: string;
  };
  const expense = await expenseService.createExpense({
    tenantId: req.auth.tenantId,
    actorStaffId: req.auth.userId,
    ...body,
    incurredAt: parseIsoDate(body.incurredAt) as Date,
  });
  res.status(201).json(expense);
});

export const deleteExpenseHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  await expenseService.deleteExpense(req.auth.tenantId, req.params.expenseId, req.auth.userId);
  res.status(204).send();
});