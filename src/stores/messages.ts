import { useMemo } from 'react';
import { create } from 'zustand';
import {
  ApiError,
  errorMessage,
  getApi,
  isAbortError,
  type ChatDto,
  type MessagesPage,
  type SendMessageBody,
} from '@/api';
import type { Chat as BotApiChat, Message, Message as ApiMessage } from '@/botapi';
import { isOutgoingMessage } from '@/lib/own';
import { registerReset } from '@/lib/reset';
import { messageKey, scopeKey, scopeThreadId, type Scope } from '@/lib/scope';
import { GENERAL_TOPIC_ID } from '@/lib/topics';
import { botsParam, useBots } from './bots';
import { pointerFor, unreadOf, useChats } from './chats';
import { useSettings } from './settings';
import { useThreads } from './threads';
import {
  appendNewer,
  containsId,
  insertAtLiveEdge,
  mergeNewest,
  prependOlder,
  trimWindow,
  windowFromPage,
  WINDOW_MAX,
  type IdWindow,
} from './windows';

export const PAGE_LIMIT = 50;
export const TAIL_LIMIT = 200;
const MAX_SCOPES = 10;

/** One-shot instruction for the view: where to put the scroll position after (re)loading a window. */
export type ViewPlan =
  | { seq: number; type: 'bottom' }
  | { seq: number; type: 'divider' }
  | { seq: number; type: 'message'; id: number; highlight: boolean };

export interface MsgWindow extends IdWindow {
  chatId: number;
  epoch: number;
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  loadingOlder: boolean;
  loadingNewer: boolean;
  olderError: string | null;
  newerError: string | null;
  plan: ViewPlan | null;
  /** read pointer of the scope when it was opened; the "new messages" divider sits after it */
  openPointer: number | null;
  /** unread count when opened (0 when unknown / none) */
  openUnread: number;
  atBottom: boolean;
  touched: number;
}

export interface SendInput {
  text: string;
  botId?: number | null;
  replyTo?: Message | null;
  parseMode?: 'HTML' | 'MarkdownV2' | null;
  disableLinkPreview?: boolean;
}

export interface PendingMessage {
  tempId: number;
  message: Message;
  status: 'sending' | 'failed';
  error: string | null;
  body: SendMessageBody;
}

interface MessagesState {
  cache: Record<string, Message>;
  windows: Record<string, MsgWindow>;
  pending: Record<string, PendingMessage[]>;

  open: (scope: Scope, opts?: { focus?: number | null }) => Promise<void>;
  loadOlder: (scope: Scope) => Promise<void>;
  loadNewer: (scope: Scope) => Promise<void>;
  pollTail: (scope: Scope, signal?: AbortSignal) => Promise<void>;
  refreshNewest: (scope: Scope, signal?: AbortSignal) => Promise<void>;
  jumpTo: (scope: Scope, id: number) => Promise<void>;
  jumpToLatest: (scope: Scope) => Promise<void>;
  consumePlan: (scope: Scope, seq: number) => void;
  setAtBottom: (scope: Scope, atBottom: boolean) => void;
  send: (scope: Scope, input: SendInput) => Promise<void>;
  retrySend: (scope: Scope, tempId: number) => Promise<void>;
  discardPending: (scope: Scope, tempId: number) => void;
  reset: () => void;
}

// ---- module state ---------------------------------------------------------------------------------
let generation = 0;
let epochCounter = 0;
let planSeq = 0;
let tempSeq = 0;
const controllers = new Map<string, AbortController>();
const sendChains = new Map<string, Promise<void>>();

function newController(key: string): AbortController {
  controllers.get(key)?.abort();
  const c = new AbortController();
  controllers.set(key, c);
  return c;
}

function sameMessage(a: Message, b: Message): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/** Replaces changed messages in the cache (edits, late `bot_ids`); returns the same object when nothing changed. */
export function ingestMessages(
  cache: Record<string, Message>,
  chatId: number,
  items: readonly Message[],
): Record<string, Message> {
  let next = cache;
  for (const m of items) {
    const key = messageKey(chatId, m.message_id);
    const prev = cache[key];
    if (prev && sameMessage(prev, m)) continue;
    if (next === cache) next = { ...cache };
    next[key] = m;
  }
  return next;
}

function emptyWindow(chatId: number, patch: Partial<MsgWindow> = {}): MsgWindow {
  return {
    chatId,
    ids: [],
    hasOlder: false,
    hasNewer: false,
    epoch: ++epochCounter,
    status: 'loading',
    error: null,
    loadingOlder: false,
    loadingNewer: false,
    olderError: null,
    newerError: null,
    plan: null,
    openPointer: null,
    openUnread: 0,
    atBottom: true,
    touched: Date.now(),
    ...patch,
  };
}

function fetchPage(
  scope: Scope,
  q: { before?: number; after?: number; around?: number; limit?: number },
  signal?: AbortSignal,
): Promise<MessagesPage> {
  return getApi().chats.messages(
    scope.chatId,
    {
      bots: botsParam(),
      message_thread_id: scopeThreadId(scope),
      limit: q.limit ?? PAGE_LIMIT,
      before_id: q.before,
      after_id: q.after,
      around_id: q.around,
    },
    signal,
  );
}

/** Which read pointer / unread count applies to a scope (undefined unread = unknown). */
export function readInfoFor(
  scope: Scope,
  chat: ChatDto | undefined,
): { pointer: number | null; unread: number | null } {
  if (!chat) return { pointer: null, unread: null };
  if (chat.is_forum) {
    if (scope.thread?.kind !== 'topic') return { pointer: null, unread: null };
    const t = useThreads
      .getState()
      .byChat[scope.chatId]?.items.find((x) => x.thread_id === scope.thread?.id);
    return {
      pointer: pointerFor(chat, scope.thread.id),
      unread: t ? t.unread_count : null,
    };
  }
  if (scope.thread) return { pointer: null, unread: null }; // reply threads have no read state
  return { pointer: pointerFor(chat, 1), unread: unreadOf(chat) };
}

export const useMessages = create<MessagesState>()((set, get) => {
  const patchWindow = (key: string, fn: (w: MsgWindow) => MsgWindow | null, guard?: number) => {
    const w = get().windows[key];
    if (!w || (guard !== undefined && w.epoch !== guard)) return;
    const next = fn(w);
    if (next && next !== w) set({ windows: { ...get().windows, [key]: next } });
  };

  const ingest = (chatId: number, items: readonly Message[]) => {
    const cache = ingestMessages(get().cache, chatId, items);
    if (cache !== get().cache) set({ cache });
    useThreads.getState().noteMessages(chatId, items);
  };

  const touch = (key: string, chatId: number) => {
    const windows = get().windows;
    const w = windows[key];
    if (w) set({ windows: { ...windows, [key]: { ...w, touched: Date.now() } } });
    else set({ windows: { ...windows, [key]: emptyWindow(chatId) } });
  };

  /** Drops the least recently used windows (and the messages only they referenced). */
  const gc = (currentKey: string) => {
    const { windows, pending, cache } = get();
    const keys = Object.keys(windows);
    if (keys.length <= MAX_SCOPES) return;
    const keep = keys
      .filter((k) => k !== currentKey)
      .sort((a, b) => (windows[b]?.touched ?? 0) - (windows[a]?.touched ?? 0))
      .slice(0, MAX_SCOPES - 1);
    keep.push(currentKey);
    const nextWindows: Record<string, MsgWindow> = {};
    const referenced = new Set<string>();
    for (const k of keep) {
      const w = windows[k];
      if (!w) continue;
      nextWindows[k] = w;
      for (const id of w.ids) referenced.add(messageKey(w.chatId, id));
    }
    const nextCache: Record<string, Message> = {};
    for (const k of referenced) {
      const m = cache[k];
      if (m) nextCache[k] = m;
    }
    const nextPending: Record<string, PendingMessage[]> = {};
    for (const [k, list] of Object.entries(pending))
      if (nextWindows[k] || list.length) nextPending[k] = list;
    set({ windows: nextWindows, cache: nextCache, pending: nextPending });
  };

  const replaceWindow = (
    scope: Scope,
    page: MessagesPage,
    patch: Partial<MsgWindow>,
  ): MsgWindow => {
    const key = scopeKey(scope);
    ingest(scope.chatId, page.items);
    const base = windowFromPage(
      page.items.map((m) => m.message_id),
      page.has_more_older,
      page.has_more_newer,
    );
    const w = emptyWindow(scope.chatId, {
      ...trimWindow(base, page.has_more_newer ? 'oldest' : 'newest'),
      status: 'ready',
      ...patch,
    });
    set({ windows: { ...get().windows, [key]: w } });
    return w;
  };

  return {
    cache: {},
    windows: {},
    pending: {},

    async open(scope, opts) {
      const gen = generation;
      const key = scopeKey(scope);
      const ctrl = newController(key);
      const chat = useChats.getState().byId[scope.chatId];
      const { pointer, unread } = readInfoFor(scope, chat);
      const existing = get().windows[key];

      if (opts?.focus != null) {
        touch(key, scope.chatId);
        await get().jumpTo(scope, opts.focus);
        gc(key);
        return;
      }

      // Returning to a conversation we were reading at the live edge with nothing new: keep the
      // window, catch up through the tail poll.
      if (existing && existing.status === 'ready' && !existing.hasNewer && unread === 0) {
        set({
          windows: {
            ...get().windows,
            [key]: {
              ...existing,
              touched: Date.now(),
              openPointer: pointer,
              openUnread: 0,
              plan: { seq: ++planSeq, type: 'bottom' },
              error: null,
            },
          },
        });
        gc(key);
        void get().pollTail(scope);
        return;
      }

      if (!existing) set({ windows: { ...get().windows, [key]: emptyWindow(scope.chatId) } });
      else
        patchWindow(key, (w) => ({
          ...w,
          touched: Date.now(),
          error: null,
          status: w.ids.length ? w.status : 'loading',
        }));

      const aroundPointer = pointer != null && (unread == null || unread > 0);
      try {
        const page = await fetchPage(
          scope,
          aroundPointer ? { around: pointer as number } : {},
          ctrl.signal,
        );
        if (gen !== generation) return;
        // an unread divider only exists when there are messages after the pointer that are not ours
        const mine = new Set(useBots.getState().bots.map((b) => b.id));
        const unreadInPage =
          pointer == null
            ? 0
            : page.items.filter(
                (m) => m.message_id > pointer && !isOutgoingMessage(m, mine, chat?.bot_ids),
              ).length;
        // unknown unread count (threads not loaded yet): fall back to what the page shows
        const openUnread = unread == null ? unreadInPage : unread;
        const toDivider = aroundPointer && openUnread > 0 && unreadInPage > 0;
        replaceWindow(scope, page, {
          openPointer: pointer,
          openUnread,
          plan: { seq: ++planSeq, type: toDivider ? 'divider' : 'bottom' },
        });
        gc(key);
      } catch (e) {
        if (gen !== generation || isAbortError(e)) return;
        patchWindow(key, (w) => ({
          ...w,
          status: w.ids.length ? 'ready' : 'error',
          error: errorMessage(e),
        }));
      }
    },

    async loadOlder(scope) {
      const key = scopeKey(scope);
      const w = get().windows[key];
      if (!w || w.status !== 'ready' || !w.hasOlder || w.loadingOlder || !w.ids.length) return;
      const gen = generation;
      const epoch = w.epoch;
      patchWindow(key, (x) => ({ ...x, loadingOlder: true, olderError: null }), epoch);
      try {
        const page = await fetchPage(scope, { before: w.ids[0] as number });
        if (gen !== generation) return;
        ingest(scope.chatId, page.items);
        patchWindow(
          key,
          (x) => ({
            ...x,
            ...prependOlder(
              x,
              page.items.map((m) => m.message_id),
              page.has_more_older,
            ),
            loadingOlder: false,
          }),
          epoch,
        );
      } catch (e) {
        if (gen !== generation) return;
        patchWindow(
          key,
          (x) => ({ ...x, loadingOlder: false, olderError: errorMessage(e) }),
          epoch,
        );
      }
    },

    async loadNewer(scope) {
      const key = scopeKey(scope);
      const w = get().windows[key];
      if (!w || w.status !== 'ready' || !w.hasNewer || w.loadingNewer || !w.ids.length) return;
      const gen = generation;
      const epoch = w.epoch;
      patchWindow(key, (x) => ({ ...x, loadingNewer: true, newerError: null }), epoch);
      try {
        const page = await fetchPage(scope, { after: w.ids[w.ids.length - 1] as number });
        if (gen !== generation) return;
        ingest(scope.chatId, page.items);
        patchWindow(
          key,
          (x) => {
            const merged = appendNewer(
              x,
              page.items.map((m) => m.message_id),
              page.has_more_newer,
            );
            const trimmed = trimWindow(merged, 'newest');
            return { ...x, ...trimmed, loadingNewer: false };
          },
          epoch,
        );
      } catch (e) {
        if (gen !== generation) return;
        patchWindow(
          key,
          (x) => ({ ...x, loadingNewer: false, newerError: errorMessage(e) }),
          epoch,
        );
      }
    },

    async pollTail(scope, signal) {
      const key = scopeKey(scope);
      const gen = generation;
      for (let round = 0; round < 10; round += 1) {
        const w = get().windows[key];
        // A window that ends before the newest message is paged by scrolling, not by the poll. In later
        // rounds `hasNewer` is our own doing: the previous page was full and there is more to fetch.
        if (!w || w.status !== 'ready' || w.loadingNewer || (round === 0 && w.hasNewer)) return;
        const epoch = w.epoch;
        const last = w.ids.length ? (w.ids[w.ids.length - 1] as number) : null;
        const page =
          last == null
            ? await fetchPage(scope, { limit: PAGE_LIMIT }, signal)
            : await fetchPage(scope, { after: last, limit: TAIL_LIMIT }, signal);
        if (gen !== generation) return;
        ingest(scope.chatId, page.items);
        const ids = page.items.map((m) => m.message_id);
        let more = false;
        patchWindow(
          key,
          (x) => {
            if (round === 0 && x.hasNewer) return x;
            if (last == null) {
              const merged = mergeNewest(x, ids, page.has_more_older);
              return merged ? { ...x, ...merged } : x;
            }
            if (!ids.length) return x;
            // follow all the way only for a reader at the bottom; otherwise scrolling loads the rest
            more = page.has_more_newer && x.atBottom;
            let merged: IdWindow = appendNewer(x, ids, page.has_more_newer);
            if (merged.ids.length > WINDOW_MAX && x.atBottom) merged = trimWindow(merged, 'newest');
            return { ...x, ...merged };
          },
          epoch,
        );
        if (!more) return;
      }
    },

    async refreshNewest(scope, signal) {
      const key = scopeKey(scope);
      const gen = generation;
      const w = get().windows[key];
      if (!w || w.status !== 'ready' || w.hasNewer) return;
      const epoch = w.epoch;
      const page = await fetchPage(scope, { limit: PAGE_LIMIT }, signal);
      if (gen !== generation) return;
      ingest(scope.chatId, page.items);
      patchWindow(
        key,
        (x) => {
          const merged = mergeNewest(
            x,
            page.items.map((m) => m.message_id),
            page.has_more_older,
          );
          return merged && merged !== x ? { ...x, ...merged } : x;
        },
        epoch,
      );
    },

    async jumpTo(scope, id) {
      const key = scopeKey(scope);
      const gen = generation;
      const w = get().windows[key];
      if (w && w.status === 'ready' && containsId(w, id)) {
        patchWindow(key, (x) => ({
          ...x,
          plan: { seq: ++planSeq, type: 'message', id, highlight: true },
        }));
        return;
      }
      const ctrl = newController(key);
      if (!w) set({ windows: { ...get().windows, [key]: emptyWindow(scope.chatId) } });
      try {
        const page = await fetchPage(scope, { around: id }, ctrl.signal);
        if (gen !== generation) return;
        replaceWindow(scope, page, {
          plan: { seq: ++planSeq, type: 'message', id, highlight: true },
        });
      } catch (e) {
        if (gen !== generation || isAbortError(e)) return;
        patchWindow(key, (x) => ({
          ...x,
          status: x.ids.length ? 'ready' : 'error',
          error: errorMessage(e),
        }));
      }
    },

    async jumpToLatest(scope) {
      const key = scopeKey(scope);
      const gen = generation;
      const w = get().windows[key];
      if (w && w.status === 'ready' && !w.hasNewer) {
        patchWindow(key, (x) => ({ ...x, plan: { seq: ++planSeq, type: 'bottom' } }));
        void get().pollTail(scope);
        return;
      }
      const ctrl = newController(key);
      try {
        const page = await fetchPage(scope, {}, ctrl.signal);
        if (gen !== generation) return;
        replaceWindow(scope, page, {
          openPointer: w?.openPointer ?? null,
          openUnread: 0,
          plan: { seq: ++planSeq, type: 'bottom' },
        });
      } catch (e) {
        if (gen !== generation || isAbortError(e)) return;
        patchWindow(key, (x) => ({ ...x, error: errorMessage(e) }));
      }
    },

    consumePlan(scope, seq) {
      patchWindow(scopeKey(scope), (w) =>
        w.plan && w.plan.seq === seq ? { ...w, plan: null } : w,
      );
    },

    setAtBottom(scope, atBottom) {
      patchWindow(scopeKey(scope), (w) => (w.atBottom === atBottom ? w : { ...w, atBottom }));
    },

    async send(scope, input) {
      // safe mode: the last line of defence behind the hidden message box
      if (useSettings.getState().readOnly) return;
      const key = scopeKey(scope);
      const chat = useChats.getState().byId[scope.chatId];
      if (!chat) return;
      const text = input.text;
      if (!text.trim()) return;

      const botId = input.botId ?? chat.send_bot_ids?.[0] ?? null;
      const bot = botId != null ? useBots.getState().bots.find((b) => b.id === botId) : undefined;
      const tempId = -++tempSeq;
      const forumTopic = chat.is_forum && scope.thread?.kind === 'topic' ? scope.thread.id : null;
      const replyId =
        input.replyTo?.message_id ?? (scope.thread?.kind === 'reply' ? scope.thread.id : null);

      const body: SendMessageBody = {
        text,
        bot_id: botId,
        reply_to_message_id: replyId,
        message_thread_id: forumTopic && forumTopic !== GENERAL_TOPIC_ID ? forumTopic : null,
        parse_mode: input.parseMode ?? null,
        disable_link_preview: input.disableLinkPreview ? true : undefined,
      };

      const chatRef: BotApiChat = { id: scope.chatId, type: chat.type };
      const replyTarget = input.replyTo
        ? ({ ...input.replyTo, chat: chatRef } as unknown as ApiMessage['reply_to_message'])
        : undefined;
      const optimistic: Message = {
        message_id: tempId,
        date: Date.now() / 1000,
        text,
        from: {
          id: bot?.id ?? botId ?? 0,
          is_bot: true,
          first_name: bot?.first_name ?? 'Bot',
          username: bot?.username ?? null,
        },
        message_thread_id: forumTopic ?? (scope.thread?.kind === 'reply' ? scope.thread.id : null),
        is_topic_message: forumTopic != null,
        reply_to_message: replyTarget ?? null,
        bot_ids: botId != null ? [botId] : [],
      };

      const entry: PendingMessage = {
        tempId,
        message: optimistic,
        status: 'sending',
        error: null,
        body,
      };
      set({ pending: { ...get().pending, [key]: [...(get().pending[key] ?? []), entry] } });

      // pending messages render at the live edge only
      const w = get().windows[key];
      if (w?.hasNewer) await get().jumpToLatest(scope);
      await runSend(scope, tempId);
    },

    async retrySend(scope, tempId) {
      const key = scopeKey(scope);
      if (useSettings.getState().readOnly) return;
      const entry = get().pending[key]?.find((p) => p.tempId === tempId);
      if (!entry || entry.status !== 'failed') return;
      updatePending(key, tempId, (p) => ({ ...p, status: 'sending', error: null }));
      await runSend(scope, tempId);
    },

    discardPending(scope, tempId) {
      const key = scopeKey(scope);
      const list = get().pending[key];
      if (!list) return;
      set({ pending: { ...get().pending, [key]: list.filter((p) => p.tempId !== tempId) } });
    },

    reset() {
      generation += 1;
      for (const c of controllers.values()) c.abort();
      controllers.clear();
      sendChains.clear();
      set({ cache: {}, windows: {}, pending: {} });
    },
  };

  function updatePending(key: string, tempId: number, fn: (p: PendingMessage) => PendingMessage) {
    const list = get().pending[key];
    if (!list) return;
    set({
      pending: { ...get().pending, [key]: list.map((p) => (p.tempId === tempId ? fn(p) : p)) },
    });
  }

  /** Sends are serialised per scope so that Telegram receives them in the order typed. */
  function runSend(scope: Scope, tempId: number): Promise<void> {
    const key = scopeKey(scope);
    const prev = sendChains.get(key) ?? Promise.resolve();
    const next = prev.then(() => doSend(scope, tempId));
    sendChains.set(
      key,
      next.catch(() => undefined),
    );
    return next;
  }

  async function doSend(scope: Scope, tempId: number): Promise<void> {
    const key = scopeKey(scope);
    const gen = generation;
    const entry = get().pending[key]?.find((p) => p.tempId === tempId);
    if (!entry) return; // discarded while queued
    try {
      const real = await getApi().chats.send(scope.chatId, entry.body);
      if (gen !== generation) return;
      ingest(scope.chatId, [real]);
      const win = get().windows[key];
      if (win) {
        const next = insertAtLiveEdge(win, real.message_id);
        if (next !== win) set({ windows: { ...get().windows, [key]: { ...win, ...next } } });
      }
      set({
        pending: {
          ...get().pending,
          [key]: (get().pending[key] ?? []).filter((p) => p.tempId !== tempId),
        },
      });
      const chat = useChats.getState().byId[scope.chatId];
      if (chat && (chat.last_message?.message_id ?? 0) < real.message_id) {
        useChats.getState().upsert([{ ...chat, last_message: real }]);
      }
    } catch (e) {
      if (gen !== generation) return;
      const detail =
        e instanceof ApiError && e.isRateLimited
          ? `Too many messages. Try again in ${e.retryAfter ?? 'a few'} seconds.`
          : errorMessage(e, 'Could not send the message');
      updatePending(key, tempId, (p) => ({ ...p, status: 'failed', error: detail }));
    }
  }
});

registerReset(() => useMessages.getState().reset());

// ---- selectors / hooks -------------------------------------------------------------------------------
export function useWindow(scope: Scope | null): MsgWindow | undefined {
  const key = scope ? scopeKey(scope) : null;
  return useMessages((s) => (key ? s.windows[key] : undefined));
}

export function useCachedMessage(chatId: number, id: number): Message | undefined {
  return useMessages((s) => s.cache[messageKey(chatId, id)]);
}

const NO_PENDING: PendingMessage[] = [];
export function usePending(scope: Scope | null): PendingMessage[] {
  const key = scope ? scopeKey(scope) : null;
  return useMessages((s) => (key ? (s.pending[key] ?? NO_PENDING) : NO_PENDING));
}

/** The messages of a window in id order (missing cache entries are skipped, never invented). */
export function useWindowMessages(chatId: number, ids: readonly number[] | undefined): Message[] {
  const cache = useMessages((s) => s.cache);
  return useMemo(() => {
    const out: Message[] = [];
    for (const id of ids ?? []) {
      const m = cache[messageKey(chatId, id)];
      if (m) out.push(m);
    }
    return out;
  }, [cache, chatId, ids]);
}
