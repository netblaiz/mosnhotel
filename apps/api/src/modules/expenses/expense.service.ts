import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { ApiError } from '../../utils/apiError';
import { assertPropertyInTenant } from '../../utils/tenantScope';
import { recordAudit } from '../audit/audit.service';

type Category = 'PAYROLL' | 'UTILITIES' | 'SUPPLIES' | 'MAINTENANCE' | 'MARKETING' | 'OTHER';

export interface ListExpensesInput {
  tenantId: string;
  propertyId?: string;
  category?: Category;
  from?: Date;
  toExclusive?: Date;
  page: number;
  pageSize: number;
}

export async function listExpenses(input: ListExpensesInput) {
  if (input.propertyId) await assertPropertyInTenant(input.tenantId, input.propertyId);

  const where: Prisma.ExpenseWhereInput = {
    tenantId: input.tenantId,
    ...(input.propertyId ? { propertyId: input.propertyId } : {}),
    ...(input.category ? { category: input.category } : {}),
    ...(input.from || input.toExclusive
      ? { incurredAt: { ...(input.from ? { gte: input.from } : {}), ...(input.toExclusive ? { lt: input.toExclusive } : {}) } }
      : {}),
  };

  const [rows, total, byCategory] = await Promise.all([
    prisma.expense.findMany({
      where,
      orderBy: { incurredAt: 'desc' },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
      include: { property: { select: { name: true } } },
    }),
    prisma.expense.count({ where }),
    prisma.expense.groupBy({ by: ['category'], where, _sum: { amount: true } }),
  ]);

  const categories = byCategory
    .map((c) => ({ category: c.category, amount: Number(c._sum.amount ?? 0) }))
    .sort((a, b) => b.amount - a.amount);

  return {
    items: rows.map((e) => ({
      id: e.id,
      propertyId: e.propertyId,
      propertyName: e.property.name,
      category: e.category,
      description: e.description,
      amount: Number(e.amount),
      currency: e.currency,
      incurredAt: e.incurredAt,
      vendor: e.vendor,
    })),
    total,
    page: input.page,
    pageSize: input.pageSize,
    totalAmount: categories.reduce((t, c) => t + c.amount, 0),
    byCategory: categories,
  };
}

export async function createExpense(input: {
  tenantId: string;
  actorStaffId: string;
  propertyId: string;
  category: Category;
  description: string;
  amount: number;
  currency: string;
  incurredAt: Date;
  vendor?: string;
}) {
  await assertPropertyInTenant(input.tenantId, input.propertyId);

  const expense = await prisma.expense.create({
    data: {
      tenantId: input.tenantId,
      propertyId: input.propertyId,
      category: input.category,
      description: input.description,
      amount: new Prisma.Decimal(input.amount),
      currency: input.currency,
      incurredAt: input.incurredAt,
      vendor: input.vendor,
      recordedByStaffId: input.actorStaffId,
    },
  });

  await recordAudit({
    tenantId: input.tenantId,
    actorType: 'STAFF',
    actorId: input.actorStaffId,
    action: 'expense.recorded',
    entityType: 'Expense',
    entityId: expense.id,
    metadata: { category: input.category, amount: input.amount },
  });
  return expense;
}

export async function deleteExpense(tenantId: string, expenseId: string, actorStaffId: string) {
  const existing = await prisma.expense.findFirst({ where: { id: expenseId, tenantId } });
  if (!existing) throw ApiError.notFound('Expense not found');

  await prisma.expense.delete({ where: { id: existing.id } });
  await recordAudit({
    tenantId,
    actorType: 'STAFF',
    actorId: actorStaffId,
    action: 'expense.deleted',
    entityType: 'Expense',
    entityId: existing.id,
    metadata: { category: existing.category, amount: Number(existing.amount) },
  });
}