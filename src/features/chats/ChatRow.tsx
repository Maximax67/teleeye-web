import { memo } from 'react';
import { Megaphone, MessagesSquare } from 'lucide-react';
import type { ChatDto } from '@/api';
import { cn } from '@/lib/cn';
import { formatListTime } from '@/lib/format';
import { chatHref } from '@/lib/router';
import { chatTitle, unreadOf } from '@/stores/chats';
import { Avatar } from '@/ui/Avatar';
import { Dot, UnreadBadge } from '@/ui/Badge';
import { Link } from '@/ui/Link';
import { chatPreview } from './preview';

function ChatRowImpl({ chat, selected }: { chat: ChatDto; selected: boolean }) {
  const title = chatTitle(chat);
  const unread = unreadOf(chat);
  // no read pointer at all: nobody has opened this chat yet (the API reports 0 unread then)
  const neverOpened = !!chat.last_message && !(chat.read_messages?.length ?? 0);
  const time = chat.last_message ? formatListTime(chat.last_message.date) : '';
  return (
    <Link
      to={chatHref(chat.id)}
      aria-current={selected ? 'page' : undefined}
      className={cn(
        'cv-auto tap focus-visible:bg-subtle relative flex items-center gap-3 px-3 py-2.5 transition-colors outline-none',
        selected ? 'bg-accent-soft' : 'hover:bg-subtle active:bg-subtle',
      )}
    >
      {selected ? (
        <span aria-hidden className="bg-accent absolute inset-y-2 left-0 w-[3px] rounded-r-full" />
      ) : null}
      <Avatar
        name={title}
        colorKey={chat.id}
        size={52}
        source={{ kind: 'chatAvatar', chatId: chat.id }}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          {chat.is_forum ? (
            <MessagesSquare
              size={14}
              className="text-ink-subtle shrink-0 self-center"
              aria-label="Forum"
            />
          ) : null}
          {chat.type === 'channel' ? (
            <Megaphone
              size={14}
              className="text-ink-subtle shrink-0 self-center"
              aria-label="Channel"
            />
          ) : null}
          <span className="truncate text-[0.9375rem] font-semibold">{title}</span>
          <time
            className={cn(
              'ml-auto shrink-0 text-xs tabular-nums',
              unread > 0 ? 'text-accent' : 'text-ink-subtle',
            )}
          >
            {time}
          </time>
        </div>
        <div className="mt-0.5 flex items-center gap-2">
          <span className="text-ink-muted min-w-0 flex-1 truncate text-sm">
            {chatPreview(chat)}
          </span>
          {unread > 0 ? (
            <UnreadBadge count={unread} />
          ) : neverOpened ? (
            <Dot className="text-accent" title="Never opened" />
          ) : null}
        </div>
      </div>
    </Link>
  );
}

export const ChatRow = memo(ChatRowImpl);
