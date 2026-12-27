import { useId } from 'react';
import { axisMoney, moneyCompact } from '../lib/format';

interface Point {
  x: number;
  y: number;
}

/** A smooth curve through the points (Catmull-Rom converted to cubic Béziers). */
function smoothPath(points: Point[]): string {
  if (points.length < 2) return '';
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    d += ` C ${p1.x + (p2.x - p0.x) / 6} ${p1.y + (p2.y - p0.y) / 6}, ${p2.x - (p3.x - p1.x) / 6} ${p2.y - (p3.y - p1.y) / 6}, ${p2.x} ${p2.y}`;
  }
  return d;
}

/** Round the top of the axis up to a tidy number with four even steps. */
function niceScale(max: number): { top: number; step: number } {
  if (max <= 0) return { top: 100, step: 25 };
  const rough = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalised = rough / magnitude;
  const step = (normalised <= 1 ? 1 : normalised <= 2 ? 2 : normalised <= 5 ? 5 : 10) * magnitude;
  return { top: step * 4, step };
}

export interface ChartMonth {
  label: string;
  revenue: number;
  expenses: number | null;
  partial?: boolean;
}

/**
 * One column per month. When expenses are tracked each column is stacked:
 * what the hotel kept (net income) on top of what it spent (expenses), so the
 * column's total height is revenue. A smooth line follows the revenue tops.
 */
export function RevenueChart({ months, currency }: { months: ChartMonth[]; currency: string }) {
  const gradientId = useId().replace(/:/g, '');
  if (months.length === 0) return null;

  const W = 620;
  const H = 250;
  const pad = { l: 48, r: 16, t: 34, b: 30 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;
  const { top, step } = niceScale(Math.max(...months.map((m) => m.revenue), 0));
  const y = (value: number) => pad.t + plotH - (value / top) * plotH;
  const slot = plotW / months.length;
  const barW = Math.min(40, slot * 0.58);
  const points = months.map((m, i) => ({ x: pad.l + slot * i + slot / 2, y: y(m.revenue) }));
  const last = points[points.length - 1];
  const summary = `Monthly revenue for the last ${months.length} months, most recently ${moneyCompact(months[months.length - 1].revenue, currency)}`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="h-auto w-full">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7C6AF0" />
          <stop offset="1" stopColor="#5846D4" />
        </linearGradient>
      </defs>

      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i}>
          <line x1={pad.l} x2={W - pad.r} y1={y(i * step)} y2={y(i * step)} stroke="#1A1833" strokeOpacity={i === 0 ? 0.14 : 0.07} strokeDasharray={i === 0 ? undefined : '3 5'} />
          <text x={pad.l - 10} y={y(i * step) + 4} textAnchor="end" fontSize="11" className="tabular fill-fg/50">
            {axisMoney(i * step, currency)}
          </text>
        </g>
      ))}

      {months.map((m, i) => {
        const cx = points[i].x;
        const spent = m.expenses === null ? 0 : Math.min(m.expenses, m.revenue);
        const spentH = (spent / top) * plotH;
        const totalH = (m.revenue / top) * plotH;
        const x = cx - barW / 2;
        const detail = `${m.label}${m.partial ? ' (to date)' : ''}: revenue ${moneyCompact(m.revenue, currency)}${
          m.expenses === null ? '' : `, expenses ${moneyCompact(m.expenses, currency)}`
        }`;
        return (
          <g key={m.label + i}>
            <title>{detail}</title>
            {m.expenses === null ? (
              <rect x={x} y={y(m.revenue)} width={barW} height={totalH} rx="6" fill={`url(#${gradientId})`} />
            ) : (
              <>
                <rect x={x} y={y(m.revenue)} width={barW} height={Math.max(totalH, 0)} rx="6" fill={`url(#${gradientId})`} />
                <rect x={x} y={pad.t + plotH - spentH} width={barW} height={spentH} fill="#CFC8FA" />
                {/* square off the join between the two segments' rounded corners */}
                <rect x={x} y={pad.t + plotH - spentH} width={barW} height={Math.min(8, spentH)} fill="#CFC8FA" />
              </>
            )}
            <text x={cx} y={H - 9} textAnchor="middle" fontSize="12" className="fill-fg/60">
              {m.label}
            </text>
          </g>
        );
      })}

      <path d={smoothPath(points)} fill="none" stroke="#4B3BC4" strokeWidth="2.25" strokeLinecap="round" />
      {points.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={i === points.length - 1 ? 4.5 : 3} fill="#fff" stroke="#4B3BC4" strokeWidth="2" />
      ))}
      <text x={last.x} y={last.y - 13} textAnchor="middle" fontSize="12" fontWeight="700" className="tabular fill-fg">
        {moneyCompact(months[months.length - 1].revenue, currency)}
      </text>
    </svg>
  );
}

function polar(cx: number, cy: number, r: number, degrees: number): Point {
  const rad = (degrees * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

/** A clockwise arc; 180° is the left end of the gauge and 360° the right end. */
function arc(cx: number, cy: number, r: number, from: number, to: number): string {
  const a = polar(cx, cy, r, from);
  const b = polar(cx, cy, r, to);
  return `M ${a.x} ${a.y} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${b.x} ${b.y}`;
}

export const GAUGE_COLORS = { occupied: '#6B58E8', available: '#34B27F', maintenance: '#E3A33B' };

/** A half-circle gauge: occupied, available and out-of-service rooms as proportional arcs. */
export function OccupancyGauge({
  occupied,
  available,
  maintenance,
  total,
  pct,
}: {
  occupied: number;
  available: number;
  maintenance: number;
  total: number;
  pct: number;
}) {
  const cx = 160;
  const cy = 158;
  const r = 124;
  const segments = [
    { key: 'occupied', value: occupied, color: GAUGE_COLORS.occupied },
    { key: 'available', value: available, color: GAUGE_COLORS.available },
    { key: 'maintenance', value: maintenance, color: GAUGE_COLORS.maintenance },
  ].filter((s) => s.value > 0);
  const gap = segments.length > 1 ? 1.6 : 0;
  let cursor = 180;

  return (
    <svg
      viewBox="0 0 320 180"
      role="img"
      aria-label={`${pct.toFixed(1)} percent occupied: ${occupied} occupied, ${available} available, ${maintenance} out of service, of ${total} rooms`}
      className="mx-auto h-auto w-full max-w-[360px]"
    >
      <path d={arc(cx, cy, r, 180, 360)} fill="none" stroke="#1A1833" strokeOpacity="0.07" strokeWidth="26" strokeLinecap="butt" />
      {total > 0 &&
        segments.map((s) => {
          const sweep = (s.value / total) * 180;
          const from = cursor + gap / 2;
          const to = Math.max(from + 0.01, cursor + sweep - gap / 2);
          cursor += sweep;
          return <path key={s.key} d={arc(cx, cy, r, from, to)} fill="none" stroke={s.color} strokeWidth="26" strokeLinecap="butt" />;
        })}
      <text x={cx} y={cy - 30} textAnchor="middle" fontSize="44" fontWeight="600" className="tabular font-display fill-fg">
        {total > 0 ? `${pct.toFixed(1)}%` : '—'}
      </text>
      <text x={cx} y={cy - 8} textAnchor="middle" fontSize="14" className="fill-fg/60">
        {total > 0 ? 'occupied' : 'no rooms yet'}
      </text>
    </svg>
  );
}

/** Cumulative amount collected across the period, with the collection rate called out at its latest point. */
export function CollectionChart({ series, rate }: { series: number[]; rate: number | null }) {
  const gradientId = useId().replace(/:/g, '');
  const W = 360;
  const H = 132;
  const pad = 8;
  const base = H - 18;
  const plotTop = 34;
  const max = Math.max(...series, 0);
  const flat = max <= 0 || series.length < 2;

  const points = series.map((v, i) => ({
    x: pad + (i / Math.max(series.length - 1, 1)) * (W - pad * 2),
    y: flat ? base : base - (v / max) * (base - plotTop),
  }));
  const last = points[points.length - 1] ?? { x: W / 2, y: base };
  const line = smoothPath(points);
  const area = line ? `${line} L ${last.x} ${base} L ${points[0].x} ${base} Z` : '';
  const bubbleX = Math.min(Math.max(last.x, 36), W - 36);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={rate === null ? 'No payments due in this period' : `${rate.toFixed(1)} percent of payments due have been collected`} className="h-auto w-full">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6B58E8" stopOpacity="0.28" />
          <stop offset="1" stopColor="#6B58E8" stopOpacity="0" />
        </linearGradient>
      </defs>
      {points.map((p, i) => (
        <line key={i} x1={p.x} x2={p.x} y1={base + 3} y2={base + 9} stroke="#1A1833" strokeOpacity="0.12" strokeLinecap="round" />
      ))}
      <line x1={pad} x2={W - pad} y1={base} y2={base} stroke="#1A1833" strokeOpacity="0.1" />
      {area && !flat && <path d={area} fill={`url(#${gradientId})`} />}
      {line && <path d={line} fill="none" stroke="#6B58E8" strokeWidth="2.25" strokeLinecap="round" />}
      {!flat && (
        <>
          <line x1={bubbleX} x2={bubbleX} y1={last.y + 6} y2={base} stroke="#6B58E8" strokeOpacity="0.4" strokeDasharray="3 4" />
          <rect x={bubbleX - 30} y={Math.max(4, last.y - 30)} width="60" height="24" rx="12" fill="#6B58E8" />
          <text x={bubbleX} y={Math.max(4, last.y - 30) + 16} textAnchor="middle" fontSize="12" fontWeight="700" className="tabular fill-white">
            {rate === null ? '—' : `${rate.toFixed(1)}%`}
          </text>
          <circle cx={last.x} cy={last.y} r="4" fill="#fff" stroke="#6B58E8" strokeWidth="2" />
        </>
      )}
      {flat && (
        <text x={W / 2} y={base - 30} textAnchor="middle" fontSize="12" className="fill-fg/50">
          {rate === null ? 'No payments due in this period' : 'Nothing collected yet'}
        </text>
      )}
    </svg>
  );
}