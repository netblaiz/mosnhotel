interface StatusBadgeProps {
  label: string;
  tone: 'brass' | 'forest' | 'rust';
}

const toneClasses: Record<StatusBadgeProps['tone'], string> = {
  brass: 'bg-brass/15 text-brass border-brass/30',
  forest: 'bg-forest/15 text-forest border-forest/30',
  rust: 'bg-rust/15 text-rust border-rust/30',
};

export function StatusBadge({ label, tone }: StatusBadgeProps) {
  return (
    <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium ${toneClasses[tone]}`}>
      {label}
    </span>
  );
}
