import { useEffect } from 'react';
import { createPoller } from '@/lib/poller';
import { scopeKey, type Scope } from '@/lib/scope';
import { useBots } from './bots';
import { useChats } from './chats';
import { useConnection } from './connection';
import { useMessages } from './messages';
import { useOrganizer } from './organizer';
import { useThreads } from './threads';

/**
 * Loads the bots, then keeps the chat list fresh: sync every 5 s, full refresh every 60 s, unread
 * badges every 20 s and folders every 60 s.
 */
export function useChatsLive(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const report = useConnection.getState().report;
    void useBots.getState().load();

    const sync = createPoller({
      name: 'chats-sync',
      intervalMs: 5_000,
      onOutcome: report,
      run: async () => {
        const st = useChats.getState();
        if (st.status === 'idle' || st.status === 'error') await st.loadFirst();
        await useChats.getState().sync();
      },
    });
    const full = createPoller({
      name: 'chats-refresh',
      intervalMs: 60_000,
      runImmediately: false,
      onOutcome: report,
      run: async () => {
        if (useChats.getState().status === 'ready') await useChats.getState().refresh();
      },
    });
    const badges = createPoller({
      name: 'chats-summary',
      intervalMs: 20_000,
      onOutcome: report,
      run: (signal) => useOrganizer.getState().loadSummary(signal),
    });
    const folders = createPoller({
      name: 'folders',
      intervalMs: 60_000,
      onOutcome: report,
      run: (signal) => useOrganizer.getState().loadFolders(signal),
    });
    sync.start();
    full.start();
    folders.start();
    badges.start();
    // after a data reset (bot filter changed) reload immediately instead of waiting for the next tick
    const unsub = useChats.subscribe((s, prev) => {
      if (s.status === 'idle' && prev.status !== 'idle') {
        void useBots.getState().load();
        sync.kick();
        folders.kick();
        badges.kick();
      }
    });
    return () => {
      unsub();
      sync.stop();
      full.stop();
      folders.stop();
      badges.stop();
    };
  }, [enabled]);
}

/** Live updates of one conversation: tail every 3 s, newest page every 15 s (edits, late links). */
export function useConversationLive(scope: Scope | null, enabled = true): void {
  const key = scope ? scopeKey(scope) : null;
  useEffect(() => {
    if (!scope || !enabled) return;
    const report = useConnection.getState().report;
    const tail = createPoller({
      name: `tail-${key}`,
      intervalMs: 3_000,
      runImmediately: false,
      onOutcome: report,
      run: (signal) => useMessages.getState().pollTail(scope, signal),
    });
    const refresh = createPoller({
      name: `refresh-${key}`,
      intervalMs: 15_000,
      runImmediately: false,
      onOutcome: report,
      run: (signal) => useMessages.getState().refreshNewest(scope, signal),
    });
    tail.start();
    refresh.start();
    // the chat sync noticed a newer last message: fetch it without waiting for the 3 s tick
    const unsub = useChats.subscribe((s, prev) => {
      const a = s.byId[scope.chatId]?.last_message?.message_id;
      const b = prev.byId[scope.chatId]?.last_message?.message_id;
      if (a !== b) tail.kick();
    });
    return () => {
      unsub();
      tail.stop();
      refresh.stop();
    };
    // `scope` is derived from `key`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
}

interface ThreadsPoll {
  refs: number;
  stop: () => void;
}
const threadPolls = new Map<number, ThreadsPoll>();

function startThreadsPoll(chatId: number, intervalMs: number): ThreadsPoll {
  const report = useConnection.getState().report;
  const poller = createPoller({
    name: `threads-${chatId}`,
    intervalMs,
    onOutcome: report,
    run: (signal) => useThreads.getState().load(chatId, { signal }),
  });
  poller.start();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const unsub = useChats.subscribe((s, prev) => {
    const a = s.byId[chatId]?.last_message?.message_id;
    const b = prev.byId[chatId]?.last_message?.message_id;
    if (a !== b) {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => poller.kick(), 800);
    }
  });
  // data was reset (bot filter): refetch right away
  const unsubThreads = useThreads.subscribe((s, prev) => {
    if (prev.byChat[chatId] && !s.byChat[chatId]) poller.kick();
  });
  return {
    refs: 0,
    stop: () => {
      if (timer) clearTimeout(timer);
      unsub();
      unsubThreads();
      poller.stop();
    },
  };
}

/**
 * Topic list / reply counts of one chat: on open, every `intervalMs`, and when the chat has news.
 * Several components may ask for the same chat (topic column + conversation); they share one poller.
 */
export function useThreadsLive(chatId: number | null, enabled = true, intervalMs = 15_000): void {
  useEffect(() => {
    if (chatId == null || !enabled) return;
    let poll = threadPolls.get(chatId);
    if (!poll) {
      poll = startThreadsPoll(chatId, intervalMs);
      threadPolls.set(chatId, poll);
    }
    poll.refs += 1;
    const mine = poll;
    return () => {
      mine.refs -= 1;
      if (mine.refs <= 0) {
        mine.stop();
        if (threadPolls.get(chatId) === mine) threadPolls.delete(chatId);
      }
    };
  }, [chatId, enabled, intervalMs]);
}
