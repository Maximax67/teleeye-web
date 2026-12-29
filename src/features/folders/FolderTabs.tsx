import { useEffect, useRef, type KeyboardEvent } from 'react';
import type { FolderDto } from '@/api';
import { cn } from '@/lib/cn';
import { useLongPress } from '@/lib/hooks/gestures';
import { UnreadBadge } from '@/ui/Badge';

export interface TabMenuRequest {
  x: number;
  y: number;
  returnTo: HTMLElement;
}

interface TabProps {
  id: number | null;
  name: string;
  /** chats with unread messages */
  count: number;
  selected: boolean;
  onSelect: (id: number | null) => void;
  onMenu: (id: number | null, at: TabMenuRequest) => void;
}

function Tab({ id, name, count, selected, onSelect, onMenu }: TabProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const press = useLongPress(({ x, y }) => {
    if (ref.current) onMenu(id, { x, y, returnTo: ref.current });
  });

  useEffect(() => {
    if (selected) ref.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [selected]);

  return (
    <button
      ref={ref}
      type="button"
      role="tab"
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      onClick={() => onSelect(id)}
      onContextMenu={(e) => {
        e.preventDefault();
        const box = e.currentTarget.getBoundingClientRect();
        onMenu(id, {
          x: e.clientX || box.left,
          y: e.clientY || box.bottom,
          returnTo: e.currentTarget,
        });
      }}
      {...press}
      className={cn(
        'relative flex h-10 shrink-0 items-center gap-1.5 px-3 text-sm font-semibold transition-colors select-none [-webkit-touch-callout:none] [@media(pointer:coarse)]:h-11',
        selected ? 'text-accent' : 'text-ink-muted hover:text-ink',
      )}
    >
      <span className="max-w-36 truncate">{name}</span>
      <UnreadBadge count={count} muted={!selected} />
      {selected ? (
        <span
          aria-hidden
          className="bg-accent absolute inset-x-2 bottom-0 h-[3px] rounded-t-full"
        />
      ) : null}
    </button>
  );
}

/** "All" plus one tab per folder, above the chat list. */
export function FolderTabs({
  folders,
  selected,
  badges,
  onSelect,
  onMenu,
}: {
  folders: readonly FolderDto[];
  selected: number | null;
  badges: { all: number; folders: ReadonlyMap<number, number> };
  onSelect: (id: number | null) => void;
  onMenu: (id: number | null, at: TabMenuRequest) => void;
}) {
  // arrow keys move between the tabs, as tab lists do
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const ids = [null, ...folders.map((f) => f.id)];
    const at = Math.max(0, ids.indexOf(selected));
    const next = (at + (e.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length;
    e.preventDefault();
    onSelect(ids[next] ?? null);
    e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label="Chat folders"
      onKeyDown={onKeyDown}
      className="no-scrollbar border-line flex shrink-0 overflow-x-auto border-b px-1.5"
    >
      <Tab
        id={null}
        name="All"
        count={badges.all}
        selected={selected === null}
        onSelect={onSelect}
        onMenu={onMenu}
      />
      {folders.map((folder) => (
        <Tab
          key={folder.id}
          id={folder.id}
          name={folder.name}
          count={badges.folders.get(folder.id) ?? 0}
          selected={selected === folder.id}
          onSelect={onSelect}
          onMenu={onMenu}
        />
      ))}
    </div>
  );
}
