import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { ApiError } from '../../utils/apiError';
import { assertPropertyInTenant } from '../../utils/tenantScope';
import { recordAudit } from '../audit/audit.service';

/**
 * The status filter the API exposes is friendlier than the stored status:
 * PENDING means "not due yet", OVERDUE means "due date has passed and still
 * unpaid". Overdue is derived at read time, never stored, so it can't go stale.
 */
export type PaymentStatusFilter = 'PENDING' | 'OVERDUE' | 'PAID' | 'VOID';

function statusClause(status: PaymentStatusFilter | undefined, now: Date): Prisma.PaymentWhereInput {
  switch (status) {
    case 'OVERDUE':
      return { status: 'PENDING', dueDate: { lt: now } };
    case 'PENDING':
      return { status: 'PENDING', dueDate: { gte: now } };
    case 'PAID':
      return { status: 'PAID' };
    case 'VOID':
      return { status: 'VOID' };
    default:
      return {};
  }
}

export interface ListPaymentsInput {
  tenantId: string;
  propertyId?: string;
  status?: PaymentStatusFilter;
  from?: Date;
  toExclusive?: Date;
  page: number;
  pageSize: number;
}

export async function listPayments(input: ListPaymentsInput) {
  const now = new Date();
  if (input.propertyId) await assertPropertyInTenant(input.tenantId, input.propertyId);

  const base: Prisma.PaymentWhereInput = {
    tenantId: input.tenantId,
    ...(input.propertyId ? { propertyId: input.propertyId } : {}),
    ...(input.from || input.toExclusive
      ? { dueDate: { ...(input.from ? { gte: input.from } : {}), ...(input.toExclusive ? { lt: input.toExclusive } : {}) } }
      : {}),
  };
  const where: Prisma.PaymentWhereInput = { AND: [base, statusClause(input.status, now)] };
  const total$ = (extra: Prisma.PaymentWhereInput) =>
    prisma.payment.aggregate({ where: { AND: [base, extra] }, _sum: { amount: true } });

  const [rows, total, collected, pending, overdue] = await Promise.all([
    prisma.payment.findMany({
      where,
      orderBy: { dueDate: 'desc' },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
      include: {
        reservation: {
          select: {
            checkInDate: true,
            checkOutDate: true,
            guests: {
              where: { isPrimary: true },
              take: 1,
              include: { guest: { select: { firstName: true, lastName: true } } },
            },
          },
        },
      },
    }),
    prisma.payment.count({ where }),
    total$({ status: 'PAID' }),
    total$({ status: 'PENDING', dueDate: { gte: now } }),
    total$({ status: 'PENDING', dueDate: { lt: now } }),
  ]);

  return {
    items: rows.map((p) => {
      const guest = p.reservation.guests[0]?.guest;
      return {
        id: p.id,
        reservationId: p.reservationId,
        amount: Number(p.amount),
        currency: p.currency,
        method: p.method,
        status: p.status,
        overdue: p.status === 'PENDING' && p.dueDate.getTime() < now.getTime(),
        dueDate: p.dueDate,
        paidAt: p.paidAt,
        reference: p.reference,
        note: p.note,
        guestName: guest ? `${guest.firstName} ${guest.lastName}` : null,
        checkInDate: p.reservation.checkInDate,
        checkOutDate: p.reservation.checkOutDate,
      };
    }),
    total,
    page: input.page,
    pageSize: input.pageSize,
    totals: {
      collected: Number(collected._sum.amount ?? 0),
      pending: Number(pending._sum.amount ?? 0),
      overdue: Number(overdue._sum.amount ?? 0),
    },
  };
}

export async function createPayment(input: {
  tenantId: string;
  actorStaffId: string;
  reservationId: string;
  amount: number;
  method: 'CARD' | 'CASH' | 'BANK_TRANSFER' | 'OTHER';
  dueDate: Date;
  markPaid: boolean;
  reference?: string;
  note?: string;
}) {
  const reservation = await prisma.reservation.findFirst({
    where: { id: input.reservationId, tenantId: input.tenantId },
    select: { id: true, propertyId: true, currency: true },
  });
  if (!reservation) throw ApiError.notFound('Reservation not found');

  const payment = await prisma.payment.create({
    data: {
      tenantId: input.tenantId,
      propertyId: reservation.propertyId,
      reservationId: reservation.id,
      amount: new Prisma.Decimal(input.amount),
      currency: reservation.currency,
      method: input.method,
      status: input.markPaid ? 'PAID' : 'PENDING',
      dueDate: input.dueDate,
      paidAt: input.markPaid ? new Date() : null,
      reference: input.reference,
      note: input.note,
      recordedByStaffId: input.actorStaffId,
    },
  });

  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.actorStaffId,
    action: 'payment.recorded',
    entityType: 'Payment',
    entityId: payment.id,
    metadata: { amount: input.amount, status: payment.status, method: input.method },
  });
  return payment;
}

export async function markPaid(input: {
  tenantId: string;
  paymentId: string;
  actorStaffId: string;
  method?: 'CARD' | 'CASH' | 'BANK_TRANSFER' | 'OTHER';
  reference?: string;
}) {
  const existing = await prisma.payment.findFirst({ where: { id: input.paymentId, tenantId: input.tenantId } });
  if (!existing) throw ApiError.notFound('Payment not found');
  if (existing.status !== 'PENDING') throw ApiError.conflict(`This payment is already ${existing.status.toLowerCase()}`);

  const updated = await prisma.payment.update({
    where: { id: existing.id },
    data: {
      status: 'PAID',
      paidAt: new Date(),
      ...(input.method ? { method: input.method } : {}),
      ...(input.reference ? { reference: input.reference } : {}),
    },
  });

  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.actorStaffId,
    action: 'payment.marked_paid',
    entityType: 'Payment',
    entityId: existing.id,
    metadata: { amount: Number(existing.amount) },
  });
  return updated;
}

export async function voidPayment(tenantId: string, paymentId: string, actorStaffId: string) {
  const existing = await prisma.payment.findFirst({ where: { id: paymentId, tenantId } });
  if (!existing) throw ApiError.notFound('Payment not found');
  // Voiding money that has already arrived would need a refund flow — not built.
  if (existing.status !== 'PENDING') throw ApiError.conflict('Only an unpaid payment can be voided');

  const updated = await prisma.payment.update({ where: { id: existing.id }, data: { status: 'VOID' } });
  await recordAudit({
    tenantId,
    actorType: 'STAFF',
    actorId: actorStaffId,
    action: 'payment.voided',
    entityType: 'Payment',
    entityId: existing.id,
  });
  return updated;
}