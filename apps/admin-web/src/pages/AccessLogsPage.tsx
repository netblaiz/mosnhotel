import { useEffect, useState } from 'react';
import * as api from '../lib/api';
import { Badge, Button, Card, EmptyState, ErrorBanner, PageHeader, Select } from '../components/ui';

const PAGE_SIZE = 25;

const CHECKPOINTS = ['MAIN_ENTRANCE', 'ROOM_DOOR', 'SECURITY_EXIT', 'PARKING', 'FRONT_DESK'];
const RESULTS = ['GRANTED', 'DENIED_EXPIRED', 'DENIED_REUSED', 'DENIED_INVALID_SIGNATURE', 'DENIED_REVOKED', 'DENIED_WRONG_PURPOSE'];

function label(value: string): string {
  return value.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

export function AccessLogsPage() {
  const [checkpointType, setCheckpointType] = useState('');
  const [result, setResult] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: api.AccessLogEntry[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    api.accessLogs
      .list({
        checkpointType: checkpointType || undefined,
        result: result || undefined,
        page,
        pageSize: PAGE_SIZE,
      })
      .then(setData)
      .catch((err: unknown) => setError(err instanceof api.ApiClientError ? err.message : 'Failed to load access logs'));
  }, [checkpointType, result, page]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div>
      <PageHeader title="Access logs" />

      <div className="mb-4 flex gap-3">
        <div className="w-52">
          <Select
            value={checkpointType}
            onChange={(e) => {
              setPage(1);
              setCheckpointType(e.target.value);
            }}
          >
            <option value="">All checkpoints</option>
            {CHECKPOINTS.map((c) => (
              <option key={c} value={c}>
                {label(c)}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-60">
          <Select
            value={result}
            onChange={(e) => {
              setPage(1);
              setResult(e.target.value);
            }}
          >
            <option value="">All results</option>
            {RESULTS.map((r) => (
              <option key={r} value={r}>
                {label(r)}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      <Card className="overflow-x-auto p-0">
        {!data || data.items.length === 0 ? (
          <EmptyState message={data ? 'No scans match these filters.' : 'Loading…'} />
        ) : (
          <table className="w-full text-left font-body text-sm">
            <thead className="border-b border-fg/10 text-xs text-fg/60">
              <tr>
                <th className="px-5 py-3 font-medium">When</th>
                <th className="px-5 py-3 font-medium">Guest</th>
                <th className="px-5 py-3 font-medium">Checkpoint</th>
                <th className="px-5 py-3 font-medium">Scanned by</th>
                <th className="px-5 py-3 font-medium">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-fg/5">
              {data.items.map((log) => (
                <tr key={log.id} className="hover:bg-fg/5">
                  <td className="px-5 py-3 font-mono text-xs text-fg/65">{new Date(log.scannedAt).toLocaleString()}</td>
                  <td className="px-5 py-3 text-fg">
                    {log.guest ? `${log.guest.firstName} ${log.guest.lastName}` : <span className="text-fg/55">Unknown</span>}
                  </td>
                  <td className="px-5 py-3 text-fg/75">{label(log.checkpointType)}</td>
                  <td className="px-5 py-3 text-fg/65">{log.scannedByStaff?.email ?? '—'}</td>
                  <td className="px-5 py-3">
                    <Badge tone={log.result === 'GRANTED' ? 'success' : 'danger'}>{label(log.result)}</Badge>
                  </td>
                </tr>
              ))}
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