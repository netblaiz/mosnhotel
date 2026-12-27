import { FormEvent, useCallback, useEffect, useState } from 'react';
import * as api from '../lib/api';
import { useAuth } from '../lib/auth';
import { useFilters } from '../lib/filters';
import { money, titleCase } from '../lib/format';
import { Badge, Button, Card, EmptyState, ErrorBanner, Input, Label, Segmented, Select, Skeleton, Tone } from '../components/ui';

const STATUSES: api.RoomStatus[] = ['AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'OUT_OF_ORDER', 'DIRTY'];
const STATUS_TONE: Record<api.RoomStatus, Tone> = {
  AVAILABLE: 'success',
  OCCUPIED: 'accent',
  MAINTENANCE: 'warning',
  OUT_OF_ORDER: 'danger',
  DIRTY: 'neutral',
};

export function RoomsPage() {
  const { can } = useAuth();
  const { properties, propertiesLoaded, propertyId, setPropertyId } = useFilters();
  const canManage = can('property:manage');

  // With one property there is nothing to choose; with several, use the top-bar selection.
  const activeId = propertyId ?? (properties.length === 1 ? properties[0].id : null);

  const [roomTypes, setRoomTypes] = useState<api.RoomType[]>([]);
  const [rooms, setRooms] = useState<api.Room[] | null>(null);
  const [statusFilter, setStatusFilter] = useState<api.RoomStatus | ''>('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeId) return;
    try {
      const [types, list] = await Promise.all([api.properties.roomTypes(activeId), api.properties.rooms(activeId, statusFilter || undefined)]);
      setRoomTypes(types);
      setRooms(list);
      setError(null);
    } catch (err) {
      setError(api.errorText(err, 'Could not load rooms.'));
    }
  }, [activeId, statusFilter]);

  useEffect(() => {
    setRooms(null);
    void load();
  }, [load]);

  async function changeStatus(room: api.Room, status: api.RoomStatus) {
    if (!activeId) return;
    try {
      await api.properties.setRoomStatus(activeId, room.id, status);
      setRooms((prev) => prev?.map((r) => (r.id === room.id ? { ...r, status } : r)) ?? prev);
    } catch (err) {
      setError(api.errorText(err, 'Could not change the room status.'));
    }
  }

  if (!propertiesLoaded) return <Skeleton className="h-48 w-full" />;

  if (!activeId) {
    return (
      <Card>
        <p className="font-body text-sm text-fg/70">
          {properties.length === 0 ? 'Add a property first, then come back to set up its rooms.' : 'Choose a property to manage its rooms.'}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {properties.map((p) => (
            <Button key={p.id} variant="secondary" onClick={() => setPropertyId(p.id)}>
              {p.name}
            </Button>
          ))}
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {error && <ErrorBanner message={error} />}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-5">
          <RoomTypesCard propertyId={activeId} roomTypes={roomTypes} canManage={canManage} onChanged={load} />
          {canManage && <AddRoomsCard propertyId={activeId} roomTypes={roomTypes} onChanged={load} />}
        </div>

        <Card className="overflow-hidden p-0 lg:col-span-2">
          <div className="flex items-center justify-between px-5 pb-3 pt-5">
            <h2 className="text-[17px] font-semibold tracking-tight text-fg">
              Rooms {rooms && <span className="tabular font-body text-sm font-normal text-fg/55">({rooms.length})</span>}
            </h2>
            <div className="w-44">
              <Select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as api.RoomStatus | '')}>
                <option value="">All statuses</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {titleCase(s)}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          {!rooms ? (
            <div className="px-5 pb-5">
              <Skeleton className="h-40 w-full" />
            </div>
          ) : rooms.length === 0 ? (
            <EmptyState message="No rooms yet." />
          ) : (
            <table className="w-full text-left font-body text-sm">
              <thead className="border-y border-fg/[0.06] text-xs text-fg/55">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Room</th>
                  <th className="px-5 py-2.5 font-semibold">Type</th>
                  <th className="px-5 py-2.5 font-semibold">Floor</th>
                  <th className="px-5 py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-fg/[0.06]">
                {rooms.map((r) => (
                  <tr key={r.id} className="hover:bg-fg/[0.03]">
                    <td className="tabular px-5 py-2.5 font-semibold text-fg">{r.roomNumber}</td>
                    <td className="px-5 py-2.5 text-fg/70">{r.roomType.name}</td>
                    <td className="px-5 py-2.5 text-fg/70">{r.floor ?? '—'}</td>
                    <td className="px-5 py-2.5">
                      {canManage ? (
                        <select
                          aria-label={`Status of room ${r.roomNumber}`}
                          value={r.status}
                          onChange={(e) => void changeStatus(r, e.target.value as api.RoomStatus)}
                          className="rounded-lg border border-fg/15 bg-white px-2 py-1 text-xs font-semibold text-fg"
                        >
                          {STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {titleCase(s)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Badge tone={STATUS_TONE[r.status]}>{titleCase(r.status)}</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}

function RoomTypesCard({
  propertyId,
  roomTypes,
  canManage,
  onChanged,
}: {
  propertyId: string;
  roomTypes: api.RoomType[];
  canManage: boolean;
  onChanged: () => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [capacity, setCapacity] = useState('2');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.properties.createRoomType(propertyId, { name: name.trim(), basePrice: Number(price), capacity: Number(capacity) });
      setName('');
      setPrice('');
      await onChanged();
    } catch (err) {
      setError(api.errorText(err, 'Could not add the room type.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <h2 className="text-[17px] font-semibold tracking-tight text-fg">Room types</h2>
      {roomTypes.length === 0 ? (
        <p className="mt-3 font-body text-sm text-fg/60">None yet. Add a type, such as “Standard Double”, before adding rooms.</p>
      ) : (
        <ul className="mt-3 divide-y divide-fg/[0.06]">
          {roomTypes.map((t) => (
            <li key={t.id} className="flex items-center justify-between py-2.5 font-body text-sm">
              <span>
                <span className="font-semibold text-fg">{t.name}</span>
                <span className="block text-xs text-fg/55">
                  Sleeps {t.capacity} · {t._count?.rooms ?? 0} rooms
                </span>
              </span>
              <span className="tabular text-fg">{money(Number(t.basePrice), t.currency)}</span>
            </li>
          ))}
        </ul>
      )}

      {canManage && (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3 border-t border-fg/[0.06] pt-4">
          {error && <ErrorBanner message={error} />}
          <Input placeholder="Type name" value={name} onChange={(e) => setName(e.target.value)} required />
          <div className="grid grid-cols-2 gap-3">
            <Input type="number" min="1" step="0.01" placeholder="Nightly rate" value={price} onChange={(e) => setPrice(e.target.value)} required />
            <Input type="number" min="1" max="20" placeholder="Sleeps" value={capacity} onChange={(e) => setCapacity(e.target.value)} required />
          </div>
          <Button type="submit" variant="secondary" disabled={saving || !name.trim() || !price} className="w-full">
            {saving ? 'Adding…' : 'Add room type'}
          </Button>
        </form>
      )}
    </Card>
  );
}

function AddRoomsCard({ propertyId, roomTypes, onChanged }: { propertyId: string; roomTypes: api.RoomType[]; onChanged: () => Promise<void> }) {
  const [mode, setMode] = useState<'single' | 'range'>('range');
  const [roomTypeId, setRoomTypeId] = useState('');
  const [number, setNumber] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [floor, setFloor] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const typeId = roomTypeId || roomTypes[0]?.id || '';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      if (mode === 'single') {
        await api.properties.createRoom(propertyId, { roomTypeId: typeId, roomNumber: number.trim(), floor: floor.trim() || undefined });
        setMessage(`Room ${number.trim()} added.`);
        setNumber('');
      } else {
        const result = await api.properties.createRooms(propertyId, {
          roomTypeId: typeId,
          from: Number(from),
          to: Number(to),
          floor: floor.trim() || undefined,
        });
        setMessage(`${result.created} room${result.created === 1 ? '' : 's'} added${result.skipped ? `, ${result.skipped} already existed` : ''}.`);
      }
      await onChanged();
    } catch (err) {
      setError(api.errorText(err, 'Could not add rooms.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <div className="flex items-center justify-between">
        <h2 className="text-[17px] font-semibold tracking-tight text-fg">Add rooms</h2>
        <Segmented
          label="How many rooms"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'range', label: 'A range' },
            { value: 'single', label: 'One' },
          ]}
        />
      </div>

      {roomTypes.length === 0 ? (
        <p className="mt-3 font-body text-sm text-fg/60">Add a room type first.</p>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {error && <ErrorBanner message={error} />}
          {message && <p className="rounded-xl bg-success-soft px-3 py-2 font-body text-sm text-success">{message}</p>}
          <div>
            <Label>Room type</Label>
            <Select value={typeId} onChange={(e) => setRoomTypeId(e.target.value)}>
              {roomTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
          {mode === 'single' ? (
            <div>
              <Label>Room number</Label>
              <Input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="101" required />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>From</Label>
                <Input type="number" min="0" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="101" required />
              </div>
              <div>
                <Label>To</Label>
                <Input type="number" min="0" value={to} onChange={(e) => setTo(e.target.value)} placeholder="112" required />
              </div>
            </div>
          )}
          <div>
            <Label>Floor (optional)</Label>
            <Input value={floor} onChange={(e) => setFloor(e.target.value)} placeholder="1" />
          </div>
          <Button type="submit" disabled={saving || !typeId} className="w-full">
            {saving ? 'Adding…' : mode === 'single' ? 'Add room' : 'Add rooms'}
          </Button>
        </form>
      )}
    </Card>
  );
}