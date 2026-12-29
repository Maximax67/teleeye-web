import { memo } from 'react';
import { ArrowLeft, Layers, Lock, RotateCw } from 'lucide-react';
import type { ChatDto } from '@/api';
import { previewWithSender } from '@/botapi/preview';
import { cn } from '@/lib/cn';
import { colorSlot, formatListTime, initials, topicColor } from '@/lib/format';
import { chatHref, type ThreadRef } from '@/lib/router';
import { chatTitle, unreadOf } from '@/stores/chats';
import { useThreadsLive } from '@/stores/live';
import { useTopics, type TopicView } from '@/stores/threads';
import { Avatar } from '@/ui/Avatar';
import { UnreadBadge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { IconButton } from '@/ui/IconButton';
import { Link } from '@/ui/Link';
import { Skeleton } from '@/ui/Spinner';

function TopicIcon({ topic }: { topic: TopicView }) {
  const color = topicColor(topic.iconColor) ?? `var(--sender-${colorSlot(topic.id)})`;
  return (
    <span
      aria-hidden
      className="relative grid size-11 shrink-0 place-items-center rounded-full text-base font-bold"
      style={{ color, background: `color-mix(in srgb, ${color} 18%, var(--elevated))` }}
    >
      {topic.isGeneral ? '#' : initials(topic.name).slice(0, 1)}
      {topic.closed ? (
        <span className="bg-canvas text-ink-muted absolute -right-0.5 -bottom-0.5 grid size-[18px] place-items-center rounded-full">
          <Lock size={11} />
        </span>
      ) : null}
    </span>
  );
}

const TopicRow = memo(function TopicRow({
  chatId,
  topic,
  selected,
}: {
  chatId: number;
  topic: TopicView;
  selected: boolean;
}) {
  const last = topic.lastMessage;
  return (
    <Link
      to={chatHref(chatId, { kind: 'topic', id: topic.id })}
      aria-current={selected ? 'page' : undefined}
      className={cn(
        'cv-auto tap relative flex items-center gap-3 px-3 py-2.5 transition-colors [--row-content:44px]',
        selected ? 'bg-accent-soft' : 'hover:bg-subtle active:bg-subtle',
      )}
    >
      {selected ? (
        <span aria-hidden className="bg-accent absolute inset-y-2 left-0 w-[3px] rounded-r-full" />
      ) : null}
      <TopicIcon topic={topic} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span
            className={cn(
              'truncate text-[0.9375rem] font-semibold',
              !topic.hasName && 'text-ink-muted font-medium italic',
            )}
            title={
              topic.hasName
                ? undefined
                : 'The name is unknown: the bots never saw this topic being created'
            }
          >
            {topic.name}
          </span>
          {last ? (
            <time
              className={cn(
                'ml-auto shrink-0 text-xs tabular-nums',
                topic.unread > 0 ? 'text-accent' : 'text-ink-subtle',
              )}
            >
              {formatListTime(last.date)}
            </time>
          ) : null}
        </div>
        <div className="mt-0.5 flex items-center gap-2">
          <span className="text-ink-muted min-w-0 flex-1 truncate text-sm">
            {last ? previewWithSender(last, true) : 'No messages yet'}
          </span>
          {topic.unread > 0 ? <UnreadBadge count={topic.unread} /> : null}
        </div>
      </div>
    </Link>
  );
});

function AllMessagesRow({ chat, selected }: { chat: ChatDto; selected: boolean }) {
  const unread = unreadOf(chat);
  return (
    <Link
      to={chatHref(chat.id, { kind: 'all' })}
      aria-current={selected ? 'page' : undefined}
      className={cn(
        'tap relative flex items-center gap-3 px-3 py-2.5 transition-colors',
        selected ? 'bg-accent-soft' : 'hover:bg-subtle active:bg-subtle',
      )}
    >
      {selected ? (
        <span aria-hidden className="bg-accent absolute inset-y-2 left-0 w-[3px] rounded-r-full" />
      ) : null}
      <span
        aria-hidden
        className="bg-accent-soft text-accent grid size-11 shrink-0 place-items-center rounded-full"
      >
        <Layers size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[0.9375rem] font-semibold">All messages</div>
        <div className="text-ink-muted truncate text-sm">Every topic in one timeline</div>
      </div>
      {unread > 0 ? <UnreadBadge count={unread} /> : null}
    </Link>
  );
}

export interface TopicListProps {
  chat: ChatDto;
  selected: ThreadRef | null;
  /** column: next to the conversation (desktop); page: a screen of its own */
  variant: 'column' | 'page';
  onBack?: () => void;
  className?: string;
}

/** Topics of a forum chat: "All messages", General pinned first, the rest by latest activity. */
export function TopicList({ chat, selected, variant, onBack, className }: TopicListProps) {
  useThreadsLive(chat.id, true);
  const { status, error, topics } = useTopics(chat.id);
  const title = chatTitle(chat);
  const loading = (status === 'idle' || status === 'loading') && topics.length === 0;
  const failed = status === 'error' && topics.length === 0;
  return (
    <div
      className={cn(
        'bg-canvas flex h-full min-h-0 flex-col',
        variant === 'column' && 'border-line border-r',
        className,
      )}
    >
      <header className="pt-safe border-line flex min-h-14 shrink-0 items-center gap-1 border-b px-1.5">
        {onBack ? (
          <IconButton label="Back to chats" onClick={onBack}>
            <ArrowLeft size={22} />
          </IconButton>
        ) : null}
        <Avatar
          name={title}
          colorKey={chat.id}
          size={36}
          className="ml-1.5"
          source={{ kind: 'chatAvatar', chatId: chat.id }}
        />
        <div className="min-w-0 flex-1 px-2">
          <div className="truncate text-[0.9375rem] leading-tight font-semibold">{title}</div>
          <div className="text-ink-muted text-[0.8125rem] leading-tight">Topics</div>
        </div>
      </header>
      <div className="scroll-y min-h-0 flex-1">
        <AllMessagesRow chat={chat} selected={selected?.kind === 'all'} />
        {loading
          ? Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex items-center gap-3 px-3 py-2.5" aria-hidden>
                <Skeleton className="size-11 shrink-0 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-1/2" />
                  <Skeleton className="h-3 w-4/5" />
                </div>
              </div>
            ))
          : null}
        {failed ? (
          <EmptyState
            icon={<RotateCw size={24} />}
            title="Could not load topics"
            action={<Button onClick={() => window.location.reload()}>Reload</Button>}
          >
            {error}
          </EmptyState>
        ) : null}
        <ul role="list" className="m-0 list-none p-0">
          {topics.map((t) => (
            <li key={t.id}>
              <TopicRow
                chatId={chat.id}
                topic={t}
                selected={selected?.kind === 'topic' && selected.id === t.id}
              />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
