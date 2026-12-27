import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/apiError';
import { addUtcDays, parseIsoDate } from '../dashboard/dashboard.calc';
import * as paymentService from './payment.service';

const DAY_MS = 86_400_000;

export const listPaymentsHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const q = req.query as unknown as {
    propertyId?: string;
    status?: paymentService.PaymentStatusFilter;
    from?: string;
    to?: string;
    page: number;
    pageSize: number;
  };
  const from = q.from ? (parseIsoDate(q.from) as Date) : undefined;
  const to = q.to ? (parseIsoDate(q.to) as Date) : undefined;
  const result = await paymentService.listPayments({
    tenantId: req.auth.tenantId,
    propertyId: q.propertyId,
    status: q.status,
    from,
    toExclusive: to ? addUtcDays(to, 1) : undefined,
    page: q.page,
    pageSize: q.pageSize,
  });
  res.status(200).json(result);
});

export const createPaymentHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const body = req.body as {
    reservationId: string;
    amount: number;
    method: 'CARD' | 'CASH' | 'BANK_TRANSFER' | 'OTHER';
    dueDate: string;
    markPaid: boolean;
    reference?: string;
    note?: string;
  };
  // A payment is due by the END of its due day. Storing midnight would make
  // it show as overdue from the first minute of the day it's actually due.
  const dueDate = new Date((parseIsoDate(body.dueDate) as Date).getTime() + DAY_MS - 1000);
  const payment = await paymentService.createPayment({
    tenantId: req.auth.tenantId,
    actorStaffId: req.auth.userId,
    ...body,
    dueDate,
  });
  res.status(201).json(payment);
});

export const markPaidHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const body = req.body as { method?: 'CARD' | 'CASH' | 'BANK_TRANSFER' | 'OTHER'; reference?: string };
  const payment = await paymentService.markPaid({
    tenantId: req.auth.tenantId,
    paymentId: req.params.paymentId,
    actorStaffId: req.auth.userId,
    ...body,
  });
  res.status(200).json(payment);
});

export const voidPaymentHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const payment = await paymentService.voidPayment(req.auth.tenantId, req.params.paymentId, req.auth.userId);
  res.status(200).json(payment);
});