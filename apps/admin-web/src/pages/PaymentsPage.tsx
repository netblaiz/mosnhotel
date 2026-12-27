import { FormEvent, useCallback, useEffect, useState } from 'react';
import * as api from '../lib/api';
import { useAuth } from '../lib/auth';
import { useFilters } from '../lib/filters';
import { formatDate, formatRangeLabel, money, nightCount, titleCase } from '../lib/format';
import { Icon } from '../components/icons';
import { Badge, Button, Card, ConfirmButton, EmptyState, ErrorBanner, Input, Label, Pager, Select, Skeleton } from '../components/ui';

const PAGE_SIZE = 20;
const METHODS: api.PaymentMethod[] = ['CARD', 'CASH', 'BANK_TRANSFER', 'OTHER'];
type Listing = Awaited<ReturnType<typeof api.payments.list>>;

export function PaymentsPage() {
  const { can } = useAuth();
  const { propertyId, range } = useFilters();
  const canWrite = can('payment:write');
  const [status, setStatus] = useState<api.PaymentStatusFilter | ''>('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(
        await api.payments.list({
          propertyId: propertyId ?? undefined,
          status: status || undefined,
          from: range.from,
          to: range.to,
          page,
          pageSize: PAGE_SIZE,
        }),
      );
      setError(null);
    } catch (err) {
      setError(api.errorText(err, 'Could not load payments.'));
    }
  }, [propertyId, status, range.from, range.to, page]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(run: () => Promise<unknown>, failure: string) {
    try {
      await run();
      await load();
    } catch (err) {
      setError(api.errorText(err, failure));
    }
  }

  const t = data?.totals;
  const tiles = [
    { label: 'Collected', value: t?.collected, tone: 'text-fg' },
    { label: 'Pending', value: t?.pending, tone: 'text-fg' },
    { label: 'Overdue', value: t?.overdue, tone: t && t.overdue > 0 ? 'text-danger' : 'text-fg' },
  ];

  return (
    <div className="space-y-5">
      {error && <ErrorBanner message={error} />}
      <p className="font-body text-sm text-fg/60">Payments due {formatRangeLabel(range)}.</p>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {tiles.map((tile) => (
          <Card key={tile.label} className="py-4">
            <p className="font-body text-xs text-fg/55">{tile.label}</p>
            {tile.value === undefined ? (
              <Skeleton className="mt-1 h-8 w-28" />
            ) : (
              <p className={`tabular font-display text-[30px] font-semibold leading-tight ${tile.tone}`}>{money(tile.value)}</p>
            )}
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-44">
          <Select
            aria-label="Status"
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value as typeof status);
            }}
          >
            <option value="">All statuses</option>
            <option value="PAID">Paid</option>
            <option value="PENDING">Pending</option>
            <option value="OVERDUE">Overdue</option>
            <option value="VOID">Void</option>
          </Select>
        </div>
        {canWrite && (
          <Button onClick={() => setRecording((v) => !v)}>
            <Icon name="plus" className="h-4 w-4" /> {recording ? 'Close' : 'Record payment'}
          </Button>
        )}
      </div>

      {recording && (
        <RecordForm
          onDone={async () => {
            setRecording(false);
            await load();
          }}
        />
      )}

      <Card className="overflow-x-auto p-0">
        {!data ? (
          <div className="p-5">
            <Skeleton className="h-40 w-full" />
          </div>
        ) : data.items.length === 0 ? (
          <EmptyState message="No payments match these filters." />
        ) : (
          <table className="w-full text-left font-body text-sm">
            <thead className="border-b border-fg/[0.06] text-xs text-fg/55">
              <tr>
                <th className="px-5 py-3 font-semibold">Guest</th>
                <th className="px-5 py-3 font-semibold">Stay</th>
                <th className="px-5 py-3 text-right font-semibold">Amount</th>
                <th className="px-5 py-3 font-semibold">Method</th>
                <th className="px-5 py-3 font-semibold">Due</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-fg/[0.06]">
              {data.items.map((p) => (
                <tr key={p.id} className="hover:bg-fg/[0.03]">
                  <td className="whitespace-nowrap px-5 py-3 font-semibold text-fg">{p.guestName ?? '—'}</td>
                  <td className="tabular whitespace-nowrap px-5 py-3 text-fg/65">
                    {formatDate(p.checkInDate)} → {formatDate(p.checkOutDate)}
                  </td>
                  <td className="tabular px-5 py-3 text-right font-semibold text-fg">{money(p.amount, p.currency, 2)}</td>
                  <td className="whitespace-nowrap px-5 py-3 text-fg/70">{titleCase(p.method)}</td>
                  <td className="tabular whitespace-nowrap px-5 py-3 text-fg/65">{formatDate(p.dueDate)}</td>
                  <td className="px-5 py-3">
                    {p.status === 'PAID' ? (
                      <Badge tone="success">Paid</Badge>
                    ) : p.status === 'VOID' ? (
                      <Badge tone="neutral">Void</Badge>
                    ) : p.overdue ? (
                      <Badge tone="danger">Overdue</Badge>
                    ) : (
                      <Badge tone="warning">Pending</Badge>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    {canWrite && p.status === 'PENDING' && (
                      <div className="flex items-center justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => void act(() => api.payments.markPaid(p.id), 'Could not mark this as paid.')}
                          className="whitespace-nowrap text-xs font-semibold text-accent hover:text-accent-dark"
                        >
                          Mark paid
                        </button>
                        <ConfirmButton label="Void" onConfirm={() => void act(() => api.payments.void(p.id), 'Could not void this payment.')} />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {data && <Pager page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} />}
    </div>
  );
}

function RecordForm({ onDone }: { onDone: () => Promise<void> }) {
  const { propertyId } = useFilters();
  const [reservations, setReservations] = useState<api.Reservation[]>([]);
  const [reservationId, setReservationId] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [method, setMethod] = useState<api.PaymentMethod>('CARD');
  const [markPaid, setMarkPaid] = useState(true);
  const [reference, setReference] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.reservations
      .list({ propertyId: propertyId ?? undefined, pageSize: 100 })
      .then((r) => setReservations(r.items))
      .catch(() => setReservations([]));
  }, [propertyId]);

  function choose(id: string) {
    setReservationId(id);
    const r = reservations.find((x) => x.id === id);
    if (r) {
      // Suggest the whole stay (nightly rate × nights), due on the day of departure.
      setAmount(String(Number(r.rateAmount) * nightCount(r.checkInDate, r.checkOutDate)));
      setDueDate(r.checkOutDate.slice(0, 10));
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.payments.create({
        reservationId,
        amount: Number(amount),
        method,
        dueDate,
        markPaid,
        reference: reference.trim() || undefined,
      });
      await onDone();
    } catch (err) {
      setError(api.errorText(err, 'Could not record the payment.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <ErrorBanner message={error} />}
        <p className="font-body text-xs text-fg/55">Record that money was received (or is owed). Card details are never entered or stored here.</p>
        <div>
          <Label>Reservation</Label>
          <Select value={reservationId} onChange={(e) => choose(e.target.value)} required>
            <option value="">Choose a reservation…</option>
            {reservations.map((r) => {
              const g = r.guests.find((x) => x.isPrimary) ?? r.guests[0];
              return (
                <option key={r.id} value={r.id}>
                  {g ? `${g.guest.firstName} ${g.guest.lastName}` : 'Guest'} · {formatDate(r.checkInDate)} → {formatDate(r.checkOutDate)}
                </option>
              );
            })}
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <div>
            <Label>Amount</Label>
            <Input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
          <div>
            <Label>Due date</Label>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required />
          </div>
          <div>
            <Label>Method</Label>
            <Select value={method} onChange={(e) => setMethod(e.target.value as api.PaymentMethod)}>
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {titleCase(m)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Reference (optional)</Label>
            <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Receipt no." />
          </div>
        </div>
        <label className="flex items-center gap-2 font-body text-sm text-fg/75">
          <input type="checkbox" checked={markPaid} onChange={(e) => setMarkPaid(e.target.checked)} className="accent-[#6B58E8]" />
          Already paid
        </label>
        <Button type="submit" disabled={saving || !reservationId || !amount || !dueDate}>
          {saving ? 'Saving…' : 'Record payment'}
        </Button>
      </form>
    </Card>
  );
}