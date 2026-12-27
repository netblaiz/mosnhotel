import { FormEvent, ReactNode, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useFilters } from '../lib/filters';
import { Attention, useAttention } from '../lib/attention';
import { formatRangeLabel, RANGE_PRESETS } from '../lib/format';
import { AddPropertyModal } from './AddPropertyModal';
import { Icon, IconName } from './icons';
import { Popover } from './Popover';
import { Button } from './ui';

// Change this to your own product or hotel-group name.
const BRAND = 'Staff Console';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  end?: boolean;
  /** Shown if the user holds at least one of these permissions. */
  anyOf?: string[];
  /** Shown only if the hotel has this optional module switched on. */
  module?: string;
  badge?: 'maintenance';
}

const NAV: { heading?: string; items: NavItem[] }[] = [
  {
    items: [
      { to: '/', label: 'Dashboard', icon: 'dashboard', end: true },
      { to: '/properties', label: 'Properties', icon: 'building', anyOf: ['property:read'] },
      { to: '/rooms', label: 'Rooms', icon: 'door', anyOf: ['property:read'] },
      { to: '/guests', label: 'Guests', icon: 'users', anyOf: ['guest:read'] },
      { to: '/reservations', label: 'Reservations', icon: 'calendar', anyOf: ['reservation:read'] },
    ],
  },
  {
    heading: 'Operations',
    items: [
      { to: '/check-in-out', label: 'Check-In / Out', icon: 'scan', anyOf: ['reservation:checkin', 'reservation:checkout', 'checkpoint:confirm_exit'] },
      { to: '/maintenance', label: 'Maintenance', icon: 'wrench', anyOf: ['maintenance:read'], module: 'MAINTENANCE', badge: 'maintenance' },
      { to: '/access-logs', label: 'Access Logs', icon: 'shield', anyOf: ['access_log:read'] },
    ],
  },
  {
    heading: 'Financial',
    items: [
      { to: '/payments', label: 'Payments', icon: 'card', anyOf: ['payment:read'], module: 'PAYMENTS' },
      { to: '/expenses', label: 'Expenses', icon: 'receipt', anyOf: ['expense:read'], module: 'EXPENSES' },
    ],
  },
];

interface RouteMeta {
  title: string;
  subtitle: string;
  dateRange?: boolean;
}

function routeMeta(pathname: string): RouteMeta {
  if (pathname === '/') return { title: 'Overview', subtitle: 'Portfolio, occupancy and revenue', dateRange: true };
  if (pathname === '/reservations/new') return { title: 'New reservation', subtitle: 'Book a stay and send guests links' };
  if (pathname.startsWith('/reservations/')) return { title: 'Reservation', subtitle: 'Guests, status and codes' };
  if (pathname.startsWith('/reservations')) return { title: 'Reservations', subtitle: 'Every booking, every property' };
  if (pathname.startsWith('/guests/')) return { title: 'Guest profile', subtitle: 'Stays, notes, tags, preferences' };
  if (pathname.startsWith('/guests')) return { title: 'Guests', subtitle: 'Everyone who has stayed or booked' };
  if (pathname.startsWith('/properties')) return { title: 'Properties', subtitle: 'The hotels in your portfolio' };
  if (pathname.startsWith('/rooms')) return { title: 'Rooms', subtitle: 'Room types, rooms and status' };
  if (pathname.startsWith('/check-in-out')) return { title: 'Check-in / Out', subtitle: 'Scan codes at the desk and exit' };
  if (pathname.startsWith('/maintenance')) return { title: 'Maintenance', subtitle: 'Issues and repairs, report to done' };
  if (pathname.startsWith('/access-logs')) return { title: 'Access logs', subtitle: 'Every scan at every checkpoint' };
  if (pathname.startsWith('/payments')) return { title: 'Payments', subtitle: 'Collected, due and overdue', dateRange: true };
  if (pathname.startsWith('/expenses')) return { title: 'Expenses', subtitle: 'Operating costs behind net income', dateRange: true };
  if (pathname.startsWith('/modules')) return { title: 'Settings', subtitle: 'Switch optional modules on or off' };
  return { title: BRAND, subtitle: '' };
}

export function Layout() {
  const { pathname } = useLocation();
  const attention = useAttention();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [addingProperty, setAddingProperty] = useState(false);
  const meta = routeMeta(pathname);
  const { can } = useAuth();

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 border-r border-fg/[0.06] bg-card md:block">
        <Sidebar attention={attention} />
      </aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-fg/40" onClick={() => setDrawerOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[260px] bg-card shadow-popover">
            <Sidebar attention={attention} onNavigate={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 pb-1 pt-6 md:px-8 lg:flex-nowrap">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              className="rounded-xl p-2 text-fg/70 hover:bg-fg/5 md:hidden"
            >
              <Icon name="menu" className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-[26px] font-semibold leading-tight tracking-tight text-fg">{meta.title}</h1>
              {meta.subtitle && <p className="truncate font-body text-sm text-fg/60">{meta.subtitle}</p>}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5 lg:flex-nowrap">
            <PropertyPill />
            {meta.dateRange && <DateRangePill />}
            <Bell attention={attention} />
            {can('property:manage') && (
              <Button onClick={() => setAddingProperty(true)}>
                <Icon name="plus" className="h-4 w-4" /> Add Property
              </Button>
            )}
            <UserMenu />
          </div>
        </header>

        <main className="flex-1 px-5 pb-12 pt-5 md:px-8">
          <Outlet />
        </main>
      </div>

      {addingProperty && <AddPropertyModal onClose={() => setAddingProperty(false)} />}
    </div>
  );
}

function Sidebar({ attention, onNavigate }: { attention: Attention; onNavigate?: () => void }) {
  const { can, hasModule } = useAuth();
  const visible = (item: NavItem) =>
    (!item.anyOf || item.anyOf.some((p) => can(p))) && (!item.module || hasModule(item.module));

  return (
    <div className="flex h-full flex-col px-4 py-6">
      <Link to="/" onClick={onNavigate} className="mb-7 flex items-center gap-2.5 px-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
          <Icon name="logo" className="h-5 w-5" />
        </span>
        <span className="font-display text-lg font-semibold tracking-tight text-fg">{BRAND}</span>
      </Link>

      <nav className="flex-1 space-y-6 overflow-y-auto">
        {NAV.map((group, i) => {
          const items = group.items.filter(visible);
          if (items.length === 0) return null;
          return (
            <div key={group.heading ?? i}>
              {group.heading && (
                <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-fg/45">{group.heading}</p>
              )}
              <div className="space-y-1">
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-xl px-3 py-2.5 font-body text-sm font-medium transition ${
                        isActive ? 'bg-accent text-white shadow-[0_8px_18px_-8px_rgba(107,88,232,0.8)]' : 'text-fg/70 hover:bg-fg/5 hover:text-fg'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon name={item.icon} />
                        <span>{item.label}</span>
                        {item.badge === 'maintenance' && attention.activeMaintenance > 0 ? (
                          <span
                            className={`tabular ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              isActive ? 'bg-white/25 text-white' : 'bg-fg/[0.08] text-fg/70'
                            }`}
                          >
                            {attention.activeMaintenance}
                          </span>
                        ) : (
                          isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-white" />
                        )}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          );
        })}
      </nav>

      {can('tenant:manage_modules') && (
        <div className="border-t border-fg/[0.06] pt-3">
          <NavLink
            to="/modules"
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-3 py-2.5 font-body text-sm font-medium transition ${
                isActive ? 'bg-accent text-white' : 'text-fg/70 hover:bg-fg/5 hover:text-fg'
              }`
            }
          >
            <Icon name="sliders" />
            Settings
          </NavLink>
        </div>
      )}
    </div>
  );
}

const pill = 'inline-flex items-center gap-2 rounded-xl bg-fg/[0.06] px-3 py-2 font-body text-sm font-semibold text-fg';

function PropertyPill() {
  const { properties, propertyId, setPropertyId } = useFilters();
  if (properties.length === 0) return null;
  return (
    <label className={`relative ${pill}`}>
      <Icon name="building" className="h-4 w-4 text-fg/55" />
      <select
        aria-label="Filter by property"
        value={propertyId ?? ''}
        onChange={(e) => setPropertyId(e.target.value || null)}
        className="max-w-[210px] cursor-pointer appearance-none truncate bg-transparent pr-5 outline-none"
      >
        <option value="">All properties</option>
        {properties.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <Icon name="chevron" className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-fg/50" />
    </label>
  );
}

function DateRangePill() {
  const { range, setRange } = useFilters();
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);

  return (
    <Popover
      trigger={({ toggle }) => (
        <button type="button" onClick={toggle} className={pill} aria-label="Choose date range">
          <Icon name="calendar" className="h-4 w-4 text-fg/55" />
          <span className="tabular">{formatRangeLabel(range)}</span>
        </button>
      )}
    >
      {(close) => (
        <div className="w-[260px]">
          <div className="mb-2 border-b border-fg/[0.06] pb-2">
            {RANGE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  const next = preset.compute(new Date());
                  setRange(next);
                  setFrom(next.from);
                  setTo(next.to);
                  close();
                }}
                className="block w-full rounded-lg px-3 py-2 text-left font-body text-sm text-fg/80 hover:bg-fg/5"
              >
                {preset.label}
              </button>
            ))}
          </div>
          <form
            className="space-y-2 px-1 pb-1"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (from && to && from <= to) {
                setRange({ from, to });
                close();
              }
            }}
          >
            <p className="px-2 text-xs font-semibold text-fg/55">Custom range</p>
            <div className="flex gap-2">
              <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="w-full rounded-lg border border-fg/15 px-2 py-1.5 text-xs" aria-label="From" />
              <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="w-full rounded-lg border border-fg/15 px-2 py-1.5 text-xs" aria-label="To" />
            </div>
            <Button type="submit" className="w-full py-1.5">
              Apply
            </Button>
          </form>
        </div>
      )}
    </Popover>
  );
}

function Bell({ attention }: { attention: Attention }) {
  const count = attention.urgentMaintenance + attention.overduePayments;
  const rows: { to: string; text: ReactNode }[] = [];
  if (attention.urgentMaintenance > 0)
    rows.push({ to: '/maintenance', text: `${attention.urgentMaintenance} urgent maintenance request${attention.urgentMaintenance === 1 ? '' : 's'}` });
  if (attention.overduePayments > 0)
    rows.push({ to: '/payments', text: `${attention.overduePayments} overdue payment${attention.overduePayments === 1 ? '' : 's'}` });

  return (
    <Popover
      trigger={({ toggle }) => (
        <button
          type="button"
          onClick={toggle}
          aria-label={count > 0 ? `Notifications, ${count} need attention` : 'Notifications'}
          className="relative flex h-10 w-10 items-center justify-center rounded-full bg-fg/[0.06] text-fg/75 hover:bg-fg/10"
        >
          <Icon name="bell" />
          {count > 0 && (
            <span className="tabular absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
              {count}
            </span>
          )}
        </button>
      )}
    >
      {(close) => (
        <div className="w-[280px]">
          <p className="px-3 pb-1 pt-1 text-xs font-semibold text-fg/55">Needs attention</p>
          {rows.length === 0 ? (
            <p className="px-3 py-3 font-body text-sm text-fg/60">Nothing needs attention right now.</p>
          ) : (
            rows.map((row) => (
              <Link key={row.to} to={row.to} onClick={close} className="flex items-center justify-between rounded-lg px-3 py-2.5 font-body text-sm text-fg hover:bg-fg/5">
                {row.text}
                <Icon name="arrowRight" className="h-4 w-4 text-fg/40" />
              </Link>
            ))
          )}
        </div>
      )}
    </Popover>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;

  const name = user.email
    .split('@')[0]
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  const roleLabel = user.role.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
  const initials = name
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('');

  return (
    <Popover
      trigger={({ toggle }) => (
        <button type="button" onClick={toggle} className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-2 hover:bg-fg/5" aria-label="Account menu">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-soft font-display text-sm font-semibold text-accent-dark">{initials}</span>
          <span className="hidden text-left leading-tight 2xl:block">
            <span className="block text-sm font-semibold text-fg">{name}</span>
            {roleLabel.toLowerCase() !== name.toLowerCase() && <span className="block text-xs text-fg/55">{roleLabel}</span>}
          </span>
        </button>
      )}
    >
      {() => (
        <div className="w-[240px]">
          <p className="truncate px-3 pb-2 pt-1 font-mono text-xs text-fg/55">{user.email}</p>
          <button
            type="button"
            onClick={async () => {
              await logout();
              navigate('/login', { replace: true });
            }}
            className="block w-full rounded-lg px-3 py-2 text-left font-body text-sm text-fg hover:bg-fg/5"
          >
            Sign out
          </button>
        </div>
      )}
    </Popover>
  );
}