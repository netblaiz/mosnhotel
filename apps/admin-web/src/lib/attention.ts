import { useEffect, useState } from 'react';
import * as api from './api';
import { useAuth } from './auth';
import { useFilters } from './filters';

export interface Attention {
  activeMaintenance: number;
  urgentMaintenance: number;
  overduePayments: number;
}

const NONE: Attention = { activeMaintenance: 0, urgentMaintenance: 0, overduePayments: 0 };

/**
 * Counts that deserve a glance from anywhere in the console: open maintenance
 * (the sidebar badge) plus urgent maintenance and overdue payments (the bell).
 * Each is only fetched if this hotel has the module and this role may read it.
 */
export function useAttention(): Attention {
  const { can, hasModule } = useAuth();
  const { propertyId } = useFilters();
  const [state, setState] = useState<Attention>(NONE);

  const wantMaintenance = hasModule('MAINTENANCE') && can('maintenance:read');
  const wantPayments = hasModule('PAYMENTS') && can('payment:read');

  useEffect(() => {
    if (!wantMaintenance && !wantPayments) {
      setState(NONE);
      return;
    }
    let cancelled = false;
    const scope = propertyId ? { propertyId } : {};
    const total = (p: Promise<{ total: number }>) => p.then((r) => r.total).catch(() => 0);

    async function load() {
      const [active, urgent, overdue] = await Promise.all([
        wantMaintenance ? total(api.maintenance.list({ ...scope, status: 'active', pageSize: 1 })) : 0,
        wantMaintenance ? total(api.maintenance.list({ ...scope, status: 'active', priority: 'URGENT', pageSize: 1 })) : 0,
        wantPayments ? total(api.payments.list({ ...scope, status: 'OVERDUE', pageSize: 1 })) : 0,
      ]);
      if (!cancelled) setState({ activeMaintenance: active, urgentMaintenance: urgent, overduePayments: overdue });
    }
    void load();
    const timer = setInterval(() => void load(), 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [wantMaintenance, wantPayments, propertyId]);

  return state;
}