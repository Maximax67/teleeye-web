import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ChevronDown, MessageSquareDashed, RotateCw } from 'lucide-react';
import type { ChatDto } from '@/api';
import type { Message } from '@/botapi';
import { cn } from '@/lib/cn';
import { topicColor } from '@/lib/format';
import { scopeKey, type Scope } from '@/lib/scope';
import { markRead } from '@/stores/read';
import { useBots } from '@/stores/bots';
import {
  useMessages,
  usePending,
  useWindow,
  useWindowMessages,
  type PendingMessage,
} from '@/stores/messages';
import { useSettings } from '@/stores/settings';
import { useTopicView } from '@/stores/threads';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { Spinner } from '@/ui/Spinner';
import { UnreadBadge } from '@/ui/Badge';
import { toast } from '@/ui/toastStore';
import { MessageBubble } from '../messages/MessageBubble';
import { ServiceChip } from '../messages/ServiceChip';
import { buildRows, type MessageRow, type Row } from './rows';
import { ScrollEngine, type ScrollState } from './scrollEngine';

export interface MessageListProps {
  scope: Scope;
  chat: ChatDto;
  /** unread messages of this scope, live (the jump button badge) */
  unread: number;
  /** whole-chat view of a forum: show which topic each message belongs to */
  labelTopics: boolean;
  onJumpToMessage: (id: number) => void;
}

const JUMP_DISTANCE = 420;

function DayChip({ label }: { label: string }) {
  return (
    <div className="flex justify-center py-2">
      <span className="bg-chip text-ink-muted shadow-soft rounded-full px-3 py-0.5 text-xs font-medium backdrop-blur-sm">
        {label}
      </span>
    </div>
  );
}

function UnreadBar({ count }: { count: number }) {
  return (
    <div
      className="text-accent bg-accent-soft my-2 flex items-center justify-center gap-2 py-1 text-xs font-semibold"
      role="separator"
      aria-label="Unread messages"
    >
      {count > 0
        ? `${count >= 1000 ? '999+' : count} unread message${count === 1 ? '' : 's'}`
        : 'New messages'}
    </div>
  );
}

function TopicLabel({ chatId, topicId }: { chatId: number; topicId: number }) {
  const topic = useTopicView(chatId, topicId);
  const color = topicColor(topic?.iconColor) ?? 'var(--accent)';
  return (
    <div className="flex px-4 pt-3 pb-0.5">
      <span
        className="inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
        style={{ color, background: `color-mix(in srgb, ${color} 14%, var(--chip))` }}
      >
        <span className="truncate"># {topic?.name ?? `Topic ${topicId}`}</span>
      </span>
    </div>
  );
}

function PendingStrip({ scope, pending }: { scope: Scope; pending: PendingMessage }) {
  // in safe mode nothing gets sent, a retry included
  const readOnly = useSettings((s) => s.readOnly);
  if (pending.status === 'sending') {
    return (
      <div className="text-ink-subtle flex items-center justify-end gap-1.5 px-4 pt-0.5 text-xs">
        <Spinner size={11} /> Sending…
      </div>
    );
  }
  const { retrySend, discardPending } = useMessages.getState();
  return (
    <div
      role="alert"
      className="text-danger flex flex-wrap items-center justify-end gap-x-3 gap-y-1 px-4 pt-1 text-xs"
    >
      <span className="inline-flex items-center gap-1">
        <AlertCircle size={13} /> {pending.error ?? 'Not sent'}
      </span>
      {!readOnly ? (
        <button
          type="button"
          className="font-semibold underline underline-offset-2"
          onClick={() => void retrySend(scope, pending.tempId)}
        >
          Retry
        </button>
      ) : null}
      <button
        type="button"
        className="text-ink-muted font-semibold underline underline-offset-2"
        onClick={() => discardPending(scope, pending.tempId)}
      >
        Discard
      </button>
    </div>
  );
}

function Edge({
  loading,
  error,
  onRetry,
}: {
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  return (
    <div className="flex h-12 items-center justify-center" data-edge>
      {error ? (
        <button
          type="button"
          onClick={onRetry}
          className="bg-chip text-danger shadow-soft inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium"
        >
          <RotateCw size={13} /> {error} · Retry
        </button>
      ) : loading ? (
        <Spinner size={20} className="text-ink-subtle" />
      ) : null}
    </div>
  );
}

function ListSkeleton() {
  const widths = ['w-56', 'w-72', 'w-40', 'w-64', 'w-48', 'w-80', 'w-52'];
  return (
    <div
      className="flex flex-1 flex-col justify-end gap-2 px-3 py-4"
      aria-busy="true"
      aria-label="Loading messages"
    >
      {widths.map((w, i) => (
        <div
          key={i}
          className={cn('skeleton h-10 rounded-2xl', w, i % 3 === 1 ? 'self-end' : 'self-start')}
          style={{ height: i % 2 ? '2.5rem' : '3.5rem' }}
        />
      ))}
    </div>
  );
}

function RowView({
  row,
  scope,
  chat,
  onJump,
  openChatId,
}: {
  row: Row;
  scope: Scope;
  chat: ChatDto;
  onJump: (id: number) => void;
  openChatId: number;
}) {
  switch (row.type) {
    case 'day':
      return <DayChip label={row.label} />;
    case 'divider':
      return <UnreadBar count={row.count} />;
    case 'topic':
      return <TopicLabel chatId={openChatId} topicId={row.topicId} />;
    case 'service':
      return <ServiceChip message={row.message} chatType={chat.type} onJump={onJump} />;
    case 'message':
      return (
        <>
          <MessageBubble
            message={row.message}
            album={row.album}
            first={row.first}
            outgoing={row.outgoing}
            showName={row.showName}
            avatar={row.avatar}
          />
          {row.pending ? <PendingStrip scope={scope} pending={row.pending} /> : null}
        </>
      );
  }
}

function rowPadding(row: Row): string {
  switch (row.type) {
    case 'message':
      return row.first ? 'pt-2' : 'pt-0.5';
    case 'service':
      return 'py-1';
    default:
      return '';
  }
}

function nearestRowKey(keyOf: ReadonlyMap<number, string>, target: number): string | undefined {
  let best: string | undefined;
  let bestDistance = Infinity;
  for (const [id, rowKey] of keyOf) {
    const d = Math.abs(id - target);
    if (d < bestDistance) {
      bestDistance = d;
      best = rowKey;
    }
  }
  return best;
}

function lastVisibleId(row: Row): number | null {
  if (row.type !== 'message' && row.type !== 'service') return null;
  const id = row.ids[row.ids.length - 1] ?? null;
  return id != null && id > 0 ? id : null;
}

/**
 * The scrolling message list: rows built from the window in the store, manual scroll anchoring,
 * infinite loading both ways, "view plans" (bottom / unread bar / message) and read tracking.
 */
export function MessageList({
  scope,
  chat,
  unread,
  labelTopics,
  onJumpToMessage,
}: MessageListProps) {
  const key = scopeKey(scope);
  const win = useWindow(scope);
  const messages = useWindowMessages(scope.chatId, win?.ids);
  const pending = usePending(scope);
  const bots = useBots((s) => s.bots);
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const readMax = useRef(0);
  const [showJump, setShowJump] = useState(false);

  const myBotIds = useMemo(() => new Set(bots.map((b) => b.id)), [bots]);
  const dividerAfter = win && win.openUnread > 0 ? win.openPointer : null;
  const built = useMemo(
    () =>
      buildRows(messages as readonly Message[], pending, {
        chatType: chat.type,
        myBotIds,
        chatBotIds: chat.bot_ids ?? [],
        dividerAfter,
        dividerCount: win?.openUnread ?? 0,
        labelTopics,
      }),
    [
      messages,
      pending,
      chat.type,
      chat.bot_ids,
      myBotIds,
      dividerAfter,
      win?.openUnread,
      labelTopics,
    ],
  );

  const [engine] = useState(
    () =>
      new ScrollEngine({
        onState: (st: ScrollState) => {
          const store = useMessages.getState();
          const w = store.windows[key];
          setShowJump(st.distance > JUMP_DISTANCE || !!w?.hasNewer);
          if (!w || w.status !== 'ready') return;
          store.setAtBottom(scope, st.atBottom && !w.hasNewer);
          if (st.nearTop && w.hasOlder && !w.loadingOlder && !w.olderError)
            void store.loadOlder(scope);
          if (st.nearBottom && w.hasNewer && !w.loadingNewer && !w.newerError)
            void store.loadNewer(scope);
        },
      }),
  );

  // attach once; the owner keys this component by scope, so there is one engine per conversation
  useLayoutEffect(() => {
    const s = scroller.current;
    const c = content.current;
    if (!s || !c) return;
    return engine.attach(s, c);
  }, [engine]);

  // after every render that changed the rows: keep the anchor / stick to the live end
  useLayoutEffect(() => {
    engine.setLive(!win?.hasNewer);
    engine.afterRender();
  }, [
    engine,
    built,
    win?.hasNewer,
    win?.hasOlder,
    win?.loadingOlder,
    win?.loadingNewer,
    win?.olderError,
    win?.newerError,
  ]);

  // one-shot positioning requested by the store (open, jump, "latest")
  const plan = win?.plan ?? null;
  const ready = win?.status === 'ready';
  useLayoutEffect(() => {
    if (!plan || !ready) return;
    engine.refresh();
    if (plan.type === 'bottom') engine.scrollToBottom();
    else if (plan.type === 'divider') {
      if (!built.dividerKey || !engine.scrollToKey(built.dividerKey, 'start'))
        engine.scrollToBottom();
    } else {
      let rowKey = built.keyOf.get(plan.id);
      if (!rowKey) {
        // the target was never logged (replies can point at messages the bots did not see)
        rowKey = nearestRowKey(built.keyOf, plan.id);
        if (rowKey) toast.info("That message isn't in the log. Showing the closest one.");
      }
      if (rowKey && engine.scrollToKey(rowKey, 'center', true)) {
        if (plan.highlight) engine.flash(rowKey);
      } else {
        engine.scrollToBottom();
      }
    }
    useMessages.getState().consumePlan(scope, plan.seq);
    engine.emit();
  }, [plan, ready, built, engine, scope]);

  // read tracking: the newest message that was on screen (half visible) for a moment
  const flushRead = useCallback(() => {
    if (document.visibilityState !== 'visible' || readMax.current <= 0) return;
    void markRead(scope, readMax.current).catch(() => undefined);
  }, [scope]);

  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    let timer: number | null = null;
    const schedule = () => {
      if (timer != null) window.clearTimeout(timer);
      timer = window.setTimeout(flushRead, 700);
    };
    const io = new IntersectionObserver(
      (entries) => {
        let advanced = false;
        for (const e of entries) {
          const id = Number((e.target as HTMLElement).dataset.mid);
          if (!id || id <= readMax.current) continue;
          const tall = !!e.rootBounds && e.intersectionRect.height >= e.rootBounds.height * 0.5;
          if (e.isIntersecting && (e.intersectionRatio >= 0.5 || tall)) {
            readMax.current = id;
            advanced = true;
          }
        }
        if (advanced) schedule();
      },
      { root, threshold: [0, 0.5, 1] },
    );
    root.querySelectorAll('[data-mid]').forEach((el) => io.observe(el));
    const onVisible = () => {
      if (document.visibilityState === 'visible') schedule();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisible);
      if (timer != null) window.clearTimeout(timer);
    };
  }, [built, flushRead]);

  const onJumpToMessage_ = onJumpToMessage;
  const retryOlder = () => void useMessages.getState().loadOlder(scope);
  const retryNewer = () => void useMessages.getState().loadNewer(scope);

  const empty =
    ready && built.rows.every((r) => r.type === 'day') && !win?.hasOlder && !win?.hasNewer;
  const loadingFirst = !win || (win.status === 'loading' && win.ids.length === 0);
  const failed = win?.status === 'error' && win.ids.length === 0;

  return (
    <div className="wallpaper relative min-h-0 flex-1">
      <div
        ref={scroller}
        className="scroll-y absolute inset-0 [overflow-anchor:none]"
        tabIndex={-1}
        data-testid="message-scroller"
      >
        <div
          ref={content}
          className="conv-column relative flex min-h-full flex-col justify-end pb-2"
        >
          {loadingFirst ? <ListSkeleton /> : null}
          {failed ? (
            <EmptyState
              icon={<AlertCircle size={26} />}
              title="Could not load messages"
              action={
                <Button
                  variant="primary"
                  icon={<RotateCw size={16} />}
                  onClick={() => void useMessages.getState().open(scope)}
                >
                  Try again
                </Button>
              }
            >
              {win?.error}
            </EmptyState>
          ) : null}
          {empty ? (
            <EmptyState
              icon={<MessageSquareDashed size={26} />}
              title="No messages yet"
              className="flex-1"
            >
              Messages the connected bots receive in this {scope.thread ? 'thread' : 'chat'} will
              show up here as soon as they arrive.
            </EmptyState>
          ) : null}
          {win?.hasOlder ? (
            <Edge loading={win.loadingOlder} error={win.olderError} onRetry={retryOlder} />
          ) : null}
          {built.rows.map((row) => {
            const id = lastVisibleId(row);
            return (
              <div
                key={row.key}
                data-row
                data-key={row.key}
                data-mid={id ?? undefined}
                className={rowPadding(row)}
              >
                <RowView
                  row={row}
                  scope={scope}
                  chat={chat}
                  onJump={onJumpToMessage_}
                  openChatId={scope.chatId}
                />
              </div>
            );
          })}
          {win?.hasNewer ? (
            <Edge loading={win.loadingNewer} error={win.newerError} onRetry={retryNewer} />
          ) : null}
        </div>
      </div>
      {showJump ? (
        <button
          type="button"
          aria-label={unread > 0 ? `Jump to latest, ${unread} unread` : 'Jump to latest'}
          onClick={() => void useMessages.getState().jumpToLatest(scope)}
          className="bg-elevated text-ink-muted shadow-pop hover:text-ink anim-pop absolute right-3 bottom-3 z-10 grid size-11 place-items-center rounded-full"
        >
          <ChevronDown size={22} />
          {unread > 0 ? (
            <UnreadBadge count={unread} className="absolute -top-2 left-1/2 -translate-x-1/2" />
          ) : null}
        </button>
      ) : null}
    </div>
  );
}

export type { MessageRow };
