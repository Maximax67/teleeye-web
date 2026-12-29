import { useRef } from 'react';
import { Archive } from 'lucide-react';
import { useLongPress } from '@/lib/hooks/gestures';
import { plural } from '@/lib/format';
import { UnreadBadge } from '@/ui/Badge';
import type { RowMenuRequest } from './ChatRow';

/** The way into the archive, above the chats. */
export function ArchiveRow({
  count,
  unread,
  onOpen,
  onMenu,
}: {
  count: number;
  /** archived chats with unread messages */
  unread: number;
  onOpen: () => void;
  onMenu: (at: RowMenuRequest) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const press = useLongPress(({ x, y }) => {
    if (ref.current) onMenu({ x, y, returnTo: ref.current });
  });
  return (
    <button
      ref={ref}
      type="button"
      onClick={onOpen}
      onContextMenu={(e) => {
        e.preventDefault();
        const box = e.currentTarget.getBoundingClientRect();
        onMenu({
          x: e.clientX || box.left + 72,
          y: e.clientY || box.top + box.height / 2,
          returnTo: e.currentTarget,
        });
      }}
      {...press}
      className="tap hover:bg-subtle active:bg-subtle focus-visible:bg-subtle flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors outline-none select-none [-webkit-touch-callout:none]"
    >
      <span className="bg-ink-subtle/20 text-ink-muted grid size-[52px] shrink-0 place-items-center rounded-full">
        <Archive size={24} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.9375rem] font-semibold">Archived chats</span>
        <span className="text-ink-muted block truncate text-sm">{plural(count, 'chat')}</span>
      </span>
      <UnreadBadge count={unread} muted />
    </button>
  );
}
