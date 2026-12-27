import { cn } from '@/lib/cn';
import { formatBadge } from '@/lib/format';

export function UnreadBadge({
  count,
  muted = false,
  className,
}: {
  count: number;
  muted?: boolean;
  className?: string;
}) {
  if (count <= 0) return null;
  return (
    <span
      aria-label={`${count} unread`}
      className={cn(
        'inline-grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-xs leading-none font-semibold tabular-nums',
        muted ? 'bg-ink-subtle/50 text-canvas' : 'bg-accent text-accent-ink',
        className,
      )}
    >
      {formatBadge(count)}
    </span>
  );
}

export function Dot({ className, title }: { className?: string; title?: string }) {
  return (
    <span
      title={title}
      aria-label={title}
      className={cn('border-accent inline-block size-2.5 rounded-full border-2', className)}
    />
  );
}
