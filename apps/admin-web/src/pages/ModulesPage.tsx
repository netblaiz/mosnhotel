import { useEffect, useState } from 'react';
import * as api from '../lib/api';
import { Card, ErrorBanner, PageHeader } from '../components/ui';

interface ModuleInfo {
  title: string;
  description: string;
  billedPerUse?: boolean;
  comingSoon?: boolean;
}

const MODULE_INFO: Record<api.ModuleKey, ModuleInfo> = {
  GROUP_BOOKING: {
    title: 'Group bookings',
    description: 'Book several rooms under one group with a lead guest, and track the whole group’s check-in progress.',
  },
  CRM: {
    title: 'Guest CRM',
    description: 'Notes, tags and preferences on every guest, plus stay history and lifetime value on one profile.',
  },
  GUEST_NOTIFICATIONS_EMAIL: {
    title: 'Booking emails',
    description: 'Automatically email each guest their personal link to the guest app when a reservation is made.',
  },
  GUEST_NOTIFICATIONS_SMS: {
    title: 'Booking text messages',
    description: 'Send the same link by SMS. Text messages are billed per message by the SMS provider.',
    billedPerUse: true,
  },
  ACCESS_CONTROL_HARDWARE: {
    title: 'Door lock integration',
    description: 'Connect electronic door locks so a valid code opens the room.',
    comingSoon: true,
  },
  POS: { title: 'Point of sale', description: 'Food and beverage orders charged to the guest’s room.', comingSoon: true },
  CHANNEL_MANAGER: { title: 'Channel manager', description: 'Keep rates and availability in sync with booking sites such as Expedia.', comingSoon: true },
  CONCIERGE: { title: 'Concierge', description: 'Guest service requests, tracked from request to done.', comingSoon: true },
  REVENUE_MANAGEMENT: { title: 'Revenue management', description: 'Pricing rules and promotions.', comingSoon: true },
  REVIEW_MANAGEMENT: { title: 'Review management', description: 'Collect guest reviews and respond to them.', comingSoon: true },
  ANALYTICS: { title: 'Analytics dashboard', description: 'Revenue performance, occupancy and payment collection at a glance, for one property or all of them.' },
  PAYMENTS: { title: 'Payments', description: 'Record what each guest owes and has paid, and see what is collected, pending and overdue.' },
  EXPENSES: { title: 'Expenses', description: 'Track operating costs so the dashboard can show net income and margin.' },
  MAINTENANCE: { title: 'Maintenance', description: 'Report and follow repairs room by room, from first report to done.' },
};

export function ModulesPage() {
  const [modules, setModules] = useState<api.TenantModuleStatus[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<api.ModuleKey | null>(null);

  useEffect(() => {
    api.tenantSettings
      .listModules()
      .then(setModules)
      .catch((err: unknown) =>
        setError(
          err instanceof api.ApiClientError && err.status === 403
            ? 'Your role doesn’t have permission to manage modules.'
            : 'Failed to load modules.',
        ),
      );
  }, []);

  async function toggle(moduleKey: api.ModuleKey, enabled: boolean) {
    setPending(moduleKey);
    setError(null);
    try {
      await api.tenantSettings.setModuleEnabled(moduleKey, enabled);
      setModules((prev) => prev?.map((m) => (m.moduleKey === moduleKey ? { ...m, enabled } : m)) ?? prev);
    } catch (err) {
      setError(err instanceof api.ApiClientError ? err.message : 'Could not update the module.');
    } finally {
      setPending(null);
    }
  }

  const available = modules?.filter((m) => !MODULE_INFO[m.moduleKey].comingSoon) ?? [];
  const upcoming = modules?.filter((m) => MODULE_INFO[m.moduleKey].comingSoon) ?? [];

  return (
    <div>
      <PageHeader title="Modules" />
      <p className="mb-6 max-w-2xl font-body text-sm text-fg/65">
        Reservations, guest records, QR check-in and check-out, and the access log are always included. Everything below is
        optional — switch on only what this hotel needs.
      </p>

      {error && <ErrorBanner message={error} />}

      <div className="max-w-2xl space-y-3">
        {available.map((m) => (
          <ModuleRow key={m.moduleKey} status={m} pending={pending === m.moduleKey} onToggle={toggle} />
        ))}
      </div>

      {upcoming.length > 0 && (
        <>
          <h2 className="mb-3 mt-10 font-display text-base text-fg/75">Coming soon</h2>
          <div className="max-w-2xl space-y-3">
            {upcoming.map((m) => (
              <ModuleRow key={m.moduleKey} status={m} pending={false} onToggle={toggle} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ModuleRow({
  status,
  pending,
  onToggle,
}: {
  status: api.TenantModuleStatus;
  pending: boolean;
  onToggle: (key: api.ModuleKey, enabled: boolean) => Promise<void>;
}) {
  const info = MODULE_INFO[status.moduleKey];

  return (
    <Card className={`flex items-center justify-between gap-6 ${info.comingSoon ? 'opacity-50' : ''}`}>
      <div>
        <p className="font-body text-sm font-medium text-fg">
          {info.title}
          {info.billedPerUse && <span className="ml-2 text-xs font-normal text-accent">billed per message</span>}
          {info.comingSoon && <span className="ml-2 text-xs font-normal text-fg/55">not built yet</span>}
        </p>
        <p className="mt-1 font-body text-sm text-fg/60">{info.description}</p>
      </div>
      <button
        role="switch"
        aria-checked={status.enabled}
        aria-label={`${info.title} ${status.enabled ? 'on' : 'off'}`}
        disabled={pending || info.comingSoon}
        onClick={() => void onToggle(status.moduleKey, !status.enabled)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:cursor-not-allowed ${
          status.enabled ? 'bg-accent' : 'bg-fg/20'
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${status.enabled ? 'left-[22px]' : 'left-0.5'}`}
        />
      </button>
    </Card>
  );
}