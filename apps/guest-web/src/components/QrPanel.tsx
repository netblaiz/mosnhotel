import { formatCountdown, useCountdown } from '../useCountdown';

interface QrPanelProps {
  qrImage: string;
  expiresAt: string;
  label: string;
  onRefresh: () => void;
  refreshing: boolean;
}

export function QrPanel({ qrImage, expiresAt, label, onRefresh, refreshing }: QrPanelProps) {
  const secondsLeft = useCountdown(expiresAt);
  const expired = secondsLeft <= 0;

  return (
    <div className="flex flex-col items-center">
      <div className="relative rounded-xl bg-white p-3 shadow-inner">
        <img
          src={qrImage}
          alt={`${label} QR code`}
          className={`h-48 w-48 transition-opacity ${expired ? 'opacity-20' : 'opacity-100'}`}
        />
        {expired && (
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="rounded-md bg-ink/90 px-3 py-1.5 text-xs font-medium text-parchment">Code expired</span>
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center gap-2 font-mono text-sm text-ink/70">
        {expired ? (
          <span>This code has expired</span>
        ) : (
          <>
            <span className="h-1.5 w-1.5 rounded-full bg-forest" />
            <span>Valid for {formatCountdown(secondsLeft)}</span>
          </>
        )}
      </div>

      {(expired || secondsLeft < 60) && (
        <button
          onClick={onRefresh}
          disabled={refreshing}
          className="mt-4 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-parchment transition hover:bg-ink/80 disabled:opacity-50"
        >
          {refreshing ? 'Getting new code…' : 'Get a new code'}
        </button>
      )}

      <p className="mt-4 max-w-[220px] text-center text-xs leading-relaxed text-ink/50">
        Show this screen to staff. Each code works once, so don&apos;t share a screenshot.
      </p>
    </div>
  );
}
