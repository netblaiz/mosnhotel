import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as api from '../lib/api';
import { formatDate, titleCase } from '../lib/format';
import { useAuth } from '../lib/auth';
import { useFilters } from '../lib/filters';
import { Badge, Button, Card, EmptyState, ErrorBanner, PageHeader, Select, statusTone } from '../components/ui';

const PAGE_SIZE = 20;

export function ReservationsListPage() {
  const { can } = useAuth();
  const { propertyId } = useFilters();
  const [status, setStatus] = useState<api.ReservationStatus | ''>('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: api.Reservation[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    api.reservations
      .list({ propertyId: propertyId ?? undefined, status: status || undefined, page, pageSize: PAGE_SIZE })
      .then(setData)
      .catch((err: unknown) => setError(err instanceof api.ApiClientError ? err.message : 'Failed to load reservations'));
  }, [propertyId, status, page]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div>
      <PageHeader
        title="Reservations"
        action={
          can('reservation:create') ? (
            <Link to="/reservations/new">
              <Button>New reservation</Button>
            </Link>
          ) : undefined
        }
      />

      <div className="mb-4 w-48">
        <Select
          value={status}
          onChange={(e) => {
            setPage(1);
            setStatus(e.target.value as api.ReservationStatus | '');
          }}
        >
          <option value="">All statuses</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="CHECKED_IN">Checked in</option>
          <option value="CHECKED_OUT">Checked out</option>
          <option value="CANCELLED">Cancelled</option>
          <option value="NO_SHOW">No show</option>
        </Select>
      </div>

      {error && <ErrorBanner message={error} />}

      <Card className="overflow-x-auto p-0">
        {!data || data.items.length === 0 ? (
          <EmptyState message={data ? 'No reservations found.' : 'Loading…'} />
        ) : (
          <table className="w-full text-left font-body text-sm">
            <thead className="border-b border-fg/10 text-xs text-fg/60">
              <tr>
                <th className="px-5 py-3 font-medium">Guest</th>
                <th className="px-5 py-3 font-medium">Check-in</th>
                <th className="px-5 py-3 font-medium">Check-out</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-fg/5">
              {data.items.map((r) => {
                const primary = r.guests.find((g) => g.isPrimary) ?? r.guests[0];
                return (
                  <tr key={r.id} className="hover:bg-fg/5">
                    <td className="px-5 py-3 text-fg">
                      {primary ? `${primary.guest.firstName} ${primary.guest.lastName}` : '—'}
                      {r.guests.length > 1 && <span className="ml-2 text-xs text-fg/55">+{r.guests.length - 1}</span>}
                    </td>
                    <td className="px-5 py-3 text-fg/75">{formatDate(r.checkInDate)}</td>
                    <td className="px-5 py-3 text-fg/75">{formatDate(r.checkOutDate)}</td>
                    <td className="px-5 py-3">
                      <Badge tone={statusTone(r.status)}>{titleCase(r.status)}</Badge>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Link to={`/reservations/${r.id}`} className="text-accent hover:text-accent-dark">
                        View
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      {data && data.total > PAGE_SIZE && (
        <div className="mt-4 flex items-center justify-end gap-3 font-body text-sm text-fg/65">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span>
            Page {page} of {totalPages}
          </span>
          <Button variant="secondary" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}