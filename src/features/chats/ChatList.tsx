import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowLeftToLine,
  ArrowRightToLine,
  CheckCheck,
  Folder,
  Inbox,
  MoreVertical,
  Pencil,
  RotateCw,
  Search,
  Settings,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { errorMessage, type ChatDto, type FolderDto } from '@/api';
import { useDebounced, useInView, useLayoutMode } from '@/lib/hooks';
import { goBack, navigate, useRoute } from '@/lib/router';
import { useBots } from '@/stores/bots';
import { chatTitle, useChats, type ViewKey } from '@/stores/chats';
import {
  chatsInView,
  listView,
  unreadBadges,
  unreadChatIds,
  useOrganizer,
} from '@/stores/organizer';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { IconButton } from '@/ui/IconButton';
import { Menu, type MenuAnchor, type MenuEntry } from '@/ui/Menu';
import { Skeleton, Spinner } from '@/ui/Spinner';
import { toast } from '@/ui/toastStore';
import { useMenu } from '@/ui/useMenu';
import { FolderEditorDialog } from '../folders/FolderEditorDialog';
import { FolderPickerDialog } from '../folders/FolderPickerDialog';
import { FolderTabs, type TabMenuRequest } from '../folders/FolderTabs';
import { ConfirmDialog } from '../settings/parts';
import { ArchiveRow } from './ArchiveRow';
import { BotFilter } from './BotFilter';
import { chatMenuEntries, markAsRead } from './chatActions';
import { ChatRow, type RowMenuRequest } from './ChatRow';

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

/** The list on screen: the chats loaded for it, its paging and how to load more. */
function useVisibleList(searchText: string) {
  const byId = useChats((s) => s.byId);
  const ids = useChats((s) => s.ids);
  const status = useChats((s) => s.status);
  const error = useChats((s) => s.error);
  const page = useChats((s) => s.page);
  const pages = useChats((s) => s.pages);
  const shifted = useChats((s) => s.shifted);
  const loadingMore = useChats((s) => s.loadingMore);
  const mainHorizon = useChats((s) => s.horizon);
  const search = useChats((s) => s.search);
  const views = useChats((s) => s.views);
  const epoch = useChats((s) => s.epoch);
  const screen = useOrganizer((s) => s.screen);
  const folderId = useOrganizer((s) => s.folderId);
  const folders = useOrganizer((s) => s.folders);

  const view = listView(screen, folders, folderId);
  const viewKey: ViewKey | null = view === 'all' ? null : view;
  const folder = folders.find((f) => `folder:${f.id}` === view) ?? null;
  const horizon = viewKey ? views[viewKey]?.horizon : mainHorizon;
  // a folder is read again when its chats change (edited here or on another device)
  const members = folder ? folder.chat_ids.join(',') : '';

  useEffect(() => {
    if (viewKey) void useChats.getState().loadView(viewKey);
  }, [viewKey, members, epoch]);

  const chats = useMemo<ChatDto[]>(
    () =>
      searchText
        ? search.ids.map((id) => byId[id]).filter((c): c is ChatDto => !!c)
        : chatsInView(ids, byId, view, folders, horizon),
    [searchText, search.ids, byId, ids, view, folders, horizon],
  );

  const common = { view, folder, chats };
  if (searchText) {
    return {
      ...common,
      loading: search.status === 'loading',
      failed: search.status === 'error',
      error: search.error,
      hasMore: search.page < search.pages,
      loadingMore: search.loadingMore,
      loadMore: () => void useChats.getState().searchMore(),
      retry: () => void useChats.getState().runSearch(searchText),
    };
  }
  if (viewKey) {
    const state = views[viewKey];
    const empty = chats.length === 0;
    return {
      ...common,
      loading: empty && (!state || state.status === 'loading'),
      failed: empty && state?.status === 'error',
      error: state?.error ?? null,
      hasMore: !!state && state.status === 'ready' && (state.page < state.pages || state.shifted),
      loadingMore: !!state?.loadingMore,
      loadMore: () => void useChats.getState().loadMoreView(viewKey),
      retry: () => void useChats.getState().loadView(viewKey),
    };
  }
  return {
    ...common,
    loading: (status === 'loading' || status === 'idle') && ids.length === 0,
    failed: status === 'error' && ids.length === 0,
    error,
    hasMore: status === 'ready' && (page < pages || shifted),
    loadingMore,
    loadMore: () =>
      void useChats
        .getState()
        .loadMore()
        .catch(() => undefined),
    retry: () =>
      void useChats
        .getState()
        .loadFirst()
        .catch(() => undefined),
  };
}

/**
 * Where each list was scrolled to. Kept outside the component: on a phone the column is unmounted
 * while a chat is open.
 */
const scrollPositions = new Map<string, number>();

interface RowMenu {
  chatId: number;
  anchor: MenuAnchor;
}

interface TabMenu {
  folderId: number | null;
  anchor: MenuAnchor;
}

const moveFolder = (id: number, delta: number) =>
  void useOrganizer
    .getState()
    .moveFolder(id, delta)
    .catch((e: unknown) => toast.error(errorMessage(e, 'Could not move the folder')));

/**
 * The chat list column: title bar, search, bot filter, folder tabs, the archive and the
 * (infinitely scrolling) chats, each with a context menu.
 */
export function ChatList({
  selectedChatId,
  className,
}: {
  selectedChatId: number | null;
  className?: string;
}) {
  const layout = useLayoutMode();
  const route = useRoute();
  const bots = useBots((s) => s.bots);
  const botsStatus = useBots((s) => s.status);
  const byId = useChats((s) => s.byId);
  const ids = useChats((s) => s.ids);
  const screen = useOrganizer((s) => s.screen);
  const supported = useOrganizer((s) => s.supported);
  const folders = useOrganizer((s) => s.folders);
  const unread = useOrganizer((s) => s.unread);
  const archivedCount = useOrganizer((s) => s.archivedCount);
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query.trim(), 300);
  const list = useVisibleList(debounced);
  const { view, folder, chats } = list;

  const [rowMenu, setRowMenu] = useState<RowMenu | null>(null);
  const [tabMenu, setTabMenu] = useState<TabMenu | null>(null);
  const [archiveMenu, setArchiveMenu] = useState<MenuAnchor | null>(null);
  const headerMenu = useMenu();
  const [pickerFor, setPickerFor] = useState<number | null>(null);
  const [editing, setEditing] = useState<{ folderId: number | null } | null>(null);
  const [deleting, setDeleting] = useState<FolderDto | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    void useChats.getState().runSearch(debounced);
  }, [debounced]);

  const searching = debounced.length > 0 || query.trim().length > 0;
  const archive = screen === 'archive';

  // every folder and the archive keep their own scroll position; a new search starts at the top
  const epoch = useChats((s) => s.epoch);
  const listKey = `${epoch}:${debounced ? `search:${debounced}` : view}`;
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = scrollPositions.get(listKey) ?? 0;
  }, [listKey]);
  const badges = useMemo(() => unreadBadges(byId, unread, folders), [byId, unread, folders]);
  const loadedArchived = useMemo(
    () => ids.reduce((n, id) => n + (byId[id]?.is_archived ? 1 : 0), 0),
    [ids, byId],
  );
  const archived = Math.max(archivedCount, loadedArchived);
  const showArchiveRow = supported && view === 'all' && !searching && archived > 0;
  const showTabs = supported && !archive && !searching && folders.length > 0;

  const openArchive = () => {
    // on a phone the archive is a screen of its own, so the back button leaves it
    if (layout === 'phone') navigate('#/archive');
    else useOrganizer.getState().setScreen('archive');
  };
  const closeArchive = () => {
    useOrganizer.getState().setScreen('main');
    if (route.name === 'archive') goBack('#/');
  };

  const openRowMenu = useCallback((chatId: number, at: RowMenuRequest) => {
    setRowMenu({ chatId, anchor: { type: 'point', ...at } });
  }, []);
  const openTabMenu = (folderId: number | null, at: TabMenuRequest) => {
    setTabMenu({ folderId, anchor: { type: 'point', ...at } });
  };

  const menuChat = rowMenu ? byId[rowMenu.chatId] : undefined;
  const rowEntries = menuChat
    ? chatMenuEntries(menuChat, { folder, onAddToFolder: setPickerFor })
    : [];

  const readAll = (scope: 'all' | 'archive'): MenuEntry => ({
    key: 'read',
    label: 'Mark all as read',
    icon: <CheckCheck size={16} />,
    disabled: unreadChatIds(scope, byId, unread).length === 0,
    onSelect: () => markAsRead(unreadChatIds(scope, byId, unread)),
  });

  const tabEntries = (folderId: number | null): MenuEntry[] => {
    const index = folders.findIndex((f) => f.id === folderId);
    const target = folders[index];
    if (!target) {
      return [
        readAll('all'),
        {
          key: 'manage',
          label: 'Edit folders',
          icon: <Settings2 size={16} />,
          onSelect: () => navigate('#/settings/folders'),
        },
      ];
    }
    const entries: MenuEntry[] = [
      {
        key: 'edit',
        label: 'Edit folder',
        icon: <Pencil size={16} />,
        onSelect: () => setEditing({ folderId: target.id }),
      },
      {
        key: 'read',
        label: 'Mark all as read',
        icon: <CheckCheck size={16} />,
        disabled: target.chat_ids.length === 0,
        onSelect: () => markAsRead(target.chat_ids),
      },
    ];
    if (index > 0) {
      entries.push({
        key: 'left',
        label: 'Move left',
        icon: <ArrowLeftToLine size={16} />,
        onSelect: () => moveFolder(target.id, -1),
      });
    }
    if (index < folders.length - 1) {
      entries.push({
        key: 'right',
        label: 'Move right',
        icon: <ArrowRightToLine size={16} />,
        onSelect: () => moveFolder(target.id, 1),
      });
    }
    entries.push({
      key: 'delete',
      label: 'Delete folder',
      icon: <Trash2 size={16} />,
      danger: true,
      onSelect: () => setDeleting(target),
    });
    return entries;
  };

  const deleteFolder = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await useOrganizer.getState().removeFolder(deleting.id);
      setDeleting(null);
    } catch (e) {
      toast.error(errorMessage(e, 'Could not delete the folder'));
    } finally {
      setDeleteBusy(false);
    }
  };

  const empty = () => {
    if (searching) {
      return (
        <EmptyState icon={<Search size={24} />} title="Nothing found">
          No chat matches “{debounced || query.trim()}”.
        </EmptyState>
      );
    }
    if (view === 'archive') {
      return (
        <EmptyState icon={<Archive size={24} />} title="No archived chats">
          Right-click a chat, or press and hold it, to archive it.
        </EmptyState>
      );
    }
    if (folder) {
      return (
        <EmptyState
          icon={<Folder size={24} />}
          title="This folder is empty"
          action={
            <Button variant="primary" onClick={() => setEditing({ folderId: folder.id })}>
              Add chats
            </Button>
          }
        />
      );
    }
    // everything is archived: the row above says so
    if (archived > 0) return null;
    if (botsStatus === 'ready' && bots.length === 0) {
      return (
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
      );
    }
    return (
      <EmptyState icon={<Inbox size={26} />} title="No chats yet">
        Write to a connected bot or add it to a group. Chats show up as soon as the bot receives
        something.
      </EmptyState>
    );
  };

  return (
    <div className={`bg-canvas flex h-full min-h-0 flex-col ${className ?? ''}`}>
      <header className="pt-safe shrink-0 px-3 pb-2">
        {archive ? (
          <div className="flex min-h-14 items-center gap-1">
            <IconButton label="Back to all chats" onClick={closeArchive} className="-ml-1.5">
              <ArrowLeft size={22} />
            </IconButton>
            <h1 className="min-w-0 flex-1 truncate pl-1 text-lg font-semibold">Archived chats</h1>
            <IconButton label="Archive actions" onClick={headerMenu.openFrom}>
              <MoreVertical size={20} />
            </IconButton>
          </div>
        ) : (
          <div className="flex min-h-14 items-center gap-1">
            <h1 className="flex-1 pl-1 text-xl font-bold tracking-tight">TeleEye</h1>
            <BotFilter />
            <IconButton label="Settings" onClick={() => navigate('#/settings')}>
              <Settings size={20} />
            </IconButton>
          </div>
        )}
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

      {showTabs ? (
        <FolderTabs
          folders={folders}
          selected={folder?.id ?? null}
          badges={badges}
          onSelect={(id) => useOrganizer.getState().selectFolder(id)}
          onMenu={openTabMenu}
        />
      ) : null}

      <div
        ref={scroller}
        onScroll={(e) => {
          // while a search is typed the list is changing under the finger: keep what was saved
          if (!searching) scrollPositions.set(listKey, e.currentTarget.scrollTop);
        }}
        className="scroll-y min-h-0 flex-1"
        data-testid="chat-list"
      >
        {showArchiveRow ? (
          <ArchiveRow
            count={archived}
            unread={badges.archive}
            onOpen={openArchive}
            onMenu={(at) => setArchiveMenu({ type: 'point', ...at })}
          />
        ) : null}
        {list.loading ? Array.from({ length: 9 }, (_, i) => <RowSkeleton key={i} />) : null}
        {list.failed ? (
          <EmptyState
            icon={<RotateCw size={24} />}
            title="Could not load chats"
            action={
              <Button variant="primary" onClick={list.retry}>
                Try again
              </Button>
            }
          >
            {list.error}
          </EmptyState>
        ) : null}
        {!list.loading && !list.failed && !list.hasMore && chats.length === 0 ? empty() : null}
        <ul role="list" className="m-0 list-none p-0">
          {chats.map((chat) => (
            <li key={chat.id}>
              <ChatRow
                chat={chat}
                selected={chat.id === selectedChatId}
                markArchived={view !== 'archive' || searching}
                onMenu={supported ? openRowMenu : undefined}
              />
            </li>
          ))}
        </ul>
        {!list.loading && !list.failed && list.hasMore ? (
          <Sentinel
            key={listKey}
            loading={list.loadingMore}
            depend={chats.length}
            onVisible={list.loadMore}
          />
        ) : null}
      </div>

      <Menu
        anchor={menuChat && rowMenu ? rowMenu.anchor : null}
        entries={rowEntries}
        onClose={() => setRowMenu(null)}
        label={menuChat ? `Actions for ${chatTitle(menuChat)}` : 'Chat actions'}
      />
      <Menu
        anchor={tabMenu?.anchor ?? null}
        entries={tabMenu ? tabEntries(tabMenu.folderId) : []}
        onClose={() => setTabMenu(null)}
        label="Folder actions"
      />
      <Menu
        anchor={archiveMenu}
        entries={[readAll('archive')]}
        onClose={() => setArchiveMenu(null)}
        label="Archive actions"
      />
      <Menu
        anchor={headerMenu.anchor}
        entries={[readAll('archive')]}
        onClose={headerMenu.close}
        label="Archive actions"
      />
      {pickerFor != null ? (
        <FolderPickerDialog chatId={pickerFor} onClose={() => setPickerFor(null)} />
      ) : null}
      {editing ? (
        <FolderEditorDialog folderId={editing.folderId} onClose={() => setEditing(null)} />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title="Delete folder?"
          confirmLabel="Delete"
          busy={deleteBusy}
          onConfirm={() => void deleteFolder()}
          onClose={() => setDeleting(null)}
        >
          “{deleting.name}” goes away. Its chats stay in your list.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
