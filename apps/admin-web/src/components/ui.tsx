import { ButtonHTMLAttributes, ReactNode, useEffect, useId, useState } from 'react';
import { Icon } from './icons';

/** Page-level actions, right-aligned. The page title itself lives in the top bar. */
export function PageHeader({ action }: { title?: string; action?: ReactNode }) {
  if (!action) return null;
  return <div className="mb-5 flex items-center justify-end gap-3">{action}</div>;
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  // Tailwind resolves p-0 vs p-5 by stylesheet order, not class order, so a
  // caller asking for p-0 would silently lose. Only add padding if not opted out.
  const padding = /\bp-0\b/.test(className) ? '' : 'p-5';
  return (
    <div className={`rounded-card border border-fg/[0.06] bg-card shadow-card ${padding} ${className}`}>{children}</div>
  );
}

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' }) {
  const styles = {
    primary: 'bg-accent text-white shadow-[0_6px_16px_-6px_rgba(107,88,232,0.7)] hover:bg-accent-dark',
    secondary: 'border border-fg/15 bg-white text-fg hover:bg-fg/5',
    danger: 'bg-danger-soft text-danger hover:bg-danger/15',
  }[variant];
  return (
    <button
      className={`inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 font-body text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
      {...props}
    />
  );
}

export type Tone = 'accent' | 'success' | 'warning' | 'danger' | 'neutral';

export function Badge({ children, tone = 'accent' }: { children: ReactNode; tone?: Tone }) {
  const styles: Record<Tone, string> = {
    accent: 'bg-accent-soft text-accent-dark',
    success: 'bg-success-soft text-success',
    warning: 'bg-warning-soft text-warning',
    danger: 'bg-danger-soft text-danger',
    neutral: 'bg-fg/5 text-fg/65',
  };
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${styles[tone]}`}>
      {children}
    </span>
  );
}

export function statusTone(status: string): Tone {
  switch (status) {
    case 'CHECKED_IN':
      return 'success';
    case 'CHECKED_OUT':
      return 'neutral';
    case 'CANCELLED':
    case 'NO_SHOW':
      return 'danger';
    default:
      return 'accent';
  }
}

const fieldClasses =
  'w-full rounded-xl border border-fg/15 bg-white px-3.5 py-2.5 font-body text-sm text-fg placeholder:text-fg/45 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:bg-fg/5 disabled:text-fg/50';

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${fieldClasses} ${props.className ?? ''}`} />;
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${fieldClasses} ${props.className ?? ''}`} />;
}

export function Label({ children }: { children: ReactNode }) {
  return <label className="mb-1.5 block font-body text-xs font-semibold text-fg/65">{children}</label>;
}

export function EmptyState({ message }: { message: string }) {
  return <p className="py-10 text-center font-body text-sm text-fg/55">{message}</p>;
}

export function ErrorBanner({ message }: { message: string }) {
  return (
    <div role="alert" className="mb-4 rounded-xl border border-danger/25 bg-danger-soft px-4 py-3 font-body text-sm text-danger">
      {message}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-fg/10 ${className}`} />;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-full bg-fg/[0.06] p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
            o.value === value ? 'bg-white text-accent-dark shadow-sm' : 'text-fg/60 hover:text-fg'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  if (total <= pageSize) return null;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="mt-4 flex items-center justify-end gap-3 font-body text-sm text-fg/65">
      <Button variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </Button>
      <span className="tabular">
        Page {page} of {pages}
      </span>
      <Button variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next
      </Button>
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const titleId = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-fg/40 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-w-md rounded-card bg-card p-6 shadow-popover">
        <div className="mb-4 flex items-center justify-between">
          <h2 id={titleId} className="text-lg font-semibold text-fg">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 text-fg/55 hover:bg-fg/5 hover:text-fg">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** A destructive action that asks for a second click, then disarms itself. No blocking browser dialog. */
export function ConfirmButton({ label, confirmLabel = 'Confirm', onConfirm }: { label: string; confirmLabel?: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(timer);
  }, [armed]);

  if (armed) {
    return (
      <Button
        variant="danger"
        className="px-3 py-1 text-xs"
        onClick={() => {
          setArmed(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </Button>
    );
  }
  return (
    <button type="button" onClick={() => setArmed(true)} className="font-body text-xs font-semibold text-danger/80 hover:text-danger">
      {label}
    </button>
  );
}