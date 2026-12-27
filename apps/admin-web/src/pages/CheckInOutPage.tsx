import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import * as api from '../lib/api';
import { useAuth } from '../lib/auth';
import { useFilters } from '../lib/filters';
import { formatDate } from '../lib/format';
import { Badge, Button, Card, ErrorBanner, Input, Label, PageHeader, Select } from '../components/ui';

type Mode = 'CHECK_IN' | 'CHECK_OUT' | 'SECURITY_EXIT';

const MODE_LABELS: Record<Mode, { title: string; hint: string }> = {
  CHECK_IN: { title: 'Check-in', hint: 'Scan the guest’s room-key code at the front desk.' },
  CHECK_OUT: { title: 'Check-out', hint: 'Scan the guest’s check-out code at the front desk.' },
  SECURITY_EXIT: { title: 'Security exit', hint: 'Scan the exit code the guest was given when they checked out.' },
};

const MODE_PERMISSION: Record<Mode, string> = {
  CHECK_IN: 'reservation:checkin',
  CHECK_OUT: 'reservation:checkout',
  SECURITY_EXIT: 'checkpoint:confirm_exit',
};

type Outcome =
  | { kind: 'checked-in'; result: api.CheckInResult }
  | { kind: 'checked-out'; result: api.CheckOutResult }
  | { kind: 'exit-confirmed'; message: string }
  | { kind: 'denied'; message: string };

export function CheckInOutPage() {
  const [propertyList, setPropertyList] = useState<api.Property[]>([]);
  const [propertyId, setPropertyId] = useState('');
  const { can } = useAuth();
  const { propertyId: filteredProperty } = useFilters();
  // Only the value at first render matters: it picks the default property once.
  const [initialProperty] = useState(filteredProperty);
  // A security guard sees only the exit checkpoint; front desk sees check-in
  // and check-out. Offering a mode the API would refuse is just a dead end.
  const availableModes = (Object.keys(MODE_LABELS) as Mode[]).filter((m) => can(MODE_PERMISSION[m]));
  const [selectedMode, setSelectedMode] = useState<Mode | null>(null);
  const mode: Mode = selectedMode && availableModes.includes(selectedMode) ? selectedMode : (availableModes[0] ?? 'CHECK_IN');
  const [scanning, setScanning] = useState(false);
  const [manualValue, setManualValue] = useState('');
  const [processing, setProcessing] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [error, setError] = useState<string | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const handlingScan = useRef(false);

  useEffect(() => {
    api.properties
      .list()
      .then((list) => {
        setPropertyList(list);
        if (list.length > 0) setPropertyId(list.find((p) => p.id === initialProperty)?.id ?? list[0].id);
      })
      .catch(() => setError('Could not load properties.'));
  }, [initialProperty]);

  const stopScanner = useCallback(async () => {
    const scanner = scannerRef.current;
    if (!scanner) return;
    try {
      if (scanner.isScanning) await scanner.stop();
      scanner.clear();
    } catch {
      // Already stopped — nothing to do.
    }
    scannerRef.current = null;
    setScanning(false);
  }, []);

  // Always release the camera when leaving the page.
  useEffect(() => () => void stopScanner(), [stopScanner]);

  const submitScan = useCallback(
    async (scannedValue: string) => {
      if (!propertyId) {
        setError('Choose a property first.');
        return;
      }
      setProcessing(true);
      setError(null);
      setOutcome(null);
      try {
        if (mode === 'CHECK_IN') {
          const result = await api.checkinCheckout.checkIn(propertyId, scannedValue);
          setOutcome({ kind: 'checked-in', result });
        } else if (mode === 'CHECK_OUT') {
          const result = await api.checkinCheckout.checkOut(propertyId, scannedValue, 'FRONT_DESK');
          setOutcome(
            result.confirmed
              ? { kind: 'checked-out', result }
              : { kind: 'denied', message: result.message },
          );
        } else {
          const result = await api.checkinCheckout.checkOut(propertyId, scannedValue, 'SECURITY_EXIT');
          setOutcome(
            result.confirmed
              ? { kind: 'exit-confirmed', message: result.message }
              : { kind: 'denied', message: result.message },
          );
        }
      } catch (err) {
        // The API answers a refused scan (expired, reused, wrong purpose…)
        // with a 403 and a plain-language reason — show it as a denial.
        const message = err instanceof api.ApiClientError ? err.message : 'Something went wrong. Try again.';
        setOutcome({ kind: 'denied', message });
      } finally {
        setProcessing(false);
        handlingScan.current = false;
      }
    },
    [mode, propertyId],
  );

  async function startScanner() {
    setError(null);
    setOutcome(null);
    try {
      const scanner = new Html5Qrcode('qr-reader');
      scannerRef.current = scanner;
      setScanning(true);
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          // The scanner fires repeatedly while a code is in view — handle
          // only the first read, then stop so one code can't submit twice.
          if (handlingScan.current) return;
          handlingScan.current = true;
          void stopScanner().then(() => submitScan(decodedText));
        },
        () => undefined,
      );
    } catch {
      setScanning(false);
      scannerRef.current = null;
      setError('Could not open the camera. Check the browser has permission, or paste the code below instead.');
    }
  }

  function handleManualSubmit(e: FormEvent) {
    e.preventDefault();
    const value = manualValue.trim();
    if (!value) return;
    setManualValue('');
    void submitScan(value);
  }

  function changeMode(next: Mode) {
    void stopScanner();
    setSelectedMode(next);
    setOutcome(null);
    setError(null);
  }

  return (
    <div>
      <PageHeader title="Check-in / Out" />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="flex rounded-full border border-fg/15 p-1">
          {availableModes.map((m) => (
            <button
              key={m}
              onClick={() => changeMode(m)}
              className={`rounded-full px-4 py-1.5 font-body text-sm transition ${
                mode === m ? 'bg-accent text-white' : 'text-fg/65 hover:text-fg'
              }`}
            >
              {MODE_LABELS[m].title}
            </button>
          ))}
        </div>
        <div className="w-56">
          <Select value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
            {propertyList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <p className="font-body text-sm text-fg/65">{MODE_LABELS[mode].hint}</p>

          <div id="qr-reader" className="mt-4 w-full max-w-sm" />

          <div className="mt-4">
            {scanning ? (
              <Button variant="secondary" onClick={() => void stopScanner()}>
                Stop camera
              </Button>
            ) : (
              <Button onClick={() => void startScanner()} disabled={processing || !propertyId}>
                Start camera
              </Button>
            )}
          </div>

          <form onSubmit={handleManualSubmit} className="mt-6 border-t border-fg/10 pt-5">
            <Label>No camera? Paste the code instead</Label>
            <div className="flex gap-2">
              <Input value={manualValue} onChange={(e) => setManualValue(e.target.value)} placeholder="Paste scanned value" />
              <Button type="submit" variant="secondary" disabled={processing || !manualValue.trim()}>
                Submit
              </Button>
            </div>
          </form>
        </Card>

        <ResultPanel outcome={outcome} processing={processing} />
      </div>
    </div>
  );
}

function ResultPanel({ outcome, processing }: { outcome: Outcome | null; processing: boolean }) {
  if (processing) {
    return (
      <Card className="flex items-center justify-center">
        <p className="font-mono text-sm text-fg/60">Checking code…</p>
      </Card>
    );
  }

  if (!outcome) {
    return (
      <Card className="flex items-center justify-center">
        <p className="font-body text-sm text-fg/55">The result of the next scan appears here.</p>
      </Card>
    );
  }

  if (outcome.kind === 'denied') {
    return (
      <Card className="border-danger/40">
        <Badge tone="danger">Denied</Badge>
        <p className="mt-3 font-display text-xl text-fg">Don’t let them through</p>
        <p className="mt-2 font-body text-sm text-fg/75">{outcome.message}</p>
      </Card>
    );
  }

  if (outcome.kind === 'exit-confirmed') {
    return (
      <Card className="border-success/40">
        <Badge tone="success">Confirmed</Badge>
        <p className="mt-3 font-display text-xl text-fg">Departure confirmed</p>
        <p className="mt-2 font-body text-sm text-fg/75">{outcome.message}</p>
      </Card>
    );
  }

  if (outcome.kind === 'checked-out') {
    return (
      <Card className="border-success/40">
        <Badge tone="success">Checked out</Badge>
        <p className="mt-3 font-display text-xl text-fg">{outcome.result.message}</p>
        {outcome.result.securityExitQr && (
          <div className="mt-4 text-center">
            <img src={outcome.result.securityExitQr.qrImage} alt="Exit QR code" className="mx-auto h-44 w-44 rounded-lg bg-white p-2" />
            <p className="mt-2 font-body text-xs text-fg/60">
              Exit code for the security checkpoint. The guest can also open it in their app.
            </p>
          </div>
        )}
      </Card>
    );
  }

  const { guest, reservation } = outcome.result;
  return (
    <Card className="border-success/40">
      <Badge tone="success">Checked in</Badge>
      <p className="mt-3 font-display text-xl text-fg">
        {guest.firstName} {guest.lastName}
      </p>
      <dl className="mt-4 space-y-3 font-body text-sm">
        <Row label="Nationality" value={guest.nationality} />
        <Row label="ID type" value={guest.idDocumentType?.replace('_', ' ') ?? null} />
        <Row label="ID number" value={guest.idDocumentNumber} mono />
        <Row label="Date of birth" value={guest.dateOfBirth} mono />
        <Row label="Departs" value={formatDate(reservation.checkOutDate)} />
      </dl>
      <p className="mt-4 font-body text-xs text-fg/55">
        Check these details against the ID the guest is holding before handing over the key.
      </p>
    </Card>
  );
}

function Row({ label, value, mono }: { label: string; value: string | null; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-fg/60">{label}</dt>
      <dd className={`text-right text-fg ${mono ? 'font-mono text-xs' : ''}`}>{value ?? '—'}</dd>
    </div>
  );
}