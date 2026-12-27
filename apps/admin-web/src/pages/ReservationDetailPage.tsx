import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import * as api from '../lib/api';
import { useAuth } from '../lib/auth';
import { money, nightCount, titleCase } from '../lib/format';
import { Badge, Button, Card, ErrorBanner, PageHeader, statusTone } from '../components/ui';

type QrPurpose = 'CHECK_IN' | 'CHECK_OUT';

interface IssuedQr {
  guestId: string;
  purpose: QrPurpose;
  qrImage: string;
  expiresAt: string;
}

export function ReservationDetailPage() {
  const { reservationId } = useParams<{ reservationId: string }>();
  const { can } = useAuth();
  const [reservation, setReservation] = useState<api.Reservation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<IssuedQr | null>(null);
  const [issuing, setIssuing] = useState(false);

  useEffect(() => {
    if (!reservationId) return;
    api.reservations
      .get(reservationId)
      .then(setReservation)
      .catch((err: unknown) => setError(err instanceof api.ApiClientError ? err.message : 'Failed to load reservation'));
  }, [reservationId]);

  async function issueQr(guestId: string, purpose: QrPurpose) {
    if (!reservationId) return;
    setIssuing(true);
    setError(null);
    try {
      const result = await api.qr.issue(reservationId, guestId, purpose);
      setIssued({ guestId, purpose, qrImage: result.qrImage, expiresAt: result.expiresAt });
    } catch (err) {
      setError(err instanceof api.ApiClientError ? err.message : 'Could not issue the QR code');
    } finally {
      setIssuing(false);
    }
  }

  if (error && !reservation) return <ErrorBanner message={error} />;
  if (!reservation) return <p className="font-mono text-sm text-fg/60">Loading…</p>;

  const mayIssue = can('qr:issue');
  const canCheckIn = mayIssue && (reservation.status === 'CONFIRMED' || reservation.status === 'PENDING');
  const canCheckOut = mayIssue && reservation.status === 'CHECKED_IN';

  return (
    <div>
      <PageHeader
        title="Reservation"
        action={
          <Link to="/reservations" className="font-body text-sm text-fg/60 hover:text-fg">
            ← All reservations
          </Link>
        }
      />
      {error && <ErrorBanner message={error} />}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between">
            <Badge tone={statusTone(reservation.status)}>{titleCase(reservation.status)}</Badge>
            <span className="font-mono text-xs text-fg/55">{reservation.id}</span>
          </div>

          <dl className="mt-5 grid grid-cols-2 gap-4 font-body text-sm">
            <div>
              <dt className="text-xs text-fg/60">Check-in</dt>
              <dd className="mt-0.5 text-fg">{new Date(reservation.checkInDate).toLocaleString()}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg/60">Check-out</dt>
              <dd className="mt-0.5 text-fg">{new Date(reservation.checkOutDate).toLocaleString()}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg/60">Rate</dt>
              <dd className="mt-0.5 text-fg">
                {money(Number(reservation.rateAmount), reservation.currency, 2)} a night
                <span className="block text-xs text-fg/55">
                  {money(Number(reservation.rateAmount) * nightCount(reservation.checkInDate, reservation.checkOutDate), reservation.currency, 2)} for{' '}
                  {nightCount(reservation.checkInDate, reservation.checkOutDate)} night
                  {nightCount(reservation.checkInDate, reservation.checkOutDate) === 1 ? '' : 's'}
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-fg/60">Occupancy</dt>
              <dd className="mt-0.5 text-fg">
                {reservation.adults} adult{reservation.adults === 1 ? '' : 's'}
                {reservation.children > 0 ? `, ${reservation.children} child${reservation.children === 1 ? '' : 'ren'}` : ''}
              </dd>
            </div>
          </dl>

          <h2 className="mb-3 mt-8 font-display text-base text-fg">Guests</h2>
          <ul className="divide-y divide-fg/10">
            {reservation.guests.map((rg) => (
              <li key={rg.guestId} className="flex items-center justify-between py-3">
                <div>
                  <Link to={`/guests/${rg.guestId}`} className="font-body text-sm text-fg hover:text-accent">
                    {rg.guest.firstName} {rg.guest.lastName}
                  </Link>
                  {rg.isPrimary && <span className="ml-2 text-xs text-accent">primary</span>}
                </div>
                <div className="flex gap-2">
                  {canCheckIn && (
                    <Button variant="secondary" disabled={issuing} onClick={() => void issueQr(rg.guestId, 'CHECK_IN')}>
                      Check-in code
                    </Button>
                  )}
                  {canCheckOut && (
                    <Button variant="secondary" disabled={issuing} onClick={() => void issueQr(rg.guestId, 'CHECK_OUT')}>
                      Check-out code
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="h-fit">
          <h2 className="font-display text-base text-fg">Issued code</h2>
          {issued ? (
            <div className="mt-4 text-center">
              <img src={issued.qrImage} alt="QR code" className="mx-auto h-48 w-48 rounded-lg bg-white p-2" />
              <p className="mt-3 font-mono text-xs text-fg/60">
                {issued.purpose.replace('_', '-')} · expires {new Date(issued.expiresAt).toLocaleTimeString()}
              </p>
              <p className="mt-2 font-body text-xs text-fg/55">
                Single use. Issuing a new code for the same guest and purpose cancels this one.
              </p>
            </div>
          ) : (
            <p className="mt-4 font-body text-sm text-fg/55">
              Issue a code for a guest who can&apos;t use the app, such as a walk-in or a guest with a flat phone.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}