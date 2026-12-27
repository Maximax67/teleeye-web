import { createPortal } from 'react-dom';
import { CheckCircle2, Info, XCircle, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useToasts } from './toastStore';

export function Toaster() {
  const items = useToasts((s) => s.items);
  const dismiss = useToasts((s) => s.dismiss);
  return createPortal(
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[80] flex flex-col items-center gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      {items.map((t) => {
        const Icon = t.kind === 'error' ? XCircle : t.kind === 'success' ? CheckCircle2 : Info;
        return (
          <div
            key={t.id}
            role={t.kind === 'error' ? 'alert' : 'status'}
            className="anim-pop bg-elevated text-ink border-line shadow-pop pointer-events-auto flex max-w-md items-center gap-3 rounded-xl border px-4 py-3 text-sm"
          >
            <Icon
              size={18}
              className={cn(
                'shrink-0',
                t.kind === 'error'
                  ? 'text-danger'
                  : t.kind === 'success'
                    ? 'text-success'
                    : 'text-accent',
              )}
            />
            <span className="min-w-0 flex-1">{t.text}</span>
            {t.action ? (
              <button
                type="button"
                className="text-accent font-medium"
                onClick={() => {
                  t.action?.run();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            ) : null}
            <button
              type="button"
              aria-label="Dismiss"
              className="text-ink-subtle hover:text-ink"
              onClick={() => dismiss(t.id)}
            >
              <X size={16} />
            </button>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
