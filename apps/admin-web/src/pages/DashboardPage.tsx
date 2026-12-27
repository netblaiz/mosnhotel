import { ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as api from '../lib/api';
import { useAuth } from '../lib/auth';
import { useFilters } from '../lib/filters';
import { formatIsoDay, money, moneyCompact, percent, periodLabel, titleCase } from '../lib/format';
import { CollectionChart, GAUGE_COLORS, OccupancyGauge, RevenueChart } from '../components/charts';
import { Icon, IconName } from '../components/icons';
import { Badge, Card, EmptyState, ErrorBanner, Segmented, Skeleton } from '../components/ui';

const eyebrow = 'text-[11px] font-semibold uppercase tracking-[0.1em] text-fg/55';

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof api.ApiClientError ? err.message : fallback;
}

export function DashboardPage() {
  const { can, hasModule } = useAuth();
  // The full dashboard is the Analytics module; everyone else gets the plain front-line view.
  return can('dashboard:read') && hasModule('ANALYTICS') ? <AnalyticsDashboard /> : <FrontlineDashboard />;
}

// ----------------------------------------------------------------------------
// Full dashboard
// ----------------------------------------------------------------------------

function AnalyticsDashboard() {
  const { propertyId, range } = useFilters();
  const [summary, setSummary] = useState<api.DashboardSummary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [perfRange, setPerfRange] = useState<api.PerformanceRange>('6M');
  const [performance, setPerformance] = useState<api.DashboardPerformance | null>(null);
  const [performanceError, setPerformanceError] = useState(false);

  // Old figures stay on screen while new ones load, so the page doesn't jump around.
  useEffect(() => {
    let cancelled = false;
    setSummaryError(null);
    api.dashboard
      .summary({ propertyId: propertyId ?? undefined, from: range.from, to: range.to })
      .then((data) => !cancelled && setSummary(data))
      .catch((err: unknown) => !cancelled && setSummaryError(errorMessage(err, 'Could not load the dashboard.')));
    return () => {
      cancelled = true;
    };
  }, [propertyId, range.from, range.to]);

  useEffect(() => {
    let cancelled = false;
    setPerformanceError(false);
    api.dashboard
      .performance({ propertyId: propertyId ?? undefined, range: perfRange })
      .then((data) => !cancelled && setPerformance(data))
      .catch(() => !cancelled && setPerformanceError(true));
    return () => {
      cancelled = true;
    };
  }, [propertyId, perfRange]);

  return (
    <div className="space-y-5">
      {summaryError && <ErrorBanner message={summaryError} />}

      <KpiRow summary={summary} range={range} />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <PerformanceCard
          className="xl:col-span-7"
          performance={performance}
          failed={performanceError}
          range={perfRange}
          onRangeChange={setPerfRange}
        />
        <OccupancyCard className="xl:col-span-5" summary={summary} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <CollectionCard className="xl:col-span-5" summary={summary} range={range} />
        <MaintenanceCard className="xl:col-span-7" summary={summary} />
      </div>
    </div>
  );
}

function KpiRow({ summary, range }: { summary: api.DashboardSummary | null; range: { from: string; to: string } }) {
  const k = summary?.kpis;
  const currency = summary?.currency ?? 'USD';
  const pct = k?.revenue.changePct ?? null;

  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
      <KpiCard
        label="Total properties"
        icon="building"
        value={k ? String(k.properties.total) : null}
        sub={k ? `Across ${k.properties.locations} location${k.properties.locations === 1 ? '' : 's'}` : ''}
        badge={k && k.properties.addedInRange > 0 ? <Badge tone="accent">▲ {k.properties.addedInRange} new</Badge> : undefined}
      />
      <KpiCard
        label="Total rooms"
        icon="door"
        tone="success"
        value={k ? String(k.rooms.total) : null}
        sub={k ? `${k.rooms.occupied} occupied` : ''}
        badge={summary ? <Badge tone="success">▲ {percent(summary.occupancy.pct)} occupancy</Badge> : undefined}
      />
      <KpiCard
        label="Room revenue"
        icon="card"
        value={k ? money(k.revenue.amount, currency) : null}
        sub={k ? periodLabel(range) : ''}
        badge={
          k ? (
            pct === null ? (
              <Badge tone="neutral">No earlier figure</Badge>
            ) : (
              <Badge tone={pct >= 0 ? 'success' : 'danger'}>
                {pct >= 0 ? '▲' : '▼'} {Math.abs(pct).toFixed(1)}% vs. previous
              </Badge>
            )
          ) : undefined
        }
      />
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  badge,
  icon,
  tone = 'accent',
}: {
  label: string;
  value: string | null;
  sub: string;
  badge?: ReactNode;
  icon: IconName;
  tone?: 'accent' | 'success';
}) {
  const edge = tone === 'success' ? 'border-b-success/50' : 'border-b-accent/50';
  const tile = tone === 'success' ? 'bg-success-soft text-success' : 'bg-accent-soft text-accent';
  return (
    <Card className={`border-b-[3px] ${edge}`}>
      <div className="flex items-start justify-between">
        <p className={eyebrow}>{label}</p>
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${tile}`}>
          <Icon name={icon} />
        </span>
      </div>
      {value === null ? (
        <Skeleton className="mt-3 h-10 w-32" />
      ) : (
        <p className="tabular mt-3 font-display text-[40px] font-semibold leading-none tracking-tight text-fg">{value}</p>
      )}
      <div className="mt-4 flex min-h-[24px] flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <span className="font-body text-[13px] text-fg/60">{sub}</span>
        {badge}
      </div>
    </Card>
  );
}

function CardTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <h2 className="text-[17px] font-semibold tracking-tight text-fg">{children}</h2>
      {right}
    </div>
  );
}

function PerformanceCard({
  performance,
  failed,
  range,
  onRangeChange,
  className,
}: {
  performance: api.DashboardPerformance | null;
  failed: boolean;
  range: api.PerformanceRange;
  onRangeChange: (r: api.PerformanceRange) => void;
  className: string;
}) {
  const cur = performance?.current;
  const currency = performance?.currency ?? 'USD';

  return (
    <Card className={className}>
      <CardTitle
        right={
          <Segmented
            label="Time range"
            value={range}
            onChange={onRangeChange}
            options={[
              { value: '6M', label: '6M' },
              { value: '12M', label: '12M' },
              { value: 'YTD', label: 'YTD' },
            ]}
          />
        }
      >
        Revenue Performance
      </CardTitle>

      <div className="mt-4 flex flex-wrap gap-x-9 gap-y-3">
        <Stat label={cur ? `Revenue · ${cur.label}${cur.partial ? ' to date' : ''}` : 'Revenue'} value={cur ? moneyCompact(cur.revenue, currency) : null} />
        <Stat label="Avg. daily rate" value={cur ? (cur.adr === null ? '—' : money(cur.adr, currency)) : null} />
        <Stat label="RevPAR" value={cur ? (cur.revpar === null ? '—' : money(cur.revpar, currency)) : null} />
        {performance?.expensesEnabled && <Stat label="Net margin" value={cur ? percent(cur.noiMargin) : null} />}
      </div>

      <div className="mt-3">
        {failed ? (
          <EmptyState message="Could not load the performance chart." />
        ) : performance === null ? (
          <Skeleton className="h-[230px] w-full" />
        ) : (
          <RevenueChart
            currency={currency}
            months={performance.months.map((m) => ({ label: m.label, revenue: m.revenue, expenses: m.expenses, partial: m.partial }))}
          />
        )}
      </div>

      {performance && (
        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 font-body text-xs text-fg/60">
          {performance.expensesEnabled ? (
            <>
              <Legend color="#6B58E8" label="Net income" />
              <Legend color="#CFC8FA" label="Operating expenses" />
            </>
          ) : (
            <Legend color="#6B58E8" label="Room revenue" />
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded bg-[#4B3BC4]" /> Revenue trend
          </span>
          {!performance.expensesEnabled && <span className="text-fg/50">Switch on Expenses in Settings to see net income.</span>}
        </div>
      )}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <p className="font-body text-xs text-fg/55">{label}</p>
      {value === null ? (
        <Skeleton className="mt-1 h-7 w-20" />
      ) : (
        <p className="tabular mt-0.5 font-display text-[26px] font-semibold leading-tight tracking-tight text-fg">{value}</p>
      )}
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: color }} />
      {label}
    </span>
  );
}

function OccupancyCard({ summary, className }: { summary: api.DashboardSummary | null; className: string }) {
  const o = summary?.occupancy;
  return (
    <Card className={className}>
      <CardTitle right={o ? <span className="tabular font-body text-xs text-fg/55">{o.total} rooms</span> : undefined}>Occupancy Overview</CardTitle>

      {!o ? (
        <Skeleton className="mt-4 h-[230px] w-full" />
      ) : o.total === 0 ? (
        <div className="py-10 text-center">
          <p className="font-body text-sm text-fg/60">No rooms have been added yet.</p>
          <Link to="/rooms" className="mt-2 inline-block font-body text-sm font-semibold text-accent hover:text-accent-dark">
            Add rooms →
          </Link>
        </div>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 font-body text-sm text-fg/70">
            <LegendCount color={GAUGE_COLORS.occupied} label="Occupied" value={o.occupied} />
            <LegendCount color={GAUGE_COLORS.available} label="Available" value={o.available} />
            <LegendCount color={GAUGE_COLORS.maintenance} label="Maintenance" value={o.maintenance} />
          </div>
          <div className="mt-3">
            <OccupancyGauge occupied={o.occupied} available={o.available} maintenance={o.maintenance} total={o.total} pct={o.pct} />
          </div>
          <p className="mt-1 text-center font-body text-xs text-fg/50">As of {summary ? formatIsoDay(summary.range.asOf) : ''}</p>
        </>
      )}
    </Card>
  );
}

function LegendCount({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: color }} />
      {label}
      <strong className="tabular font-semibold text-fg">{value}</strong>
    </span>
  );
}

function ModuleOffCard({ title, moduleName, className }: { title: string; moduleName: string; className: string }) {
  const { can } = useAuth();
  return (
    <Card className={className}>
      <CardTitle>{title}</CardTitle>
      <div className="flex h-[200px] flex-col items-center justify-center text-center">
        <p className="font-body text-sm text-fg/60">The {moduleName} module isn&apos;t switched on for this hotel.</p>
        {can('tenant:manage_modules') && (
          <Link to="/modules" className="mt-2 font-body text-sm font-semibold text-accent hover:text-accent-dark">
            Turn it on in Settings →
          </Link>
        )}
      </div>
    </Card>
  );
}

function CollectionCard({ summary, range, className }: { summary: api.DashboardSummary | null; range: { from: string; to: string }; className: string }) {
  if (summary && summary.collection === null) return <ModuleOffCard title="Payment Collection" moduleName="Payments" className={className} />;

  const c = summary?.collection ?? null;
  const currency = summary?.currency ?? 'USD';
  return (
    <Card className={`flex flex-col ${className}`}>
      <CardTitle right={<span className="font-body text-xs text-fg/55">{periodLabel(range)}</span>}>Payment Collection</CardTitle>

      <div className="mt-4">{c ? <CollectionChart series={c.series} rate={c.rate} /> : <Skeleton className="h-[130px] w-full" />}</div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-body text-xs text-fg/65">
          <AmountLegend color="#6B58E8" label="Collected" value={c ? money(c.collected, currency) : '—'} />
          <AmountLegend color="#E3A33B" label="Pending" value={c ? money(c.pending, currency) : '—'} />
          <AmountLegend color="#C93B3B" label="Overdue" value={c ? money(c.overdue, currency) : '—'} />
        </div>
        <Link to="/payments" className="font-body text-sm font-semibold text-accent hover:text-accent-dark">
          View Payments
        </Link>
      </div>
    </Card>
  );
}

function AmountLegend({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-2 w-2 rounded-[2px]" style={{ background: color }} />
      {label}
      <strong className="tabular font-semibold text-fg">{value}</strong>
    </span>
  );
}

const PRIORITY_TONE: Record<api.MaintenancePriority, 'danger' | 'warning' | 'accent' | 'neutral'> = {
  URGENT: 'danger',
  HIGH: 'warning',
  MEDIUM: 'accent',
  LOW: 'neutral',
};

function MaintenanceCard({ summary, className }: { summary: api.DashboardSummary | null; className: string }) {
  if (summary && summary.maintenance === null) return <ModuleOffCard title="Maintenance Overview" moduleName="Maintenance" className={className} />;

  const m = summary?.maintenance ?? null;
  const tiles = [
    { label: 'Open requests', value: m?.open },
    { label: 'In progress', value: m?.inProgress },
    { label: 'Completed', value: m?.completed },
    { label: 'Urgent', value: m?.urgent, danger: true },
  ];

  return (
    <Card className={className}>
      <CardTitle
        right={
          <Link to="/maintenance" className="font-body text-sm font-semibold text-accent hover:text-accent-dark">
            All requests →
          </Link>
        }
      >
        Maintenance Overview
      </CardTitle>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl bg-canvas px-4 py-3">
            <p className="font-body text-xs text-fg/55">{t.label}</p>
            {t.value === undefined ? (
              <Skeleton className="mt-1 h-7 w-10" />
            ) : (
              <p className={`tabular font-display text-[26px] font-semibold leading-tight ${t.danger && t.value > 0 ? 'text-danger' : 'text-fg'}`}>{t.value}</p>
            )}
          </div>
        ))}
      </div>

      <div className="mt-3 divide-y divide-fg/[0.06]">
        {!m ? (
          <Skeleton className="mt-2 h-24 w-full" />
        ) : m.recent.length === 0 ? (
          <EmptyState message="No open maintenance requests. Nice." />
        ) : (
          m.recent.map((r) => (
            <div key={r.id} className="flex items-center gap-3 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Icon name="wrench" className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-body text-sm font-semibold text-fg">{r.title}</p>
                <p className="truncate font-body text-xs text-fg/55">
                  <span className="font-mono">{r.reference}</span> · {r.propertyName}
                  {r.roomNumber ? ` · Room ${r.roomNumber}` : ''}
                </p>
              </div>
              <Badge tone={PRIORITY_TONE[r.priority]}>{titleCase(r.priority)}</Badge>
              <span className="hidden w-[84px] text-right font-body text-xs font-medium text-fg/65 sm:block">{titleCase(r.status)}</span>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}

// ----------------------------------------------------------------------------
// Front-line view: for hotels without Analytics, or roles without dashboard access
// ----------------------------------------------------------------------------

function FrontlineDashboard() {
  const { can } = useAuth();
  const { propertyId } = useFilters();
  const canSeeReservations = can('reservation:read');
  const canSeeLogs = can('access_log:read');
  const [counts, setCounts] = useState<{ confirmed: number; checkedIn: number; checkedOut: number } | null>(null);
  const [logs, setLogs] = useState<api.AccessLogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const scope = propertyId ? { propertyId } : {};
    (async () => {
      if (canSeeReservations) {
        try {
          const [confirmed, checkedIn, checkedOut] = await Promise.all([
            api.reservations.list({ ...scope, status: 'CONFIRMED', pageSize: 1 }),
            api.reservations.list({ ...scope, status: 'CHECKED_IN', pageSize: 1 }),
            api.reservations.list({ ...scope, status: 'CHECKED_OUT', pageSize: 1 }),
          ]);
          if (!cancelled) setCounts({ confirmed: confirmed.total, checkedIn: checkedIn.total, checkedOut: checkedOut.total });
        } catch {
          if (!cancelled) setError('Could not load reservation counts.');
        }
      }
      if (canSeeLogs) {
        try {
          const result = await api.accessLogs.list({ ...scope, pageSize: 6 });
          if (!cancelled) setLogs(result.items);
        } catch {
          if (!cancelled) setLogs([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canSeeReservations, canSeeLogs, propertyId]);

  return (
    <div className="space-y-5">
      {error && <ErrorBanner message={error} />}

      {canSeeReservations && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <Tally label="Upcoming arrivals" value={counts?.confirmed} />
          <Tally label="In house" value={counts?.checkedIn} />
          <Tally label="Checked out" value={counts?.checkedOut} />
        </div>
      )}

      {canSeeLogs && (
        <Card className="p-0">
          <h2 className="px-5 pt-5 text-[17px] font-semibold tracking-tight text-fg">Recent checkpoint activity</h2>
          {logs.length === 0 ? (
            <EmptyState message="No scans yet." />
          ) : (
            <ul className="mt-2 divide-y divide-fg/[0.06]">
              {logs.map((log) => (
                <li key={log.id} className="flex items-center justify-between px-5 py-3">
                  <div>
                    <p className="font-body text-sm font-semibold text-fg">{log.guest ? `${log.guest.firstName} ${log.guest.lastName}` : 'Unknown guest'}</p>
                    <p className="font-mono text-xs text-fg/55">
                      {titleCase(log.checkpointType)} · {new Date(log.scannedAt).toLocaleString()}
                    </p>
                  </div>
                  <Badge tone={log.result === 'GRANTED' ? 'success' : 'danger'}>{titleCase(log.result)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {!canSeeReservations && !canSeeLogs && <p className="font-body text-sm text-fg/60">Welcome. Use the menu to get started.</p>}

      {can('tenant:manage_modules') && (
        <Card className="flex items-center justify-between gap-4 border-accent/20 bg-accent-soft/60">
          <div>
            <p className="font-body text-sm font-semibold text-fg">Want revenue, occupancy and collection insights?</p>
            <p className="font-body text-sm text-fg/65">Switch on the Analytics module to unlock the full dashboard.</p>
          </div>
          <Link to="/modules" className="shrink-0 font-body text-sm font-semibold text-accent hover:text-accent-dark">
            Open Settings →
          </Link>
        </Card>
      )}
    </div>
  );
}

function Tally({ label, value }: { label: string; value: number | undefined }) {
  return (
    <Link to="/reservations">
      <Card className="transition hover:border-accent/40">
        <p className={eyebrow}>{label}</p>
        {value === undefined ? <Skeleton className="mt-3 h-10 w-16" /> : <p className="tabular mt-3 font-display text-[40px] font-semibold leading-none text-fg">{value}</p>}
      </Card>
    </Link>
  );
}