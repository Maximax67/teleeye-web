import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useLayoutMode } from '@/lib/hooks';
import { IconButton } from './IconButton';
import { setBackgroundInert } from './inert';

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  dismissible?: boolean;
  /** Layout without a header bar (media viewer, JSON view …). */
  bare?: boolean;
  className?: string;
}

const widths = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
} as const;

/**
 * Modal dialog; a bottom sheet on phones. Traps focus, closes on Esc / backdrop, restores focus and
 * makes the rest of the app inert while open.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
  dismissible = true,
  bare = false,
  className,
}: DialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const mode = useLayoutMode();
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const root = ref.current;
    if (!root) return;
    const previous = document.activeElement as HTMLElement | null;
    setBackgroundInert(true);
    const focusables = () =>
      [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.getClientRects().length > 0,
      );
    (root.querySelector<HTMLElement>('[data-autofocus]') ?? focusables()[0] ?? root).focus({
      preventScroll: true,
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) {
        e.stopPropagation();
        close.current();
      } else if (e.key === 'Tab') {
        const items = focusables();
        if (!items.length) {
          e.preventDefault();
          return;
        }
        const first = items[0] as HTMLElement;
        const last = items[items.length - 1] as HTMLElement;
        if (e.shiftKey && (document.activeElement === first || document.activeElement === root)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    root.addEventListener('keydown', onKey);
    return () => {
      root.removeEventListener('keydown', onKey);
      setBackgroundInert(false);
      previous?.focus?.({ preventScroll: true });
    };
  }, [open, dismissible]);

  if (!open) return null;
  const sheet = mode === 'phone';
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center"
      role="presentation"
    >
      <div
        className="anim-fade absolute inset-0 bg-[var(--overlay)]"
        onClick={dismissible ? onClose : undefined}
        aria-hidden
      />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={bare ? undefined : titleId}
        aria-label={bare ? title : undefined}
        tabIndex={-1}
        className={cn(
          'bg-elevated text-ink shadow-pop relative flex max-h-[92dvh] w-full flex-col outline-none',
          sheet
            ? 'anim-sheet rounded-t-2xl pb-[env(safe-area-inset-bottom)]'
            : cn('anim-pop rounded-2xl', widths[size]),
          className,
        )}
      >
        {bare ? null : (
          <header className="border-line flex items-center gap-2 border-b px-4 py-2.5">
            <h2 id={titleId} className="min-w-0 flex-1 truncate text-base font-semibold">
              {title}
            </h2>
            {dismissible ? (
              <IconButton label="Close" onClick={onClose}>
                <X size={20} />
              </IconButton>
            ) : null}
          </header>
        )}
        <div className="scroll-y min-h-0 flex-1 px-4 py-4">{children}</div>
        {footer ? (
          <footer className="border-line flex flex-wrap justify-end gap-2 border-t px-4 py-3">
            {footer}
          </footer>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
