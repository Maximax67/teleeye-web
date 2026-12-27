import { create } from 'zustand';
import {
  ApiError,
  errorMessage,
  getApi,
  type ChatDto,
  type MarkReadResult,
  type ReadPointer,
} from '@/api';
import { registerReset } from '@/lib/reset';
import { botsParam } from './bots';

export const CHATS_PAGE_SIZE = 50;

export function chatLastDate(c: ChatDto): number {
  return c.last_message?.date ?? 0;
}

/** Newest activity first; ties broken by id so the order is total and stable. */
export function compareChats(a: ChatDto, b: ChatDto): number {
  return chatLastDate(b) - chatLastDate(a) || b.id - a.id;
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
 * Merges server chats into the index. Unchanged chats keep their object identity (no re-render).
 * `keepReadState(id)` protects read state that a newer local mark-read already updated.
 */
export function mergeChats(
  index: ChatIndex,
  items: readonly ChatDto[],
  keepReadState?: (id: number) => boolean,
): ChatIndex & { changed: boolean } {
  let byId = index.byId;
  let changed = false;
  let idsChanged = false;
  for (const raw of items) {
    const prev = byId[raw.id];
    let next = raw;
    if (prev && keepReadState?.(raw.id)) {
      next = { ...raw, unread_count: prev.unread_count, read_messages: prev.read_messages };
    }
    if (prev && sameChat(prev, next)) continue;
    if (byId === index.byId) byId = { ...byId };
    byId[raw.id] = next;
    changed = true;
    if (!prev || chatLastDate(prev) !== chatLastDate(next)) idsChanged = true;
  }
  if (!changed) return { byId: index.byId, ids: index.ids, changed: false };
  let ids = index.ids;
  const known = new Set(ids);
  const fresh = items.filter((c) => !known.has(c.id));
  if (fresh.length || idsChanged) {
    ids = [...new Set([...ids, ...fresh.map((c) => c.id)])];
    ids.sort((a, b) => compareChats(byId[a] as ChatDto, byId[b] as ChatDto));
  }
  return { byId, ids, changed };
}

// read state written locally (mark-read) must not be overwritten by a sync that started earlier
const readAppliedAt = new Map<number, number>();
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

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
  /** chat ids that were requested directly and do not exist / are not accessible */
  missing: Record<number, string>;
  search: SearchState;

  loadFirst: () => Promise<void>;
  loadMore: () => Promise<void>;
  refresh: () => Promise<void>;
  sync: () => Promise<void>;
  fetchChat: (chatId: number) => Promise<ChatDto | null>;
  runSearch: (query: string) => Promise<void>;
  searchMore: () => Promise<void>;
  upsert: (items: readonly ChatDto[]) => void;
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
    missing: {} as Record<number, string>,
    search: emptySearch(),
  };
}

export const useChats = create<ChatsState>()((set, get) => ({
  ...initial(),

  async loadFirst() {
    const gen = generation;
    set({ status: get().ids.length ? get().status : 'loading', error: null });
    try {
      const page = await getApi().chats.list({ page: 1, size: CHATS_PAGE_SIZE, bots: botsParam() });
      if (gen !== generation) return;
      const merged = mergeChats(get(), page.items);
      set({
        byId: merged.byId,
        ids: merged.ids,
        status: 'ready',
        error: null,
        page: Math.max(get().page, 1),
        pages: page.pages,
        total: page.total,
      });
    } catch (e) {
      if (gen !== generation) return;
      set({ status: get().ids.length ? 'ready' : 'error', error: errorMessage(e) });
      throw e;
    }
  },

  async loadMore() {
    const { loadingMore, page, pages, status } = get();
    if (loadingMore || status !== 'ready' || page >= pages) return;
    const gen = generation;
    set({ loadingMore: true });
    try {
      const res = await getApi().chats.list({
        page: page + 1,
        size: CHATS_PAGE_SIZE,
        bots: botsParam(),
      });
      if (gen !== generation) return;
      const merged = mergeChats(get(), res.items);
      set({
        byId: merged.byId,
        ids: merged.ids,
        page: res.page,
        pages: res.pages,
        total: res.total,
      });
    } finally {
      if (gen === generation) set({ loadingMore: false });
    }
  },

  async refresh() {
    const gen = generation;
    const res = await getApi().chats.list({ page: 1, size: CHATS_PAGE_SIZE, bots: botsParam() });
    if (gen !== generation) return;
    const merged = mergeChats(get(), res.items);
    set({
      byId: merged.byId,
      ids: merged.ids,
      status: 'ready',
      error: null,
      pages: Math.max(res.pages, get().page),
      total: res.total,
    });
  },

  sync() {
    if (inflightSync) return inflightSync;
    const gen = generation;
    const startedAt = now();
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
        const merged = mergeChats(
          get(),
          res.items,
          (id) => (readAppliedAt.get(id) ?? 0) > startedAt,
        );
        set({
          byId: merged.byId,
          ids: merged.ids,
          serverTime: res.server_time,
          status: 'ready',
          error: null,
          total: Math.max(get().total, merged.ids.length),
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
    set({ search: { ...emptySearch(), query: q, status: 'loading' } });
    try {
      const res = await getApi().chats.list({
        page: 1,
        size: CHATS_PAGE_SIZE,
        bots: botsParam(),
        search: q,
      });
      if (gen !== generation || get().search.query !== q) return;
      const merged = mergeChats(get(), res.items);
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
      const merged = mergeChats(get(), res.items);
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

  upsert(items) {
    const merged = mergeChats(get(), items);
    if (merged.changed) set({ byId: merged.byId, ids: merged.ids });
  },

  applyRead(chatId, result) {
    const chat = get().byId[chatId];
    if (!chat) return;
    readAppliedAt.set(chatId, now());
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
    readAppliedAt.clear();
    set(initial());
  },
}));

registerReset(() => useChats.getState().reset());
