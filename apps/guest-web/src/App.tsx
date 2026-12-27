import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiClientError, fetchMyStay, requestQr, StayInfo } from './api';
import { TicketCard } from './components/TicketCard';
import { StatusBadge } from './components/StatusBadge';
import { QrPanel } from './components/QrPanel';

type QrState = { qrImage: string; expiresAt: string } | null;

function getTokenFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('token');
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function App() {
  const token = useRef(getTokenFromUrl()).current;

  const [stay, setStay] = useState<StayInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);

  const [checkInQr, setCheckInQr] = useState<QrState>(null);
  const [exitQr, setExitQr] = useState<QrState>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrLoading, setQrLoading] = useState(false);

  const [justCheckedIn, setJustCheckedIn] = useState(false);
  const prevStatus = useRef<StayInfo['status'] | null>(null);

  const loadStay = useCallback(async () => {
    if (!token) return;
    try {
      const data = await fetchMyStay(token);
      if (prevStatus.current === 'CONFIRMED' || prevStatus.current === 'PENDING') {
        if (data.status === 'CHECKED_IN') {
          setJustCheckedIn(true);
          setCheckInQr(null);
        }
      }
      prevStatus.current = data.status;
      setStay(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof ApiClientError ? err.message : 'Unable to load your stay right now.');
    } finally {
      setInitialLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadStay();
    const interval = setInterval(() => void loadStay(), 20_000);
    return () => clearInterval(interval);
  }, [loadStay]);

  async function handleGetCheckInQr() {
    if (!token) return;
    setQrLoading(true);
    setQrError(null);
    try {
      const result = await requestQr(token, 'CHECK_IN');
      setCheckInQr(result);
    } catch (err) {
      setQrError(err instanceof ApiClientError ? err.message : 'Could not get your code. Try again.');
    } finally {
      setQrLoading(false);
    }
  }

  async function handleGetExitQr() {
    if (!token) return;
    setQrLoading(true);
    setQrError(null);
    try {
      const result = await requestQr(token, 'SECURITY_EXIT');
      setExitQr(result);
    } catch (err) {
      setQrError(err instanceof ApiClientError ? err.message : 'Could not get your code. Try again.');
    } finally {
      setQrLoading(false);
    }
  }

  if (!token) {
    return (
      <CenteredShell>
        <NoticeCard
          heading="No access link found"
          body="This page needs a link from your booking confirmation. Check your email or text message for the link to your stay."
        />
      </CenteredShell>
    );
  }

  if (initialLoading) {
    return (
      <CenteredShell>
        <p className="font-mono text-sm text-parchment/50">Loading your stay…</p>
      </CenteredShell>
    );
  }

  if (loadError || !stay) {
    return (
      <CenteredShell>
        <NoticeCard
          heading="This link isn't working"
          body={loadError ?? 'The link may have expired. Ask the front desk to send you a new one.'}
        />
      </CenteredShell>
    );
  }

  return (
    <CenteredShell>
      <TicketCard
        top={
          <TopSection
            stay={stay}
            checkInQr={checkInQr}
            exitQr={exitQr}
            qrLoading={qrLoading}
            qrError={qrError}
            justCheckedIn={justCheckedIn}
            onGetCheckInQr={handleGetCheckInQr}
            onGetExitQr={handleGetExitQr}
          />
        }
        bottom={<BottomSection stay={stay} />}
      />
    </CenteredShell>
  );
}

function CenteredShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center px-5 py-10 font-body">
      <div className="w-full">{children}</div>
    </div>
  );
}

function NoticeCard({ heading, body }: { heading: string; body: string }) {
  return (
    <div className="mx-auto max-w-sm rounded-2xl border border-parchment/10 bg-ink-2 p-7 text-center">
      <h1 className="font-display text-xl text-parchment">{heading}</h1>
      <p className="mt-3 text-sm leading-relaxed text-parchment/60">{body}</p>
    </div>
  );
}

interface TopSectionProps {
  stay: StayInfo;
  checkInQr: QrState;
  exitQr: QrState;
  qrLoading: boolean;
  qrError: string | null;
  justCheckedIn: boolean;
  onGetCheckInQr: () => void;
  onGetExitQr: () => void;
}

function TopSection({
  stay,
  checkInQr,
  exitQr,
  qrLoading,
  qrError,
  justCheckedIn,
  onGetCheckInQr,
  onGetExitQr,
}: TopSectionProps) {
  const firstName = stay.guestFirstName;

  if (stay.status === 'CANCELLED' || stay.status === 'NO_SHOW') {
    return (
      <div className="text-center">
        <p className="font-mono text-xs uppercase tracking-wide text-ink/40">{stay.propertyName}</p>
        <h1 className="mt-2 font-display text-2xl">This reservation isn&apos;t active</h1>
        <p className="mt-2 text-sm text-ink/60">Contact the front desk if this doesn&apos;t look right.</p>
      </div>
    );
  }

  if (stay.status === 'CHECKED_OUT') {
    return (
      <div className="text-center">
        <p className="font-mono text-xs text-ink/40">{stay.propertyName}</p>
        <h1 className="mt-2 font-display text-2xl leading-tight">Safe travels, {firstName}</h1>
        {exitQr ? (
          <div className="mt-6">
            <QrPanel qrImage={exitQr.qrImage} expiresAt={exitQr.expiresAt} label="Exit" onRefresh={onGetExitQr} refreshing={qrLoading} />
          </div>
        ) : (
          <>
            <p className="mt-2 text-sm text-ink/60">Show your exit code at security on your way out.</p>
            <button
              onClick={onGetExitQr}
              disabled={qrLoading}
              className="mt-6 rounded-full bg-brass px-6 py-3 text-sm font-medium text-ink transition hover:bg-brass-light disabled:opacity-50"
            >
              {qrLoading ? 'Getting your code…' : 'Show my exit code'}
            </button>
          </>
        )}
        {qrError && <p className="mt-3 text-xs text-rust">{qrError}</p>}
      </div>
    );
  }

  if (stay.status === 'CHECKED_IN') {
    return (
      <div className="text-center">
        <p className="font-mono text-xs text-ink/40">{stay.propertyName}</p>
        <div
          className={`mx-auto mt-4 flex h-16 w-16 items-center justify-center rounded-full border-[3px] border-forest text-forest ${justCheckedIn ? 'animate-stamp' : ''}`}
          style={{ transform: justCheckedIn ? undefined : 'rotate(-3deg)' }}
        >
          <CheckIcon />
        </div>
        <h1 className="mt-4 font-display text-2xl leading-tight">You&apos;re checked in, {firstName}</h1>
        <p className="mt-2 text-sm text-ink/60">Enjoy your stay in the {stay.roomTypeName}.</p>
        <div className="mt-4">
          <StatusBadge label="Checked in" tone="forest" />
        </div>
      </div>
    );
  }

  // PENDING or CONFIRMED — pre-arrival
  return (
    <div className="text-center">
      <p className="font-mono text-xs text-ink/40">{stay.propertyName}</p>
      <h1 className="mt-2 font-display text-2xl leading-tight">Welcome, {firstName}</h1>

      {checkInQr ? (
        <div className="mt-6">
          <QrPanel qrImage={checkInQr.qrImage} expiresAt={checkInQr.expiresAt} label="Check-in" onRefresh={onGetCheckInQr} refreshing={qrLoading} />
        </div>
      ) : (
        <>
          <p className="mt-2 text-sm text-ink/60">Ready when you arrive — get your room key here.</p>
          <button
            onClick={onGetCheckInQr}
            disabled={qrLoading}
            className="mt-6 rounded-full bg-brass px-6 py-3 text-sm font-medium text-ink transition hover:bg-brass-light disabled:opacity-50"
          >
            {qrLoading ? 'Getting your code…' : 'Show my room key'}
          </button>
        </>
      )}
      {qrError && <p className="mt-3 text-xs text-rust">{qrError}</p>}
    </div>
  );
}

function BottomSection({ stay }: { stay: StayInfo }) {
  return (
    <dl className="grid grid-cols-2 gap-y-4 text-sm">
      {stay.groupName && (
        <div className="col-span-2">
          <dt className="font-mono text-[11px] text-ink/40">Group</dt>
          <dd className="mt-0.5 text-ink/80">{stay.groupName}</dd>
        </div>
      )}
      <div>
        <dt className="font-mono text-[11px] text-ink/40">Check-in</dt>
        <dd className="mt-0.5 text-ink/80">{formatDate(stay.checkInDate)}</dd>
      </div>
      <div>
        <dt className="font-mono text-[11px] text-ink/40">Check-out</dt>
        <dd className="mt-0.5 text-ink/80">{formatDate(stay.checkOutDate)}</dd>
      </div>
      <div className="col-span-2">
        <dt className="font-mono text-[11px] text-ink/40">Room</dt>
        <dd className="mt-0.5 text-ink/80">{stay.roomTypeName}</dd>
      </div>
    </dl>
  );
}

function CheckIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M5 13l4 4L19 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
