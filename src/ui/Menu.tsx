import { useCallback, useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useOutsidePress } from '@/lib/hooks';

export interface MenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** renders a check mark (checkbox item) */
  checked?: boolean;
  /** do not close the menu after selecting (multi-select filters) */
  keepOpen?: boolean;
}
export type MenuEntry =
  MenuItem | { separator: true; key: string } | { heading: string; key: string };

export type MenuAnchor =
  | { type: 'element'; el: HTMLElement; align?: 'start' | 'end' }
  /** `returnTo`: what gets the focus back when the menu is closed with Esc */
  | { type: 'point'; x: number; y: number; returnTo?: HTMLElement };

const MARGIN = 8;

/** Popover menu anchored to an element or a point (context menu); keyboard navigable. */
export function Menu({
  anchor,
  entries,
  onClose,
  label,
}: {
  anchor: MenuAnchor | null;
  entries: MenuEntry[];
  onClose: () => void;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const open = anchor !== null;
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useOutsidePress(
    () => [ref.current, anchor?.type === 'element' ? anchor.el : null],
    onClose,
    open,
  );

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !anchor) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left: number;
    let top: number;
    if (anchor.type === 'point') {
      left = anchor.x;
      top = anchor.y;
    } else {
      const r = anchor.el.getBoundingClientRect();
      left = (anchor.align ?? 'end') === 'end' ? r.right - w : r.left;
      top = r.bottom + 4;
      if (top + h > vh - MARGIN && r.top - 4 - h > MARGIN) top = r.top - 4 - h;
    }
    left = Math.max(MARGIN, Math.min(left, vw - w - MARGIN));
    top = Math.max(MARGIN, Math.min(top, vh - h - MARGIN));
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.opacity = '1';
  }, [anchor, entries.length]);

  useEffect(() => {
    if (!open) return;
    const el = ref.current;
    el?.querySelector<HTMLElement>('[role^="menuitem"]:not([disabled])')?.focus({
      preventScroll: true,
    });
    const close = () => onCloseRef.current();
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, [open]);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const el = ref.current;
      if (!el) return;
      const items = [...el.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])')];
      const i = items.indexOf(document.activeElement as HTMLElement);
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        if (anchor?.type === 'element') anchor.el.focus();
        else anchor?.returnTo?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(i + 1) % items.length]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(i - 1 + items.length) % items.length]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0]?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1]?.focus();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        onCloseRef.current();
      }
    },
    [anchor],
  );

  if (!anchor) return null;
  return createPortal(
    <div
      ref={ref}
      id={id}
      role="menu"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="anim-pop bg-elevated border-line shadow-pop fixed z-[70] max-h-[70dvh] max-w-[min(20rem,calc(100vw-16px))] min-w-48 overflow-y-auto rounded-xl border py-1 opacity-0"
      style={{ left: 0, top: 0 }}
    >
      {entries.map((entry) => {
        if ('separator' in entry)
          return <div key={entry.key} role="separator" className="bg-line my-1 h-px" />;
        if ('heading' in entry) {
          return (
            <div
              key={entry.key}
              className="text-ink-subtle px-3 pt-2 pb-1 text-xs font-semibold tracking-wide uppercase"
            >
              {entry.heading}
            </div>
          );
        }
        return (
          <button
            key={entry.key}
            type="button"
            role={entry.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}
            aria-checked={entry.checked}
            disabled={entry.disabled}
            onClick={() => {
              entry.onSelect();
              if (!entry.keepOpen) onClose();
            }}
            className={cn(
              'hover:bg-subtle focus-visible:bg-subtle flex min-h-10 w-full items-center gap-3 px-3 py-2 text-left text-sm outline-none disabled:opacity-40 [@media(pointer:coarse)]:min-h-12',
              entry.danger && 'text-danger',
            )}
          >
            <span className="grid w-5 shrink-0 place-items-center">
              {entry.checked ? <Check size={16} className="text-accent" /> : entry.icon}
            </span>
            <span className="min-w-0 flex-1 truncate">{entry.label}</span>
          </button>
        );
      })}
    </div>,
    document.body,
  );
}
