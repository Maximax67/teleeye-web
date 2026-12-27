import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function EmptyState({
  icon,
  title,
  children,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex h-full flex-col items-center justify-center gap-3 px-6 py-10 text-center',
        className,
      )}
    >
      {icon ? (
        <div className="bg-subtle text-ink-subtle grid size-14 place-items-center rounded-full">
          {icon}
        </div>
      ) : null}
      <h2 className="text-ink text-lg font-semibold">{title}</h2>
      {children ? <p className="text-ink-muted max-w-sm text-sm">{children}</p> : null}
      {action}
    </div>
  );
}
