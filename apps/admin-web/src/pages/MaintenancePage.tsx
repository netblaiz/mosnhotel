import { FormEvent, useCallback, useEffect, useState } from 'react';
import * as api from '../lib/api';
import { useAuth } from '../lib/auth';
import { useFilters } from '../lib/filters';
import { formatDate, titleCase } from '../lib/format';
import { Icon } from '../components/icons';
import { Badge, Button, Card, EmptyState, ErrorBanner, Input, Label, Pager, Select, Skeleton, Tone } from '../components/ui';

const PAGE_SIZE = 20;
const STATUSES: api.MaintenanceStatus[] = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
const PRIORITIES: api.MaintenancePriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const PRIORITY_TONE: Record<api.MaintenancePriority, Tone> = { URGENT: 'danger', HIGH: 'warning', MEDIUM: 'accent', LOW: 'neutral' };

type Listing = Awaited<ReturnType<typeof api.maintenance.list>>;

export function MaintenancePage() {
  const { can } = useAuth();
  const { propertyId } = useFilters();
  const canWrite = can('maintenance:write');
  const [status, setStatus] = useState<api.MaintenanceStatus | 'active' | 'all'>('active');
  const [priority, setPriority] = useState<api.MaintenancePriority | ''>('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(
        await api.maintenance.list({
          propertyId: propertyId ?? undefined,
          status: status === 'all' ? undefined : status,
          priority: priority || undefined,
          page,
          pageSize: PAGE_SIZE,
        }),
      );
      setError(null);
    } catch (err) {
      setError(api.errorText(err, 'Could not load maintenance requests.'));
    }
  }, [propertyId, status, priority, page]);

  useEffect(() => {
    void load();
  }, [load]);

  async function update(id: string, patch: Parameters<typeof api.maintenance.update>[1]) {
    try {
      await api.maintenance.update(id, patch);
      await load();
    } catch (err) {
      setError(api.errorText(err, 'Could not update the request.'));
    }
  }

  const c = data?.counts;
  const tiles = [
    { label: 'Open', value: c?.OPEN },
    { label: 'Assigned', value: c?.ASSIGNED },
    { label: 'In progress', value: c?.IN_PROGRESS },
    { label: 'Completed', value: c?.COMPLETED },
  ];

  return (
    <div className="space-y-5">
      {error && <ErrorBanner message={error} />}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {tiles.map((t) => (
          <Card key={t.label} className="py-4">
            <p className="font-body text-xs text-fg/55">{t.label}</p>
            {t.value === undefined ? <Skeleton className="mt-1 h-8 w-12" /> : <p className="tabular font-display text-[30px] font-semibold leading-tight text-fg">{t.value}</p>}
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-3">
          <div className="w-44">
            <Select
              aria-label="Status"
              value={status}
              onChange={(e) => {
                setPage(1);
                setStatus(e.target.value as typeof status);
              }}
            >
              <option value="active">Active</option>
              <option value="all">All</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {titleCase(s)}
                </option>
              ))}
            </Select>
          </div>
          <div className="w-40">
            <Select
              aria-label="Priority"
              value={priority}
              onChange={(e) => {
                setPage(1);
                setPriority(e.target.value as typeof priority);
              }}
            >
              <option value="">Any priority</option>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {titleCase(p)}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {canWrite && (
          <Button onClick={() => setReporting((v) => !v)}>
            <Icon name="plus" className="h-4 w-4" /> {reporting ? 'Close' : 'Report issue'}
          </Button>
        )}
      </div>

      {reporting && (
        <ReportForm
          onDone={async () => {
            setReporting(false);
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
          <EmptyState message="Nothing here. No requests match these filters." />
        ) : (
          <table className="w-full text-left font-body text-sm">
            <thead className="border-b border-fg/[0.06] text-xs text-fg/55">
              <tr>
                <th className="px-5 py-3 font-semibold">Issue</th>
                <th className="px-5 py-3 font-semibold">Location</th>
                <th className="px-5 py-3 font-semibold">Priority</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold">Assigned to</th>
                <th className="px-5 py-3 font-semibold">Reported</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-fg/[0.06]">
              {data.items.map((r) => (
                <tr key={r.id} className="align-top hover:bg-fg/[0.03]">
                  <td className="px-5 py-3">
                    <p className="font-semibold text-fg">{r.title}</p>
                    <p className="font-mono text-xs text-fg/50">{r.reference}</p>
                  </td>
                  <td className="px-5 py-3 text-fg/70">
                    {r.propertyName}
                    {r.roomNumber ? <span className="block text-xs text-fg/55">Room {r.roomNumber}</span> : <span className="block text-xs text-fg/55">Common area</span>}
                  </td>
                  <td className="px-5 py-3">
                    {canWrite ? (
                      <select
                        aria-label={`Priority of ${r.reference}`}
                        value={r.priority}
                        onChange={(e) => void update(r.id, { priority: e.target.value as api.MaintenancePriority })}
                        className="rounded-lg border border-fg/15 bg-white px-2 py-1 text-xs font-semibold"
                      >
                        {PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {titleCase(p)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Badge tone={PRIORITY_TONE[r.priority]}>{titleCase(r.priority)}</Badge>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    {canWrite ? (
                      <select
                        aria-label={`Status of ${r.reference}`}
                        value={r.status}
                        onChange={(e) => void update(r.id, { status: e.target.value as api.MaintenanceStatus })}
                        className="rounded-lg border border-fg/15 bg-white px-2 py-1 text-xs font-semibold"
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {titleCase(s)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Badge tone={r.status === 'COMPLETED' ? 'success' : 'neutral'}>{titleCase(r.status)}</Badge>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    <AssignCell item={r} canWrite={canWrite} onSave={(assignedTo) => void update(r.id, { assignedTo })} />
                  </td>
                  <td className="tabular whitespace-nowrap px-5 py-3 text-fg/65">{formatDate(r.createdAt)}</td>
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

function AssignCell({ item, canWrite, onSave }: { item: api.MaintenanceItem; canWrite: boolean; onSave: (value: string | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(item.assignedTo ?? '');

  if (!canWrite) return <span className="text-fg/70">{item.assignedTo ?? '—'}</span>;
  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} className="text-left text-fg/70 hover:text-accent">
        {item.assignedTo ?? <span className="text-accent">Assign…</span>}
      </button>
    );
  }
  return (
    <input
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => {
        setEditing(false);
        const next = value.trim() || null;
        if (next !== item.assignedTo) onSave(next);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setValue(item.assignedTo ?? '');
          setEditing(false);
        }
      }}
      placeholder="Who’s on it?"
      className="w-40 rounded-lg border border-accent/40 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-accent/20"
    />
  );
}

function ReportForm({ onDone }: { onDone: () => Promise<void> }) {
  const { properties, propertyId } = useFilters();
  const [chosen, setChosen] = useState(propertyId ?? properties[0]?.id ?? '');
  const [rooms, setRooms] = useState<api.Room[]>([]);
  const [roomId, setRoomId] = useState('');
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<api.MaintenancePriority>('MEDIUM');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setRoomId('');
    if (!chosen) return;
    api.properties.rooms(chosen).then(setRooms).catch(() => setRooms([]));
  }, [chosen]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.maintenance.create({
        propertyId: chosen,
        roomId: roomId || undefined,
        title: title.trim(),
        description: description.trim() || undefined,
        priority,
      });
      await onDone();
    } catch (err) {
      setError(api.errorText(err, 'Could not report the issue.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <ErrorBanner message={error} />}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <Label>Property</Label>
            <Select value={chosen} onChange={(e) => setChosen(e.target.value)} required>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Room</Label>
            <Select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
              <option value="">Common area / not a room</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  Room {r.roomNumber}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Priority</Label>
            <Select value={priority} onChange={(e) => setPriority(e.target.value as api.MaintenancePriority)}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {titleCase(p)}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div>
          <Label>What’s wrong?</Label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Air conditioning not cooling" required maxLength={120} />
        </div>
        <div>
          <Label>Details (optional)</Label>
          <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Anything the engineer should know" />
        </div>
        <Button type="submit" disabled={saving || !chosen || !title.trim()}>
          {saving ? 'Reporting…' : 'Report issue'}
        </Button>
      </form>
    </Card>
  );
}