import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as api from '../lib/api';
import { useFilters } from '../lib/filters';
import { Button, Card, ErrorBanner, Input, Label, PageHeader, Select } from '../components/ui';

function toLocalInputValue(date: Date): string {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ReservationCreatePage() {
  const { propertyId: filteredProperty } = useFilters();
  // Only the value at first render matters: it picks the default property once.
  const [initialProperty] = useState(filteredProperty);
  const [propertyList, setPropertyList] = useState<api.Property[]>([]);
  const [roomTypes, setRoomTypes] = useState<api.RoomType[]>([]);
  const [propertyId, setPropertyId] = useState('');
  const [roomTypeId, setRoomTypeId] = useState('');

  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<api.GuestSummary[]>([]);
  const [selectedGuests, setSelectedGuests] = useState<api.GuestSummary[]>([]);
  const [primaryGuestId, setPrimaryGuestId] = useState('');

  const [checkIn, setCheckIn] = useState(() => {
    const d = new Date();
    d.setHours(14, 0, 0, 0);
    return toLocalInputValue(d);
  });
  const [checkOut, setCheckOut] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    d.setHours(11, 0, 0, 0);
    return toLocalInputValue(d);
  });
  const [rate, setRate] = useState('');
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<api.CreateReservationResult | null>(null);

  useEffect(() => {
    api.properties
      .list()
      .then((list) => {
        setPropertyList(list);
        if (list.length > 0) setPropertyId(list.find((p) => p.id === initialProperty)?.id ?? list[0].id);
      })
      .catch(() => setError('Could not load properties.'));
  }, [initialProperty]);

  useEffect(() => {
    if (!propertyId) return;
    api.properties
      .roomTypes(propertyId)
      .then((types) => {
        setRoomTypes(types);
        if (types.length > 0) {
          setRoomTypeId(types[0].id);
          setRate(types[0].basePrice);
        }
      })
      .catch(() => setError('Could not load room types.'));
  }, [propertyId]);

  useEffect(() => {
    if (search.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const handle = setTimeout(() => {
      api.guests
        .list(search.trim())
        .then(setSearchResults)
        .catch(() => setSearchResults([]));
    }, 250);
    return () => clearTimeout(handle);
  }, [search]);

  function addGuest(guest: api.GuestSummary) {
    if (selectedGuests.some((g) => g.id === guest.id)) return;
    setSelectedGuests((prev) => [...prev, guest]);
    if (!primaryGuestId) setPrimaryGuestId(guest.id);
    setSearch('');
    setSearchResults([]);
  }

  function removeGuest(guestId: string) {
    const remaining = selectedGuests.filter((g) => g.id !== guestId);
    setSelectedGuests(remaining);
    if (primaryGuestId === guestId) setPrimaryGuestId(remaining[0]?.id ?? '');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (selectedGuests.length === 0) {
      setError('Add at least one guest to the reservation.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await api.reservations.create({
        propertyId,
        roomTypeId,
        guestIds: selectedGuests.map((g) => g.id),
        primaryGuestId,
        checkInDate: new Date(checkIn).toISOString(),
        checkOutDate: new Date(checkOut).toISOString(),
        rateAmount: Number(rate),
        currency: roomTypes.find((r) => r.id === roomTypeId)?.currency ?? 'USD',
        adults,
        children,
      });
      setResult(created);
    } catch (err) {
      setError(err instanceof api.ApiClientError ? err.message : 'Could not create the reservation.');
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <div>
        <Card>
          <h2 className="mb-2 text-[17px] font-semibold tracking-tight text-fg">Reservation created</h2>
          <p className="font-body text-sm text-fg/75">
            Each guest has their own link to the guest app. If email or SMS delivery is switched on for this hotel it has already
            gone out; the links are shown here so you can also share them by hand.
          </p>
          <ul className="mt-4 space-y-3">
            {result.guestPortalLinks.map((link) => {
              const guest = selectedGuests.find((g) => g.id === link.guestId);
              const notified = result.notifications.find((n) => n.guestId === link.guestId);
              return (
                <li key={link.guestId} className="rounded-lg border border-fg/10 bg-canvas p-3">
                  <p className="font-body text-sm text-fg">
                    {guest ? `${guest.firstName} ${guest.lastName}` : link.guestId}
                    {notified?.emailSent && <span className="ml-2 text-xs text-success">emailed</span>}
                    {notified?.smsSent && <span className="ml-2 text-xs text-success">texted</span>}
                  </p>
                  <p className="mt-1 break-all font-mono text-xs text-fg/60">{link.url}</p>
                  <button
                    type="button"
                    onClick={() => void navigator.clipboard.writeText(link.url)}
                    className="mt-2 font-body text-xs text-accent hover:text-accent-dark"
                  >
                    Copy link
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-6 flex gap-3">
            <Link to={`/reservations/${result.id}`}>
              <Button>Open reservation</Button>
            </Link>
            <Link to="/reservations">
              <Button variant="secondary">Back to list</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="New reservation" />
      <form onSubmit={handleSubmit} className="max-w-2xl space-y-6">
        {error && <ErrorBanner message={error} />}

        <Card className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Property</Label>
              <Select value={propertyId} onChange={(e) => setPropertyId(e.target.value)} required>
                {propertyList.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Room type</Label>
              <Select
                value={roomTypeId}
                onChange={(e) => {
                  setRoomTypeId(e.target.value);
                  const type = roomTypes.find((r) => r.id === e.target.value);
                  if (type) setRate(type.basePrice);
                }}
                required
              >
                {roomTypes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Check-in</Label>
              <Input type="datetime-local" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} required />
            </div>
            <div>
              <Label>Check-out</Label>
              <Input type="datetime-local" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} required />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <Label>Nightly rate</Label>
              <Input type="number" min="0" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} required />
            </div>
            <div>
              <Label>Adults</Label>
              <Input type="number" min="1" value={adults} onChange={(e) => setAdults(Number(e.target.value))} required />
            </div>
            <div>
              <Label>Children</Label>
              <Input type="number" min="0" value={children} onChange={(e) => setChildren(Number(e.target.value))} />
            </div>
          </div>
        </Card>

        <Card>
          <Label>Guests</Label>
          <Input
            placeholder="Search by name or email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {searchResults.length > 0 && (
            <ul className="mt-2 divide-y divide-fg/10 rounded-lg border border-fg/10 bg-canvas">
              {searchResults.map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    onClick={() => addGuest(g)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left font-body text-sm text-fg hover:bg-fg/5"
                  >
                    <span>
                      {g.firstName} {g.lastName}
                    </span>
                    <span className="text-xs text-fg/55">{g.email}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 font-body text-xs text-fg/55">
            Not in the list? <Link to="/guests" className="text-accent hover:text-accent-dark">Add a new guest</Link> first.
          </p>

          {selectedGuests.length > 0 && (
            <ul className="mt-4 space-y-2">
              {selectedGuests.map((g) => (
                <li key={g.id} className="flex items-center justify-between rounded-lg bg-canvas px-3 py-2 font-body text-sm">
                  <span className="text-fg">
                    {g.firstName} {g.lastName}
                    {primaryGuestId === g.id && <span className="ml-2 text-xs text-accent">primary</span>}
                  </span>
                  <span className="flex gap-3 text-xs">
                    {primaryGuestId !== g.id && (
                      <button type="button" onClick={() => setPrimaryGuestId(g.id)} className="text-fg/60 hover:text-fg">
                        Make primary
                      </button>
                    )}
                    <button type="button" onClick={() => removeGuest(g.id)} className="text-danger hover:text-danger/80">
                      Remove
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Button type="submit" disabled={submitting}>
          {submitting ? 'Creating…' : 'Create reservation'}
        </Button>
      </form>
    </div>
  );
}