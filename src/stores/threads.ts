import { useMemo } from 'react';
import { create } from 'zustand';
import { errorMessage, getApi, type ThreadDto } from '@/api';
import type { Message, MessageLike } from '@/botapi';
import { registerReset } from '@/lib/reset';
import { foldTopicMeta, GENERAL_TOPIC_ID, topicDisplayName, type TopicMeta } from '@/lib/topics';
import { botsParam } from './bots';

export interface ThreadsEntry {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  isForum: boolean;
  items: ThreadDto[];
  /** root message id → replies (non-forum chats); keeps its identity while the numbers stay equal */
  replyCounts: ReadonlyMap<number, number>;
  loadedAt: number;
}

const NO_COUNTS: ReadonlyMap<number, number> = new Map();

function countsOf(
  items: readonly ThreadDto[],
  prev: ReadonlyMap<number, number> | undefined,
): ReadonlyMap<number, number> {
  const next = new Map<number, number>();
  for (const t of items) if (t.kind === 'reply') next.set(t.thread_id, t.message_count);
  if (prev && prev.size === next.size && [...next].every(([k, v]) => prev.get(k) === v))
    return prev;
  return next;
}

interface ThreadsState {
  byChat: Record<number, ThreadsEntry>;
  /** Topic metadata derived on the client from the messages it has seen. */
  derived: Record<number, Record<number, TopicMeta>>;
  load: (chatId: number, opts?: { signal?: AbortSignal }) => Promise<void>;
  noteMessages: (chatId: number, messages: readonly MessageLike[]) => void;
  applyUnread: (chatId: number, threadId: number, unread: number) => void;
  markAllRead: (chatId: number) => void;
  reset: () => void;
}

const TOPIC_FIELDS = [
  'forum_topic_created',
  'forum_topic_edited',
  'forum_topic_closed',
  'forum_topic_reopened',
  'general_forum_topic_hidden',
  'general_forum_topic_unhidden',
] as const;

function carriesTopicInfo(m: MessageLike): boolean {
  if (m.reply_to_message?.forum_topic_created) return true;
  return TOPIC_FIELDS.some((f) => m[f] != null);
}

let generation = 0;

export const useThreads = create<ThreadsState>()((set, get) => ({
  byChat: {},
  derived: {},

  async load(chatId, opts) {
    const gen = generation;
    const prev = get().byChat[chatId];
    if (!prev) {
      set((s) => ({
        byChat: {
          ...s.byChat,
          [chatId]: {
            status: 'loading',
            error: null,
            isForum: false,
            items: [],
            replyCounts: NO_COUNTS,
            loadedAt: 0,
          },
        },
      }));
    }
    try {
      const res = await getApi().chats.threads(chatId, botsParam(), opts?.signal);
      if (gen !== generation) return;
      const before = get().byChat[chatId];
      // identical answer (the common case for a 15 s poll): keep the entry so nothing re-renders
      const unchanged =
        before?.status === 'ready' &&
        before.isForum === res.is_forum &&
        JSON.stringify(before.items) === JSON.stringify(res.items);
      if (!unchanged) {
        set((s) => ({
          byChat: {
            ...s.byChat,
            [chatId]: {
              status: 'ready',
              error: null,
              isForum: res.is_forum,
              items: res.items,
              replyCounts: countsOf(res.items, before?.replyCounts),
              loadedAt: Date.now(),
            },
          },
        }));
      }
      get().noteMessages(
        chatId,
        res.items.flatMap((t) => [t.last_message, t.root_message].filter((m): m is Message => !!m)),
      );
    } catch (e) {
      if (gen !== generation) return;
      const cur = get().byChat[chatId];
      // keep showing what we have; only an empty entry becomes an error state
      if (!cur || cur.status !== 'ready') {
        set((s) => ({
          byChat: {
            ...s.byChat,
            [chatId]: {
              status: 'error',
              error: errorMessage(e),
              isForum: cur?.isForum ?? false,
              items: cur?.items ?? [],
              replyCounts: cur?.replyCounts ?? NO_COUNTS,
              loadedAt: 0,
            },
          },
        }));
      }
      throw e;
    }
  },

  noteMessages(chatId, messages) {
    if (!messages.some(carriesTopicInfo)) return;
    const prev = get().derived[chatId] ?? {};
    const work = new Map<number, TopicMeta>(
      Object.entries(prev).map(([k, v]) => [Number(k), { ...v }]),
    );
    foldTopicMeta(work, messages);
    let changed = false;
    const next: Record<number, TopicMeta> = {};
    for (const [id, meta] of work) {
      const old = prev[id];
      if (old && JSON.stringify(old) === JSON.stringify(meta)) next[id] = old;
      else {
        next[id] = meta;
        changed = true;
      }
    }
    if (changed) set((s) => ({ derived: { ...s.derived, [chatId]: next } }));
  },

  applyUnread(chatId, threadId, unread) {
    const entry = get().byChat[chatId];
    if (!entry) return;
    const items = entry.items.map((t) =>
      t.thread_id === threadId ? { ...t, unread_count: unread } : t,
    );
    set((s) => ({ byChat: { ...s.byChat, [chatId]: { ...entry, items } } }));
  },

  markAllRead(chatId) {
    const entry = get().byChat[chatId];
    if (!entry || !entry.items.some((t) => t.unread_count > 0)) return;
    const items = entry.items.map((t) => (t.unread_count > 0 ? { ...t, unread_count: 0 } : t));
    set((s) => ({ byChat: { ...s.byChat, [chatId]: { ...entry, items } } }));
  },

  reset() {
    generation += 1;
    set({ byChat: {}, derived: {} });
  },
}));

registerReset(() => useThreads.getState().reset());

export interface TopicView {
  id: number;
  name: string;
  /** false when only the "Topic N" placeholder is known */
  hasName: boolean;
  isGeneral: boolean;
  iconColor: number | null;
  iconEmojiId: string | null;
  closed: boolean;
  hidden: boolean;
  lastMessage: Message | null;
  messageCount: number;
  unread: number;
}

/** Server data + client-side derivation (server names win when present). */
export function buildTopicViews(
  entry: ThreadsEntry | undefined,
  derived: Record<number, TopicMeta> | undefined,
): TopicView[] {
  const views = new Map<number, TopicView>();
  for (const t of entry?.items ?? []) {
    if (t.kind !== 'topic') continue;
    const meta = derived?.[t.thread_id];
    const name = topicDisplayName(t.thread_id, t.name, meta);
    views.set(t.thread_id, {
      id: t.thread_id,
      name,
      // Telegram names the first topic "General" unless someone renamed it, so that one is never unknown
      hasName: t.thread_id === GENERAL_TOPIC_ID || !!(t.name?.trim() || meta?.name),
      isGeneral: t.thread_id === GENERAL_TOPIC_ID,
      iconColor: t.icon_color ?? meta?.iconColor ?? null,
      iconEmojiId: t.icon_custom_emoji_id ?? meta?.iconCustomEmojiId ?? null,
      closed: t.is_closed ?? meta?.closed ?? false,
      hidden: t.is_hidden ?? meta?.hidden ?? false,
      lastMessage: t.last_message ?? null,
      messageCount: t.message_count,
      unread: t.unread_count,
    });
  }
  if (entry && !views.has(GENERAL_TOPIC_ID) && entry.isForum) {
    views.set(GENERAL_TOPIC_ID, {
      id: GENERAL_TOPIC_ID,
      name: 'General',
      hasName: true,
      isGeneral: true,
      iconColor: null,
      iconEmojiId: null,
      closed: false,
      hidden: false,
      lastMessage: null,
      messageCount: 0,
      unread: 0,
    });
  }
  return [...views.values()].sort((a, b) => {
    if (a.isGeneral !== b.isGeneral) return a.isGeneral ? -1 : 1;
    return (b.lastMessage?.date ?? 0) - (a.lastMessage?.date ?? 0) || b.id - a.id;
  });
}

export function useTopics(chatId: number | null): {
  status: ThreadsEntry['status'] | 'idle';
  error: string | null;
  isForum: boolean;
  topics: TopicView[];
} {
  const entry = useThreads((s) => (chatId == null ? undefined : s.byChat[chatId]));
  const derived = useThreads((s) => (chatId == null ? undefined : s.derived[chatId]));
  const topics = useMemo(() => buildTopicViews(entry, derived), [entry, derived]);
  return {
    status: entry?.status ?? 'idle',
    error: entry?.error ?? null,
    isForum: entry?.isForum ?? false,
    topics,
  };
}

/** Name of one topic (message headers, chat list previews). */
export function useTopicView(chatId: number | null, topicId: number | null): TopicView | null {
  const { topics } = useTopics(chatId);
  return useMemo(
    () => (topicId == null ? null : (topics.find((t) => t.id === topicId) ?? null)),
    [topics, topicId],
  );
}

/** root message id → number of replies (non-forum chats). */
export function useReplyCounts(chatId: number | null): ReadonlyMap<number, number> {
  return (
    useThreads((s) => (chatId == null ? undefined : s.byChat[chatId]?.replyCounts)) ?? NO_COUNTS
  );
}
