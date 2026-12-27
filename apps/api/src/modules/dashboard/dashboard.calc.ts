/**
 * Pure date and revenue maths for the dashboard — no database, no clock — so
 * the rules that decide every number on screen can be unit-tested.
 *
 * Conventions:
 *  - Everything is UTC. Property time zones are not applied (a known
 *    simplification; a stay checking in at 23:30 local may land on the next
 *    UTC day).
 *  - Ranges are half-open [start, end). Callers that accept inclusive end
 *    dates from users add one day first.
 *  - A reservation occupies a room for NIGHTS: the calendar days from the
 *    check-in day up to, but not including, the check-out day. A same-day
 *    stay counts as one night. `rateAmount` is the NIGHTLY rate.
 */

const DAY_MS = 86_400_000;

export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

export function startOfUtcMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

export function addUtcMonths(monthStart: Date, months: number): Date {
  return new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + months, 1));
}

export function diffDays(later: Date, earlier: Date): number {
  return Math.round((later.getTime() - earlier.getTime()) / DAY_MS);
}

/** Parses 'YYYY-MM-DD' as a UTC date; null if malformed or not a real date (e.g. 2026-02-31). */
export function parseIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, y, m, d] = match.map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const valid = date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  return valid ? date : null;
}

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export interface StayDates {
  checkInDate: Date;
  checkOutDate: Date;
}

export interface PricedStay extends StayDates {
  rateAmount: number;
}

/** The nights a stay occupies a room, as the half-open day range [start, end). */
export function stayNightSpan(stay: StayDates): { start: Date; end: Date } {
  const start = startOfUtcDay(stay.checkInDate);
  let end = startOfUtcDay(stay.checkOutDate);
  if (end.getTime() <= start.getTime()) end = addUtcDays(start, 1);
  return { start, end };
}

export function stayNights(stay: StayDates): number {
  const { start, end } = stayNightSpan(stay);
  return diffDays(end, start);
}

/** How many of a stay's nights fall inside [rangeStart, rangeEnd). */
export function nightsInRange(stay: StayDates, rangeStart: Date, rangeEnd: Date): number {
  const { start, end } = stayNightSpan(stay);
  const from = Math.max(start.getTime(), rangeStart.getTime());
  const to = Math.min(end.getTime(), rangeEnd.getTime());
  return Math.max(0, Math.round((to - from) / DAY_MS));
}

export function revenueInRange(stay: PricedStay, rangeStart: Date, rangeEnd: Date): number {
  return stay.rateAmount * nightsInRange(stay, rangeStart, rangeEnd);
}

/** True if the room is held on the night beginning on `day`. */
export function isOccupiedOn(stay: StayDates, day: Date): boolean {
  const { start, end } = stayNightSpan(stay);
  return start.getTime() <= day.getTime() && day.getTime() < end.getTime();
}

/**
 * The part of [start, endExclusive) that has actually happened: nights up to
 * and including today. Revenue is measured over this window so a month still
 * in progress is "month to date" rather than counting nights not yet stayed
 * (which would flatter profit, since costs only exist up to today).
 */
export function earnedWindow(start: Date, endExclusive: Date, today: Date): { end: Date; days: number } {
  const end = new Date(Math.min(endExclusive.getTime(), addUtcDays(today, 1).getTime()));
  return { end, days: Math.max(0, diffDays(end, start)) };
}

/** Percentage change, or null when there is no earlier figure to compare with. */
export function percentChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

export function clampDate(value: Date, min: Date, max: Date): Date {
  return new Date(Math.min(Math.max(value.getTime(), min.getTime()), max.getTime()));
}

export function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** The `count` months ending with the month containing `now`, oldest first. */
export function lastMonthStarts(now: Date, count: number): Date[] {
  const current = startOfUtcMonth(now);
  return Array.from({ length: count }, (_, i) => addUtcMonths(current, i - (count - 1)));
}

export type PerformanceRange = '6M' | '12M' | 'YTD';

export function periodMonths(range: PerformanceRange, now: Date): Date[] {
  if (range === '6M') return lastMonthStarts(now, 6);
  if (range === '12M') return lastMonthStarts(now, 12);
  return lastMonthStarts(now, now.getUTCMonth() + 1);
}

/** The period of equal length immediately before [from, to] (both inclusive). */
export function previousPeriod(from: Date, toInclusive: Date): { from: Date; to: Date } {
  const days = diffDays(toInclusive, from) + 1;
  return { from: addUtcDays(from, -days), to: addUtcDays(from, -1) };
}

/**
 * Running total of `events` across `buckets` equal slices of [rangeStart,
 * rangeEnd). Events outside the range are clamped into its first or last
 * slice, so money paid early or late still shows up on the chart.
 */
export function cumulativeBuckets(
  events: { at: Date; amount: number }[],
  rangeStart: Date,
  rangeEnd: Date,
  buckets: number,
): number[] {
  const width = (rangeEnd.getTime() - rangeStart.getTime()) / buckets;
  const perBucket = new Array<number>(buckets).fill(0);
  for (const event of events) {
    const t = Math.min(Math.max(event.at.getTime(), rangeStart.getTime()), rangeEnd.getTime() - 1);
    const index = Math.min(buckets - 1, Math.floor((t - rangeStart.getTime()) / width));
    perBucket[index] += event.amount;
  }
  let running = 0;
  return perBucket.map((amount) => (running += amount));
}