import { ReactNode } from 'react';

interface TicketCardProps {
  top: ReactNode;
  bottom: ReactNode;
}

/**
 * The single hero visual element of the app: a boarding-pass-style ticket
 * stub, torn in two by a perforated line. Top half carries the primary
 * action (greeting / QR). Bottom half carries stay details, like the stub
 * you'd keep after tearing off the redeemable part.
 */
export function TicketCard({ top, bottom }: TicketCardProps) {
  return (
    <div className="relative mx-auto w-full max-w-sm">
      <div className="rounded-t-2xl bg-parchment px-7 pb-8 pt-9 text-ink shadow-[0_30px_60px_-15px_rgba(0,0,0,0.55)]">
        {top}
      </div>

      <div className="relative bg-parchment px-7 pb-7 pt-6 rounded-b-2xl">
        {/* Perforation: dashed tear line with two punched notches */}
        <div
          className="absolute -top-3 left-1/2 h-6 w-[calc(100%+0px)] -translate-x-1/2 overflow-hidden"
          aria-hidden="true"
        >
          <div className="absolute left-0 right-0 top-1/2 border-t-2 border-dashed border-ink/25" />
          <div className="absolute -left-3 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-ink" />
          <div className="absolute -right-3 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-ink" />
        </div>
        {bottom}
      </div>
    </div>
  );
}
