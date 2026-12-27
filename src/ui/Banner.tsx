import type { ReactNode } from 'react';
import { AlertTriangle, Info, XCircle } from 'lucide-react';
import { cn } from '@/lib/cn';

export function Banner({
  kind = 'info',
  children,
  action,
  className,
}: {
  kind?: 'info' | 'warning' | 'error';
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const Icon = kind === 'error' ? XCircle : kind === 'warning' ? AlertTriangle : Info;
  return (
    <div
      role={kind === 'info' ? 'status' : 'alert'}
      className={cn(
        'rounded-control flex items-start gap-3 px-3 py-2.5 text-sm',
        kind === 'info' && 'bg-accent-soft text-ink',
        kind === 'warning' && 'bg-warning/15 text-ink',
        kind === 'error' && 'bg-danger/12 text-ink',
        className,
      )}
    >
      <Icon
        size={18}
        className={cn(
          'mt-0.5 shrink-0',
          kind === 'info' && 'text-accent',
          kind === 'warning' && 'text-warning',
          kind === 'error' && 'text-danger',
        )}
      />
      <div className="min-w-0 flex-1">{children}</div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
