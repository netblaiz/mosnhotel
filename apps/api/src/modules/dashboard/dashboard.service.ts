import { prisma } from '../../config/prisma';
import { maintenanceReference } from '../../utils/reference';
import * as calc from './dashboard.calc';

// Stays that can appear on the dashboard. CONFIRMED is only needed for the
// occupancy forecast on a future night; revenue itself counts only guests who
// actually stayed (CHECKED_IN / CHECKED_OUT), up to today — see earnedWindow.
const STAY_STATUSES = ['CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT'] as const;
const EARNED_STATUSES = ['CHECKED_IN', 'CHECKED_OUT'];
const ACTIVE_MAINTENANCE = ['OPEN', 'ASSIGNED', 'IN_PROGRESS'] as const;

function sum<T>(items: T[], pick: (item: T) => number): number {
  return items.reduce((total, item) => total + pick(item), 0);
}

function mostCommon(values: string[], fallback: string): string {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = fallback;
  let bestCount = 0;
  for (const [value, count] of counts) {
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

export interface SummaryInput {
  tenantId: string;
  propertyId?: string;
  from: Date;
  to: Date; // inclusive
  modules: string[];
  now?: Date;
}

/**
 * Everything the dashboard's top two rows need, in one round trip.
 *
 * Sections that belong to an optional module (collection → PAYMENTS,
 * maintenance → MAINTENANCE) come back as null when the module is off, so the
 * client can show a "switch this on" card rather than an error.
 *
 * Mixed currencies are NOT converted: amounts are summed as-is and labelled
 * with the most common currency. Fine for a single-currency hotel group.
 */
export async function getSummary(input: SummaryInput) {
  const now = input.now ?? new Date();
  const today = calc.startOfUtcDay(now);
  const rangeEnd = calc.addUtcDays(input.to, 1);
  const previous = calc.previousPeriod(input.from, input.to);
  const scoped = input.propertyId ? { propertyId: input.propertyId } : {};
  const has = (key: string) => input.modules.includes(key);

  const [properties, rooms, stayRows] = await Promise.all([
    prisma.property.findMany({
      where: { tenantId: input.tenantId, ...(input.propertyId ? { id: input.propertyId } : {}) },
      select: { city: true, createdAt: true },
    }),
    prisma.room.findMany({ where: { tenantId: input.tenantId, ...scoped }, select: { status: true } }),
    prisma.reservation.findMany({
      where: {
        tenantId: input.tenantId,
        ...scoped,
        status: { in: [...STAY_STATUSES] },
        checkInDate: { lt: rangeEnd },
        checkOutDate: { gt: previous.from },
      },
      select: { checkInDate: true, checkOutDate: true, rateAmount: true, currency: true, status: true },
    }),
  ]);

  const stays = stayRows.map((r) => ({
    checkInDate: r.checkInDate,
    checkOutDate: r.checkOutDate,
    rateAmount: Number(r.rateAmount),
    currency: r.currency,
    status: r.status,
  }));

  // Revenue is "earned so far": nights stayed up to today. When the range
  // runs past today, the previous period is cut to the same number of days,
  // so "this month so far" is compared with the same stretch of last month.
  const earnedStays = stays.filter((s) => EARNED_STATUSES.includes(s.status));
  const earned = calc.earnedWindow(input.from, rangeEnd, today);
  const revenue = sum(earnedStays, (s) => calc.revenueInRange(s, input.from, earned.end));
  const previousRevenue = sum(earnedStays, (s) =>
    calc.revenueInRange(s, previous.from, calc.addUtcDays(previous.from, earned.days)),
  );
  const changePct = calc.percentChange(revenue, previousRevenue);

  // Occupancy is a snapshot on one night: today if the range includes it,
  // otherwise the range's nearest end. A past night counts only guests who
  // actually stayed; a future night counts confirmed bookings (expected).
  const asOf = calc.clampDate(today, input.from, input.to);
  const asOfIsFuture = asOf.getTime() > today.getTime();
  const occupiedOnNight = stays.filter(
    (s) => (s.status !== 'CONFIRMED' || asOfIsFuture) && calc.isOccupiedOn(s, asOf),
  ).length;

  const totalRooms = rooms.length;
  const maintenanceRooms = rooms.filter((r) => r.status === 'MAINTENANCE' || r.status === 'OUT_OF_ORDER').length;
  const occupied = Math.min(occupiedOnNight, Math.max(totalRooms - maintenanceRooms, 0));
  const available = Math.max(totalRooms - occupied - maintenanceRooms, 0);
  const occupancyPct = totalRooms > 0 ? calc.round((occupied / totalRooms) * 100, 1) : 0;

  const locations = new Set(properties.map((p) => p.city?.trim().toLowerCase()).filter(Boolean)).size;
  const addedInRange = properties.filter((p) => p.createdAt >= input.from && p.createdAt < rangeEnd).length;

  let collection: null | {
    collected: number;
    pending: number;
    overdue: number;
    rate: number | null;
    series: number[];
  } = null;

  if (has('PAYMENTS')) {
    const payments = await prisma.payment.findMany({
      where: {
        tenantId: input.tenantId,
        ...scoped,
        status: { in: ['PENDING', 'PAID'] },
        dueDate: { gte: input.from, lt: rangeEnd },
      },
      select: { amount: true, status: true, dueDate: true, paidAt: true },
    });

    let collected = 0;
    let pending = 0;
    let overdue = 0;
    const paidEvents: { at: Date; amount: number }[] = [];
    for (const p of payments) {
      const amount = Number(p.amount);
      if (p.status === 'PAID') {
        collected += amount;
        paidEvents.push({ at: p.paidAt ?? p.dueDate, amount });
      } else if (p.dueDate.getTime() < now.getTime()) {
        overdue += amount;
      } else {
        pending += amount;
      }
    }

    const total = collected + pending + overdue;
    const buckets = Math.max(2, Math.min(calc.diffDays(rangeEnd, input.from), 31));
    collection = {
      collected: calc.round(collected),
      pending: calc.round(pending),
      overdue: calc.round(overdue),
      rate: total > 0 ? calc.round((collected / total) * 100, 1) : null,
      series: calc.cumulativeBuckets(paidEvents, input.from, rangeEnd, buckets).map((v) => calc.round(v)),
    };
  }

  let maintenance: null | {
    open: number;
    inProgress: number;
    completed: number;
    urgent: number;
    recent: {
      id: string;
      reference: string;
      title: string;
      propertyName: string;
      roomNumber: string | null;
      priority: string;
      status: string;
    }[];
  } = null;

  if (has('MAINTENANCE')) {
    const base = { tenantId: input.tenantId, ...scoped };
    const [open, inProgress, urgent, completed, recent] = await Promise.all([
      prisma.maintenanceRequest.count({ where: { ...base, status: { in: ['OPEN', 'ASSIGNED'] } } }),
      prisma.maintenanceRequest.count({ where: { ...base, status: 'IN_PROGRESS' } }),
      prisma.maintenanceRequest.count({ where: { ...base, status: { in: [...ACTIVE_MAINTENANCE] }, priority: 'URGENT' } }),
      prisma.maintenanceRequest.count({
        where: { ...base, status: 'COMPLETED', completedAt: { gte: input.from, lt: rangeEnd } },
      }),
      prisma.maintenanceRequest.findMany({
        where: { ...base, status: { in: [...ACTIVE_MAINTENANCE] } },
        orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
        take: 3,
        include: { property: { select: { name: true } }, room: { select: { roomNumber: true } } },
      }),
    ]);

    maintenance = {
      open,
      inProgress,
      completed,
      urgent,
      recent: recent.map((r) => ({
        id: r.id,
        reference: maintenanceReference(r.id),
        title: r.title,
        propertyName: r.property.name,
        roomNumber: r.room?.roomNumber ?? null,
        priority: r.priority,
        status: r.status,
      })),
    };
  }

  return {
    range: { from: calc.toIsoDate(input.from), to: calc.toIsoDate(input.to), asOf: calc.toIsoDate(asOf) },
    currency: mostCommon(stays.map((s) => s.currency), 'USD'),
    kpis: {
      properties: { total: properties.length, locations, addedInRange },
      rooms: { total: totalRooms, occupied },
      revenue: {
        amount: calc.round(revenue),
        previous: calc.round(previousRevenue),
        changePct: changePct === null ? null : calc.round(changePct, 1),
      },
    },
    occupancy: { total: totalRooms, occupied, available, maintenance: maintenanceRooms, pct: occupancyPct },
    collection,
    maintenance,
  };
}

export interface PerformanceInput {
  tenantId: string;
  propertyId?: string;
  range: calc.PerformanceRange;
  modules: string[];
  now?: Date;
}

/**
 * Month-by-month revenue (and, if the EXPENSES module is on, expenses and net
 * income) for the performance chart, plus the headline figures for the
 * current month.
 *
 * ADR   = revenue per room-night sold.
 * RevPAR = revenue per room-night AVAILABLE. Available nights use today's
 * room count for every month, so a hotel that added rooms recently will look
 * slightly low in earlier months.
 */
export async function getPerformance(input: PerformanceInput) {
  const now = input.now ?? new Date();
  const months = calc.periodMonths(input.range, now);
  const windowStart = months[0];
  const windowEnd = calc.addUtcMonths(months[months.length - 1], 1);
  const scoped = input.propertyId ? { propertyId: input.propertyId } : {};
  const expensesOn = input.modules.includes('EXPENSES');

  const [roomCount, stayRows, expenseRows] = await Promise.all([
    prisma.room.count({ where: { tenantId: input.tenantId, ...scoped } }),
    prisma.reservation.findMany({
      where: {
        tenantId: input.tenantId,
        ...scoped,
        status: { in: ['CHECKED_IN', 'CHECKED_OUT'] },
        checkInDate: { lt: windowEnd },
        checkOutDate: { gt: windowStart },
      },
      select: { checkInDate: true, checkOutDate: true, rateAmount: true, currency: true },
    }),
    expensesOn
      ? prisma.expense.findMany({
          where: { tenantId: input.tenantId, ...scoped, incurredAt: { gte: windowStart, lt: windowEnd } },
          select: { amount: true, incurredAt: true },
        })
      : Promise.resolve([] as { amount: unknown; incurredAt: Date }[]),
  ]);

  const stays = stayRows.map((r) => ({
    checkInDate: r.checkInDate,
    checkOutDate: r.checkOutDate,
    rateAmount: Number(r.rateAmount),
  }));
  const label = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });

  const today = calc.startOfUtcDay(now);

  const data = months.map((monthStart) => {
    const monthEnd = calc.addUtcMonths(monthStart, 1);
    // The month in progress is measured to date, so revenue, room-nights and
    // expenses all cover the same stretch and the margin is honest.
    const earned = calc.earnedWindow(monthStart, monthEnd, today);
    const revenue = sum(stays, (s) => calc.revenueInRange(s, monthStart, earned.end));
    const nightsSold = sum(stays, (s) => calc.nightsInRange(s, monthStart, earned.end));
    const availableNights = roomCount * earned.days;
    const expenses = expensesOn
      ? sum(
          expenseRows.filter((e) => e.incurredAt >= monthStart && e.incurredAt < monthEnd),
          (e) => Number(e.amount),
        )
      : null;

    return {
      month: monthStart.toISOString().slice(0, 7),
      label: label.format(monthStart),
      revenue: calc.round(revenue),
      expenses: expenses === null ? null : calc.round(expenses),
      net: expenses === null ? null : calc.round(revenue - expenses),
      nightsSold,
      availableNights,
      occupancyPct: availableNights > 0 ? calc.round((nightsSold / availableNights) * 100, 1) : 0,
      partial: earned.end.getTime() < monthEnd.getTime(),
    };
  });

  const current = data[data.length - 1];
  return {
    currency: mostCommon(stayRows.map((s) => s.currency), 'USD'),
    expensesEnabled: expensesOn,
    months: data,
    current: {
      month: current.month,
      label: current.label,
      partial: current.partial,
      revenue: current.revenue,
      adr: current.nightsSold > 0 ? calc.round(current.revenue / current.nightsSold) : null,
      revpar: current.availableNights > 0 ? calc.round(current.revenue / current.availableNights) : null,
      noiMargin:
        current.net !== null && current.revenue > 0 ? calc.round((current.net / current.revenue) * 100, 1) : null,
    },
  };
}