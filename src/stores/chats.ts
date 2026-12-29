import { create } from 'zustand';
import {
  ApiError,
  errorMessage,
  getApi,
  type ChatDto,
  type ChatsPage,
  type ListChatsQuery,
  type MarkReadResult,
  type ReadPointer,
} from '@/api';
import { registerReset } from '@/lib/reset';
import { botsParam } from './bots';

export const CHATS_PAGE_SIZE = 50;

/** What the order of the list depends on. */
export type ChatRank = Pick<ChatDto, 'id' | 'pinned_at' | 'last_message'>;

export function chatLastDate(c: ChatRank): number {
  return c.last_message?.date ?? 0;
}

/**
 * Pinned chats first (latest pin on top), then newest activity; ties broken by id so the order is
 * total and stable. Same order as the server's list.
 */
export function compareChats(a: ChatRank, b: ChatRank): number {
  return (
    (b.pinned_at ?? 0) - (a.pinned_at ?? 0) || chatLastDate(b) - chatLastDate(a) || b.id - a.id
  );
}

export function chatTitle(
  c: Pick<ChatDto, 'id' | 'type' | 'title' | 'first_name' | 'last_name' | 'username'>,
): string {
  const title = c.title?.trim();
  if (title) return title;
  const person = [c.first_name, c.last_name].filter(Boolean).join(' ').trim();
  if (person) return person;
  if (c.username) return `@${c.username}`;
  return `Chat ${c.id}`;
}

export function unreadOf(c: ChatDto | undefined | null): number {
  return Math.max(0, c?.unread_count ?? 0);
}

export function pointerFor(c: ChatDto | undefined | null, threadId: number): number | null {
  const p = c?.read_messages?.find((r) => r.message_thread_id === threadId);
  return p ? p.message_id : null;
}

function sameChat(a: ChatDto, b: ChatDto): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

interface ChatIndex {
  byId: Record<number, ChatDto>;
  ids: number[];
}

/**
 * How far a list has been read: the last chat of its pages. Chats ranking below it may be known
 * (from search, a folder, a sync) but are not listed yet, or the list would have holes that fill up
 * while the user scrolls. null: the whole list has been read. undefined: nothing yet.
 */
export type Horizon = ChatRank | null | undefined;

export function extendHorizon(current: Horizon, res: ChatsPage): Horizon {
  if (res.page >= res.pages) return null;
  const last = res.items[res.items.length - 1];
  if (current === null || !last) return current;
  return !current || compareChats(last, current) > 0 ? last : current;
}

export function aboveHorizon(chat: ChatRank, horizon: Horizon): boolean {
  return !horizon || compareChats(chat, horizon) <= 0;
}

/** Which local state of a chat must survive an incoming server copy. */
export interface KeepLocal {
  read?: (id: number) => boolean;
  prefs?: (id: number) => boolean;
}

/**
 * Merges server chats into the index. Unchanged chats keep their object identity (no re-render).
 * `keep` protects local changes the server copy may not know about yet.
 */
export function mergeChats(
  index: ChatIndex,
  items: readonly ChatDto[],
  keep: KeepLocal = {},
): ChatIndex & { changed: boolean } {
  let byId = index.byId;
  let changed = false;
  let orderChanged = false;
  for (const raw of items) {
    const prev = byId[raw.id];
    let next = raw;
    if (prev && keep.read?.(raw.id)) {
      next = { ...next, unread_count: prev.unread_count, read_messages: prev.read_messages };
    }
    if (prev && keep.prefs?.(raw.id)) {
      next = { ...next, pinned_at: prev.pinned_at, is_archived: prev.is_archived };
    }
    if (prev && sameChat(prev, next)) continue;
    if (byId === index.byId) byId = { ...byId };
    byId[raw.id] = next;
    changed = true;
    if (!prev || movesChat(prev, next)) orderChanged = true;
  }
  if (!changed) return { byId: index.byId, ids: index.ids, changed: false };
  let ids = index.ids;
  const known = new Set(ids);
  const fresh = items.filter((c) => !known.has(c.id));
  if (fresh.length || orderChanged) {
    ids = sortIds([...new Set([...ids, ...fresh.map((c) => c.id)])], byId);
  }
  return { byId, ids, changed };
}

function movesChat(a: ChatDto, b: ChatDto): boolean {
  return chatLastDate(a) !== chatLastDate(b) || (a.pinned_at ?? null) !== (b.pinned_at ?? null);
}

function sortIds(ids: number[], byId: Record<number, ChatDto>): number[] {
  return ids.sort((a, b) => compareChats(byId[a] as ChatDto, byId[b] as ChatDto));
}

export const stamp = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Remembers local changes so that an answer requested before them cannot undo them: a sync that
 * started earlier, or one that overtakes the request still on its way.
 */
function createGuard() {
  const pending = new Map<number, number>();
  const appliedAt = new Map<number, number>();
  return {
    /** A change is on its way to the server. Call the result once it has answered (or failed). */
    hold(id: number): () => void {
      pending.set(id, (pending.get(id) ?? 0) + 1);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        const left = (pending.get(id) ?? 1) - 1;
        if (left > 0) pending.set(id, left);
        else pending.delete(id);
        appliedAt.set(id, stamp());
      };
    },
    /** A change the server has already confirmed. */
    touch(id: number): void {
      appliedAt.set(id, stamp());
    },
    pending: (id: number) => pending.has(id),
    /** True when an answer requested at `since` may be older than what is shown. */
    blocks: (id: number, since: number) => pending.has(id) || (appliedAt.get(id) ?? 0) > since,
    clear(): void {
      pending.clear();
      appliedAt.clear();
    },
  };
}

export const readGuard = createGuard();
export const prefGuard = createGuard();

const keepSince = (since: number): KeepLocal => ({
  read: (id) => readGuard.blocks(id, since),
  prefs: (id) => prefGuard.blocks(id, since),
});

/** Lists other than the main one. Each pages on its own; the chats themselves live in `byId`. */
export type ViewKey = 'archive' | `folder:${number}`;

export interface ViewState {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  page: number;
  pages: number;
  loadingMore: boolean;
  /** chats left the list since it was read: read the last page again before the next one */
  shifted: boolean;
  horizon: Horizon;
}

export function viewQuery(key: ViewKey): Pick<ListChatsQuery, 'archived' | 'folderId'> {
  return key === 'archive' ? { archived: true } : { folderId: Number(key.slice(7)) };
}

/**
 * The page(s) to request for "load more". Offset paging skips chats when earlier ones leave the
 * list, so after such a change the last page is read once more first.
 */
async function nextPages(
  page: number,
  pages: number,
  shifted: boolean,
  fetch: (page: number) => Promise<ChatsPage>,
): Promise<ChatsPage[]> {
  const out: ChatsPage[] = [];
  if (shifted && page > 0) out.push(await fetch(page));
  if (page < (out[0]?.pages ?? pages)) out.push(await fetch(page + 1));
  return out;
}

export interface SearchState {
  query: string;
  status: 'idle' | 'loading' | 'ready' | 'error';
  ids: number[];
  page: number;
  pages: number;
  error: string | null;
  loadingMore: boolean;
}

const emptySearch = (): SearchState => ({
  query: '',
  status: 'idle',
  ids: [],
  page: 0,
  pages: 0,
  error: null,
  loadingMore: false,
});

interface ChatsState extends ChatIndex {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  page: number;
  pages: number;
  total: number;
  loadingMore: boolean;
  serverTime: number | null;
  syncSupported: boolean;
  /** see ViewState.shifted and Horizon; these two describe the main list */
  shifted: boolean;
  horizon: Horizon;
  /** chat ids that were requested directly and do not exist / are not accessible */
  missing: Record<number, string>;
  search: SearchState;
  views: Partial<Record<ViewKey, ViewState>>;
  /** grows with every reset: lists on screen load again */
  epoch: number;

  loadFirst: () => Promise<void>;
  loadMore: () => Promise<void>;
  refresh: () => Promise<void>;
  sync: () => Promise<void>;
  fetchChat: (chatId: number) => Promise<ChatDto | null>;
  runSearch: (query: string) => Promise<void>;
  searchMore: () => Promise<void>;
  /** (Re)reads the first page of the archive or of a folder. Failures end up in the view state. */
  loadView: (key: ViewKey) => Promise<void>;
  loadMoreView: (key: ViewKey) => Promise<void>;
  dropView: (key: ViewKey) => void;
  markShifted: () => void;
  upsert: (items: readonly ChatDto[]) => void;
  /** Optimistic local changes. */
  patch: (changes: readonly (readonly [number, Partial<ChatDto>])[]) => void;
  applyRead: (chatId: number, result: MarkReadResult) => void;
  reset: () => void;
}

let generation = 0;
let inflightSync: Promise<void> | null = null;

function initial() {
  return {
    byId: {} as Record<number, ChatDto>,
    ids: [] as number[],
    status: 'idle' as const,
    error: null as string | null,
    page: 0,
    pages: 0,
    total: 0,
    loadingMore: false,
    serverTime: null as number | null,
    syncSupported: true,
    shifted: false,
    horizon: undefined as Horizon,
    missing: {} as Record<number, string>,
    search: emptySearch(),
    views: {} as Partial<Record<ViewKey, ViewState>>,
    epoch: generation,
  };
}

/** One page of the main list, which leaves archived chats out. */
function listMain(page: number): Promise<ChatsPage> {
  return getApi().chats.list({
    page,
    size: CHATS_PAGE_SIZE,
    bots: botsParam(),
    archived: false,
  });
}

export const useChats = create<ChatsState>()((set, get) => ({
  ...initial(),

  async loadFirst() {
    const gen = generation;
    const startedAt = stamp();
    set({ status: get().ids.length ? get().status : 'loading', error: null });
    try {
      const page = await listMain(1);
      if (gen !== generation) return;
      const merged = mergeChats(get(), page.items, keepSince(startedAt));
      set({
        byId: merged.byId,
        ids: merged.ids,
        status: 'ready',
        error: null,
        page: Math.max(get().page, 1),
        pages: page.pages,
        total: page.total,
        horizon: extendHorizon(get().horizon, page),
      });
    } catch (e) {
      if (gen !== generation) return;
      set({ status: get().ids.length ? 'ready' : 'error', error: errorMessage(e) });
      throw e;
    }
  },

  async loadMore() {
    const { loadingMore, page, pages, status, shifted } = get();
    if (loadingMore || status !== 'ready' || (page >= pages && !shifted)) return;
    const gen = generation;
    const startedAt = stamp();
    set({ loadingMore: true, shifted: false });
    try {
      for (const res of await nextPages(page, pages, shifted, listMain)) {
        if (gen !== generation) return;
        const merged = mergeChats(get(), res.items, keepSince(startedAt));
        set({
          byId: merged.byId,
          ids: merged.ids,
          page: Math.max(get().page, res.page),
          pages: res.pages,
          total: res.total,
          horizon: extendHorizon(get().horizon, res),
        });
      }
    } catch (e) {
      if (gen === generation && shifted) set({ shifted: true });
      throw e;
    } finally {
      if (gen === generation) set({ loadingMore: false });
    }
  },

  async refresh() {
    const gen = generation;
    const startedAt = stamp();
    const res = await listMain(1);
    if (gen !== generation) return;
    const merged = mergeChats(get(), res.items, keepSince(startedAt));
    set({
      byId: merged.byId,
      ids: merged.ids,
      status: 'ready',
      error: null,
      pages: Math.max(res.pages, get().page),
      total: res.total,
      horizon: extendHorizon(get().horizon, res),
    });
  },

  sync() {
    if (inflightSync) return inflightSync;
    const gen = generation;
    const startedAt = stamp();
    const run = async () => {
      const { serverTime, syncSupported } = get();
      if (!syncSupported) return get().refresh();
      try {
        const since = serverTime == null ? null : serverTime - 15;
        const res = await getApi().chats.sync(since, botsParam());
        if (gen !== generation) return;
        if (res.truncated) {
          await get().refresh();
          if (gen !== generation) return;
        }
        const merged = mergeChats(get(), res.items, keepSince(startedAt));
        set({
          byId: merged.byId,
          ids: merged.ids,
          serverTime: res.server_time,
          status: 'ready',
          error: null,
        });
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) {
          // an older API without /chats/sync: poll the first page instead
          set({ syncSupported: false });
          return get().refresh();
        }
        throw e;
      }
    };
    inflightSync = run().finally(() => {
      inflightSync = null;
    });
    return inflightSync;
  },

  async fetchChat(chatId) {
    const known = get().byId[chatId];
    if (known) return known;
    try {
      const chat = await getApi().chats.get(chatId, botsParam());
      get().upsert([chat]);
      set((s) => {
        if (!(chatId in s.missing)) return s;
        const { [chatId]: _drop, ...rest } = s.missing;
        return { missing: rest };
      });
      return chat;
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 403)) {
        set((s) => ({ missing: { ...s.missing, [chatId]: e.detail } }));
        return null;
      }
      throw e;
    }
  },

  async runSearch(query) {
    const q = query.trim();
    if (!q) {
      set({ search: emptySearch() });
      return;
    }
    const gen = generation;
    const startedAt = stamp();
    set({ search: { ...emptySearch(), query: q, status: 'loading' } });
    try {
      const res = await getApi().chats.list({
        page: 1,
        size: CHATS_PAGE_SIZE,
        bots: botsParam(),
        search: q,
      });
      if (gen !== generation || get().search.query !== q) return;
      const merged = mergeChats(get(), res.items, keepSince(startedAt));
      set({
        byId: merged.byId,
        ids: merged.ids,
        search: {
          query: q,
          status: 'ready',
          ids: res.items.map((c) => c.id),
          page: res.page,
          pages: res.pages,
          error: null,
          loadingMore: false,
        },
      });
    } catch (e) {
      if (gen !== generation || get().search.query !== q) return;
      set({ search: { ...get().search, status: 'error', error: errorMessage(e) } });
    }
  },

  async searchMore() {
    const { search } = get();
    if (search.status !== 'ready' || search.loadingMore || search.page >= search.pages) return;
    const gen = generation;
    const startedAt = stamp();
    const q = search.query;
    set({ search: { ...search, loadingMore: true } });
    try {
      const res = await getApi().chats.list({
        page: search.page + 1,
        size: CHATS_PAGE_SIZE,
        bots: botsParam(),
        search: q,
      });
      if (gen !== generation || get().search.query !== q) return;
      const merged = mergeChats(get(), res.items, keepSince(startedAt));
      const cur = get().search;
      set({
        byId: merged.byId,
        ids: merged.ids,
        search: {
          ...cur,
          ids: [...new Set([...cur.ids, ...res.items.map((c) => c.id)])],
          page: res.page,
          pages: res.pages,
          loadingMore: false,
        },
      });
    } catch {
      if (get().search.query === q) set({ search: { ...get().search, loadingMore: false } });
    }
  },

  async loadView(key) {
    const gen = generation;
    const startedAt = stamp();
    const before = get().views[key];
    const put = (view: ViewState) => set((s) => ({ views: { ...s.views, [key]: view } }));
    if (!before || before.status === 'error') {
      put({
        status: 'loading',
        error: null,
        page: 0,
        pages: 0,
        loadingMore: false,
        shifted: false,
        horizon: undefined,
      });
    }
    try {
      const res = await getApi().chats.list({
        page: 1,
        size: CHATS_PAGE_SIZE,
        bots: botsParam(),
        ...viewQuery(key),
      });
      const view = get().views[key];
      if (gen !== generation || !view) return;
      const merged = mergeChats(get(), res.items, keepSince(startedAt));
      set({ byId: merged.byId, ids: merged.ids });
      put({
        ...view,
        status: 'ready',
        error: null,
        page: Math.max(view.page, 1),
        pages: res.pages,
        horizon: extendHorizon(view.horizon, res),
      });
    } catch (e) {
      const view = get().views[key];
      if (gen !== generation || !view) return;
      put({
        ...view,
        status: view.status === 'ready' ? 'ready' : 'error',
        error: errorMessage(e),
      });
    }
  },

  async loadMoreView(key) {
    const view = get().views[key];
    if (!view || view.status !== 'ready' || view.loadingMore) return;
    if (view.page >= view.pages && !view.shifted) return;
    const gen = generation;
    const startedAt = stamp();
    const patchView = (change: Partial<ViewState>) =>
      set((s) => {
        const cur = s.views[key];
        return cur ? { views: { ...s.views, [key]: { ...cur, ...change } } } : s;
      });
    patchView({ loadingMore: true, shifted: false });
    try {
      const results = await nextPages(view.page, view.pages, view.shifted, (page) =>
        getApi().chats.list({
          page,
          size: CHATS_PAGE_SIZE,
          bots: botsParam(),
          ...viewQuery(key),
        }),
      );
      if (gen !== generation) return;
      let horizon = view.horizon;
      for (const res of results) {
        const merged = mergeChats(get(), res.items, keepSince(startedAt));
        set({ byId: merged.byId, ids: merged.ids });
        horizon = extendHorizon(horizon, res);
        patchView({ page: Math.max(view.page, res.page), pages: res.pages, horizon });
      }
    } catch {
      if (gen === generation) patchView({ shifted: view.shifted });
    } finally {
      if (gen === generation) patchView({ loadingMore: false });
    }
  },

  dropView(key) {
    set((s) => {
      const { [key]: _drop, ...views } = s.views;
      return { views };
    });
  },

  markShifted() {
    set((s) => {
      const views: ChatsState['views'] = {};
      for (const [key, view] of Object.entries(s.views) as [ViewKey, ViewState][]) {
        views[key] = { ...view, shifted: true };
      }
      return { shifted: true, views };
    });
  },

  upsert(items) {
    const merged = mergeChats(get(), items, {
      read: readGuard.pending,
      prefs: prefGuard.pending,
    });
    if (merged.changed) set({ byId: merged.byId, ids: merged.ids });
  },

  patch(changes) {
    const { byId, ids } = get();
    const next = { ...byId };
    let changed = false;
    let moved = false;
    for (const [id, change] of changes) {
      const chat = next[id];
      if (!chat) continue;
      const updated = { ...chat, ...change };
      next[id] = updated;
      changed = true;
      if (movesChat(chat, updated)) moved = true;
    }
    if (changed) set({ byId: next, ids: moved ? sortIds([...ids], next) : ids });
  },

  applyRead(chatId, result) {
    const chat = get().byId[chatId];
    if (!chat) return;
    readGuard.touch(chatId);
    const pointers: ReadPointer[] = [...(chat.read_messages ?? [])];
    const i = pointers.findIndex((p) => p.message_thread_id === result.message_thread_id);
    const entry = { message_thread_id: result.message_thread_id, message_id: result.message_id };
    if (i === -1) pointers.push(entry);
    else if ((pointers[i] as ReadPointer).message_id < entry.message_id) pointers[i] = entry;
    const next: ChatDto = {
      ...chat,
      read_messages: pointers,
      unread_count: result.chat_unread_count,
    };
    set({ byId: { ...get().byId, [chatId]: next } });
  },

  reset() {
    generation += 1;
    inflightSync = null;
    readGuard.clear();
    prefGuard.clear();
    set(initial());
  },
}));

registerReset(() => useChats.getState().reset());
