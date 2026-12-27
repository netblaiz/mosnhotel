import { describe, it, expect } from 'vitest';
import {
  cumulativeBuckets,
  earnedWindow,
  isOccupiedOn,
  nightsInRange,
  parseIsoDate,
  percentChange,
  periodMonths,
  previousPeriod,
  revenueInRange,
  stayNights,
} from '../src/modules/dashboard/dashboard.calc';

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const stay = (checkIn: string, checkOut: string, rateAmount = 100) => ({
  checkInDate: new Date(`${checkIn}T14:00:00.000Z`),
  checkOutDate: new Date(`${checkOut}T11:00:00.000Z`),
  rateAmount,
});

describe('stay nights', () => {
  it('counts nights between the check-in day and the check-out day', () => {
    expect(stayNights(stay('2026-09-10', '2026-09-13'))).toBe(3);
  });

  it('counts a same-day stay as one night', () => {
    expect(stayNights(stay('2026-09-10', '2026-09-10'))).toBe(1);
  });

  it('is unaffected by the time of day of check-in and check-out', () => {
    const late = { checkInDate: new Date('2026-09-10T23:30:00Z'), checkOutDate: new Date('2026-09-11T00:10:00Z') };
    expect(stayNights(late)).toBe(1);
  });
});

describe('nightsInRange', () => {
  const september = [d('2026-09-01'), d('2026-10-01')] as const;

  it('counts every night of a stay fully inside the range', () => {
    expect(nightsInRange(stay('2026-09-10', '2026-09-13'), ...september)).toBe(3);
  });

  it('prorates a stay that starts before the range', () => {
    // nights: Aug 30, Aug 31, Sep 1, Sep 2 -> only Sep 1 and Sep 2 are in September
    expect(nightsInRange(stay('2026-08-30', '2026-09-03'), ...september)).toBe(2);
  });

  it('prorates a stay that runs past the end of the range', () => {
    // nights: Sep 29, Sep 30, Oct 1 -> two in September
    expect(nightsInRange(stay('2026-09-29', '2026-10-02'), ...september)).toBe(2);
  });

  it('gives zero when the guest leaves on the first day of the range', () => {
    expect(nightsInRange(stay('2026-08-30', '2026-09-01'), ...september)).toBe(0);
  });

  it('gives zero for a stay entirely outside the range', () => {
    expect(nightsInRange(stay('2026-11-01', '2026-11-04'), ...september)).toBe(0);
  });

  it('multiplies by the nightly rate for revenue', () => {
    expect(revenueInRange(stay('2026-08-30', '2026-09-03', 150), ...september)).toBe(300);
  });
});

describe('isOccupiedOn', () => {
  const s = stay('2026-09-10', '2026-09-13');
  it('is occupied on the check-in night', () => expect(isOccupiedOn(s, d('2026-09-10'))).toBe(true));
  it('is occupied on the last night', () => expect(isOccupiedOn(s, d('2026-09-12'))).toBe(true));
  it('is free on the check-out day', () => expect(isOccupiedOn(s, d('2026-09-13'))).toBe(false));
  it('is free the day before arrival', () => expect(isOccupiedOn(s, d('2026-09-09'))).toBe(false));
});

describe('percentChange', () => {
  it('is null when there is nothing to compare with', () => {
    expect(percentChange(100, 0)).toBeNull();
  });
  it('computes growth', () => expect(percentChange(150, 100)).toBe(50));
  it('computes decline', () => expect(percentChange(75, 100)).toBe(-25));
});

describe('periods', () => {
  it('lists the last six months, oldest first, ending with the current one', () => {
    const months = periodMonths('6M', new Date('2026-12-19T10:00:00Z')).map((m) => m.toISOString().slice(0, 7));
    expect(months).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  });

  it('spans a year boundary correctly', () => {
    const months = periodMonths('12M', new Date('2026-03-05T00:00:00Z')).map((m) => m.toISOString().slice(0, 7));
    expect(months).toHaveLength(12);
    expect(months[0]).toBe('2025-04');
    expect(months[11]).toBe('2026-03');
  });

  it('year to date starts in January', () => {
    const months = periodMonths('YTD', new Date('2026-03-10T00:00:00Z')).map((m) => m.toISOString().slice(0, 7));
    expect(months).toEqual(['2026-01', '2026-02', '2026-03']);
  });

  it('finds the equal-length period just before a range', () => {
    const prev = previousPeriod(d('2026-09-01'), d('2026-09-30'));
    expect(prev.from.toISOString().slice(0, 10)).toBe('2026-08-02');
    expect(prev.to.toISOString().slice(0, 10)).toBe('2026-08-31');
  });
});

describe('parseIsoDate', () => {
  it('accepts a real date', () => expect(parseIsoDate('2026-09-30')?.toISOString()).toBe('2026-09-30T00:00:00.000Z'));
  it('rejects an impossible date', () => expect(parseIsoDate('2026-02-31')).toBeNull());
  it('rejects the wrong shape', () => expect(parseIsoDate('30/09/2026')).toBeNull());
});

describe('cumulativeBuckets', () => {
  const start = d('2026-09-01');
  const end = d('2026-09-11'); // 10 days

  it('accumulates amounts across the range', () => {
    const result = cumulativeBuckets(
      [
        { at: d('2026-09-01'), amount: 100 },
        { at: d('2026-09-06'), amount: 50 },
      ],
      start,
      end,
      5,
    );
    expect(result).toEqual([100, 100, 150, 150, 150]);
  });

  it('puts money paid outside the range into the nearest slice', () => {
    const result = cumulativeBuckets(
      [
        { at: d('2026-08-20'), amount: 10 },
        { at: d('2026-10-20'), amount: 5 },
      ],
      start,
      end,
      2,
    );
    expect(result).toEqual([10, 15]);
  });

  it('is all zeros with no events', () => {
    expect(cumulativeBuckets([], start, end, 3)).toEqual([0, 0, 0]);
  });
});

describe('earnedWindow', () => {
  const today = d('2026-12-19');

  it('stops at the end of today for a month still in progress', () => {
    const w = earnedWindow(d('2026-12-01'), d('2027-01-01'), today);
    expect(w.end.toISOString().slice(0, 10)).toBe('2026-12-20');
    expect(w.days).toBe(19);
  });

  it('covers the whole of a month that has finished', () => {
    const w = earnedWindow(d('2026-11-01'), d('2026-12-01'), today);
    expect(w.end.toISOString().slice(0, 10)).toBe('2026-12-01');
    expect(w.days).toBe(30);
  });

  it('is empty for a range that has not started', () => {
    expect(earnedWindow(d('2027-02-01'), d('2027-03-01'), today).days).toBe(0);
  });
});