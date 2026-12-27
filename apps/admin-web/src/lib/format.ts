export function money(amount: number, currency = 'USD', fractionDigits = 0): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amount);
}

/** $184.6K — for tight spaces such as chart labels. */
export function moneyCompact(amount: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(amount);
}

/** $50K — for chart axes, no decimals. */
export function axisMoney(amount: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 0 }).format(amount);
}

export function percent(value: number | null, digits = 1): string {
  return value === null ? '—' : `${value.toFixed(digits)}%`;
}

// ---- dates -----------------------------------------------------------------
// The console talks to the API in plain 'YYYY-MM-DD' strings. They are built
// from LOCAL calendar parts here so "today" means the user's today.

export function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function fromIsoDate(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export interface DateRange {
  from: string;
  to: string;
}

/** "Sep 1 – Sep 30, 2026" */
export function formatRangeLabel({ from, to }: DateRange): string {
  const a = fromIsoDate(from);
  const b = fromIsoDate(to);
  const short = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  if (a.getFullYear() === b.getFullYear()) return `${short(a)} – ${short(b)}, ${b.getFullYear()}`;
  return `${short(a)}, ${a.getFullYear()} – ${short(b)}, ${b.getFullYear()}`;
}

/** "September 2026" when the range is exactly one calendar month, else the range itself. */
export function periodLabel(range: DateRange): string {
  const a = fromIsoDate(range.from);
  const b = fromIsoDate(range.to);
  const lastOfMonth = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate();
  const wholeMonth = a.getDate() === 1 && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() && b.getDate() === lastOfMonth;
  return wholeMonth ? a.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : formatRangeLabel(range);
}

export const RANGE_PRESETS: { id: string; label: string; compute: (now: Date) => DateRange }[] = [
  {
    id: 'this-month',
    label: 'This month',
    compute: (n) => ({ from: toIsoDate(new Date(n.getFullYear(), n.getMonth(), 1)), to: toIsoDate(new Date(n.getFullYear(), n.getMonth() + 1, 0)) }),
  },
  {
    id: 'last-month',
    label: 'Last month',
    compute: (n) => ({ from: toIsoDate(new Date(n.getFullYear(), n.getMonth() - 1, 1)), to: toIsoDate(new Date(n.getFullYear(), n.getMonth(), 0)) }),
  },
  {
    id: 'last-30',
    label: 'Last 30 days',
    compute: (n) => ({ from: toIsoDate(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 29)), to: toIsoDate(n) }),
  },
  {
    id: 'last-90',
    label: 'Last 90 days',
    compute: (n) => ({ from: toIsoDate(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 89)), to: toIsoDate(n) }),
  },
  {
    id: 'ytd',
    label: 'Year to date',
    compute: (n) => ({ from: toIsoDate(new Date(n.getFullYear(), 0, 1)), to: toIsoDate(n) }),
  },
];

export function defaultRange(now = new Date()): DateRange {
  return RANGE_PRESETS[0].compute(now);
}

/** Nights between two instants, counted the same way the API does (UTC calendar days, min 1). */
export function nightCount(checkIn: string, checkOut: string): number {
  const day = (iso: string) => {
    const d = new Date(iso);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  };
  const nights = Math.round((day(checkOut) - day(checkIn)) / 86_400_000);
  return nights > 0 ? nights : 1;
}

export function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/** For date-only strings ('YYYY-MM-DD'): shown as that calendar day in every time zone. */
export function formatIsoDay(iso: string): string {
  return fromIsoDate(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}