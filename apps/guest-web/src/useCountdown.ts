import { useEffect, useState } from 'react';

/**
 * Returns whole seconds remaining until `expiresAt`, ticking down once per
 * second, floored at 0. Used to show the guest exactly how long their
 * single-use QR is still valid for.
 */
export function useCountdown(expiresAt: string | null): number {
  const [secondsLeft, setSecondsLeft] = useState<number>(() => secondsUntil(expiresAt));

  useEffect(() => {
    setSecondsLeft(secondsUntil(expiresAt));
    if (!expiresAt) return;

    const interval = setInterval(() => {
      setSecondsLeft(secondsUntil(expiresAt));
    }, 1000);

    return () => clearInterval(interval);
  }, [expiresAt]);

  return secondsLeft;
}

function secondsUntil(expiresAt: string | null): number {
  if (!expiresAt) return 0;
  const diff = new Date(expiresAt).getTime() - Date.now();
  return Math.max(0, Math.floor(diff / 1000));
}

export function formatCountdown(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}
