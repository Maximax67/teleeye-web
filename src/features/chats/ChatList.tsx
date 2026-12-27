import { useEffect, useMemo, useState } from 'react';
import { Inbox, RotateCw, Search, Settings, X } from 'lucide-react';
import type { ChatDto } from '@/api';
import { useDebounced, useInView } from '@/lib/hooks';
import { navigate } from '@/lib/router';
import { useBots } from '@/stores/bots';
import { useChats } from '@/stores/chats';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { IconButton } from '@/ui/IconButton';
import { Skeleton, Spinner } from '@/ui/Spinner';
import { BotFilter } from './BotFilter';
import { ChatRow } from './ChatRow';

function RowSkeleton() {
  return (
    <div className="flex items-center gap-3 px-3 py-2.5" aria-hidden>
      <Skeleton className="size-[52px] shrink-0 rounded-full" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-3.5 w-2/5" />
        <Skeleton className="h-3 w-4/5" />
      </div>
    </div>
  );
}

function Sentinel({
  onVisible,
  loading,
  depend,
}: {
  onVisible: () => void;
  loading: boolean;
  depend: number;
}) {
  const [ref, inView] = useInView<HTMLDivElement>({ rootMargin: '500px', once: false });
  useEffect(() => {
    if (inView) onVisible();
    // re-check after each page: the sentinel may still be inside the margin
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView, depend]);
  return (
    <div ref={ref} className="grid h-12 place-items-center">
      {loading ? <Spinner size={18} className="text-ink-subtle" /> : null}
    </div>
  );
}

/** The chat list column: title bar, search, bot filter and the (infinitely scrolling) chats. */
export function ChatList({
  selectedChatId,
  className,
}: {
  selectedChatId: number | null;
  className?: string;
}) {
  const status = useChats((s) => s.status);
  const error = useChats((s) => s.error);
  const ids = useChats((s) => s.ids);
  const byId = useChats((s) => s.byId);
  const loadingMore = useChats((s) => s.loadingMore);
  const page = useChats((s) => s.page);
  const pages = useChats((s) => s.pages);
  const search = useChats((s) => s.search);
  const bots = useBots((s) => s.bots);
  const botsStatus = useBots((s) => s.status);
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query.trim(), 300);

  useEffect(() => {
    void useChats.getState().runSearch(debounced);
  }, [debounced]);

  const searching = debounced.length > 0 || query.trim().length > 0;
  const visible = useMemo<ChatDto[]>(() => {
    const source = debounced ? search.ids : ids;
    return source.map((id) => byId[id]).filter((c): c is ChatDto => !!c);
  }, [debounced, search.ids, ids, byId]);

  const loading = debounced
    ? search.status === 'loading'
    : status === 'loading' && ids.length === 0;
  const failed = debounced ? search.status === 'error' : status === 'error' && ids.length === 0;
  const errorText = debounced ? search.error : error;
  const hasMore = debounced ? search.page < search.pages : page < pages;

  return (
    <div className={`bg-canvas flex h-full min-h-0 flex-col ${className ?? ''}`}>
      <header className="pt-safe shrink-0 px-3 pb-2">
        <div className="flex min-h-14 items-center gap-1">
          <h1 className="flex-1 pl-1 text-xl font-bold tracking-tight">TeleEye</h1>
          <BotFilter />
          <IconButton label="Settings" onClick={() => navigate('#/settings')}>
            <Settings size={20} />
          </IconButton>
        </div>
        <label className="bg-subtle focus-within:ring-accent/50 relative flex h-10 items-center gap-2 rounded-full px-3 ring-1 ring-transparent transition-shadow focus-within:ring-2 [@media(pointer:coarse)]:h-11">
          <Search size={17} className="text-ink-subtle shrink-0" aria-hidden />
          <input
            id="chat-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery('');
            }}
            placeholder="Search chats"
            aria-label="Search chats"
            autoComplete="off"
            enterKeyHint="search"
            className="placeholder:text-ink-subtle min-w-0 flex-1 bg-transparent text-[0.9375rem] outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery('')}
              className="text-ink-subtle hover:text-ink -mr-1 grid size-7 place-items-center rounded-full"
            >
              <X size={16} />
            </button>
          ) : null}
        </label>
      </header>

      <div className="scroll-y min-h-0 flex-1" data-testid="chat-list">
        {loading ? Array.from({ length: 9 }, (_, i) => <RowSkeleton key={i} />) : null}
        {failed ? (
          <EmptyState
            icon={<RotateCw size={24} />}
            title="Could not load chats"
            action={
              <Button
                variant="primary"
                onClick={() =>
                  debounced
                    ? void useChats.getState().runSearch(debounced)
                    : void useChats
                        .getState()
                        .loadFirst()
                        .catch(() => undefined)
                }
              >
                Try again
              </Button>
            }
          >
            {errorText}
          </EmptyState>
        ) : null}
        {!loading && !failed && visible.length === 0 ? (
          searching ? (
            <EmptyState icon={<Search size={24} />} title="Nothing found">
              No chat matches “{debounced || query.trim()}”.
            </EmptyState>
          ) : botsStatus === 'ready' && bots.length === 0 ? (
            <EmptyState
              icon={<Inbox size={26} />}
              title="Connect your first bot"
              action={
                <Button variant="primary" onClick={() => navigate('#/settings/bots')}>
                  Add a bot
                </Button>
              }
            >
              Chats appear here once a connected bot receives its first message. Add a bot token in
              Settings, then add the bot to a chat.
            </EmptyState>
          ) : (
            <EmptyState icon={<Inbox size={26} />} title="No chats yet">
              Write to a connected bot or add it to a group. Chats show up as soon as the bot
              receives something.
            </EmptyState>
          )
        ) : null}
        <ul role="list" className="m-0 list-none p-0">
          {visible.map((chat) => (
            <li key={chat.id}>
              <ChatRow chat={chat} selected={chat.id === selectedChatId} />
            </li>
          ))}
        </ul>
        {visible.length > 0 && hasMore ? (
          <Sentinel
            loading={debounced ? search.loadingMore : loadingMore}
            depend={visible.length}
            onVisible={() =>
              void (debounced
                ? useChats.getState().searchMore()
                : useChats
                    .getState()
                    .loadMore()
                    .catch(() => undefined))
            }
          />
        ) : null}
      </div>
    </div>
  );
}
