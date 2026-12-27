import { memo, useRef, type ReactNode } from 'react';
import { ChevronDown, Copy, Info, Link2, MessageSquare, Reply } from 'lucide-react';
import type { Message } from '@/botapi';
import { senderOf } from '@/botapi/names';
import { plainText } from '@/botapi';
import { cn } from '@/lib/cn';
import { copyText } from '@/lib/clipboard';
import { colorSlot, formatFullDateTime, formatTime, plural } from '@/lib/format';
import { useLongPress, useSwipeToReply } from '@/lib/hooks/gestures';
import { chatHref } from '@/lib/router';
import { effectiveTopic } from '@/lib/topics';
import { Avatar } from '@/ui/Avatar';
import { Menu, type MenuEntry } from '@/ui/Menu';
import { toast } from '@/ui/toastStore';
import { useMenu } from '@/ui/useMenu';
import { ForwardHeader } from './ForwardHeader';
import { InlineKeyboard } from './InlineKeyboard';
import { MessageContent } from './MessageContent';
import { ReplyQuote } from './ReplyQuote';
import { bubbleStyleOf } from './bubbleStyle';
import { useMessageEnv } from './env';

export interface MessageBubbleProps {
  message: Message;
  /** every member of the album this message is the face of (visual or document group), else null */
  album: readonly Message[] | null;
  /** first bubble of a run from the same sender (the others get a flatter top corner on the tail side) */
  first: boolean;
  outgoing: boolean;
  /** print the sender's name above the text (group chats) */
  showName: boolean;
  /** reserve a column for avatars (group chats, incoming) and whether to draw the avatar here */
  avatar: 'none' | 'space' | 'show';
}

function Meta({
  message,
  signature,
  mode,
}: {
  message: Message;
  signature: string | null;
  mode: 'inline' | 'overlay' | 'below';
}) {
  const time = formatTime(message.date);
  const text = (
    <>
      {signature ? <span className="mr-1.5 max-w-32 truncate">{signature}</span> : null}
      {message.edit_date ? <span className="mr-1">edited</span> : null}
      <time
        dateTime={new Date(message.date * 1000).toISOString()}
        title={formatFullDateTime(message.date)}
      >
        {time}
      </time>
    </>
  );
  if (mode === 'overlay') {
    return (
      <span className="pointer-events-none absolute right-2 bottom-2 flex items-center rounded-full bg-black/50 px-2 py-0.5 text-[0.6875rem] leading-none text-white tabular-nums">
        {text}
      </span>
    );
  }
  if (mode === 'below') {
    return (
      <div className="mt-0.5 flex justify-end text-[0.6875rem] leading-none tabular-nums opacity-60 select-none">
        {text}
      </div>
    );
  }
  return (
    <span className="pointer-events-none absolute right-3 bottom-1.5 flex items-center text-[0.6875rem] leading-none tabular-nums opacity-60 select-none">
      {text}
    </span>
  );
}

function metaLength(message: Message, signature: string | null): number {
  return (
    formatTime(message.date).length +
    (message.edit_date ? 7 : 0) +
    (signature ? Math.min(signature.length, 16) + 2 : 0)
  );
}

function Bubble({ message, album, first, outgoing, showName, avatar }: MessageBubbleProps) {
  const env = useMessageEnv();
  const menu = useMenu();
  const root = useRef<HTMLDivElement>(null);
  const style = bubbleStyleOf(message, !!album && album.length > 1);
  const sender = senderOf(message);
  const lastOfAlbum = album && album.length ? (album[album.length - 1] ?? message) : message;
  const signature =
    env.chatType === 'channel' ? sender.signature : message.author_signature?.trim() || null;
  // inside a thread its own "N replies" chip would only point back to the screen you are on
  const replies =
    message.message_id === env.threadRootId ? 0 : (env.replyCounts.get(message.message_id) ?? 0);
  const text = plainText(
    album ? ((album.find((m) => m.caption?.trim()) ?? message) as Message) : message,
  );

  const entries: MenuEntry[] = [];
  if (env.canReply)
    entries.push({
      key: 'reply',
      label: 'Reply',
      icon: <Reply size={16} />,
      onSelect: () => env.actions.reply(message),
    });
  if (text) {
    entries.push({
      key: 'copy',
      label: 'Copy text',
      icon: <Copy size={16} />,
      onSelect: () =>
        void copyText(text).then((ok) =>
          ok ? toast.success('Copied') : toast.error('Could not copy'),
        ),
    });
  }
  if (replies > 0) {
    entries.push({
      key: 'thread',
      label: `Open thread (${plural(replies, 'reply', 'replies')})`,
      icon: <MessageSquare size={16} />,
      onSelect: () => env.actions.openThread(message.message_id),
    });
  }
  entries.push({
    key: 'link',
    label: 'Copy link',
    icon: <Link2 size={16} />,
    onSelect: () => {
      const href = chatHref(
        env.chatId,
        env.isForum ? { kind: 'topic', id: effectiveTopic(message) } : null,
        message.message_id,
      );
      void copyText(`${location.origin}${location.pathname}${href}`).then((ok) =>
        ok ? toast.success('Link copied') : toast.error('Could not copy'),
      );
    },
  });
  entries.push({
    key: 'info',
    label: 'Message info',
    icon: <Info size={16} />,
    onSelect: () => env.actions.showJson(message),
  });

  const press = useLongPress(({ x, y }) => menu.openAt(x, y));
  useSwipeToReply(root, () => env.actions.reply(message), env.canReply);

  const name = (
    <span className="flex min-w-0 items-baseline gap-1.5 px-0.5">
      <span
        className="truncate text-[0.8125rem] leading-tight font-semibold"
        style={{ color: outgoing ? 'var(--accent)' : `var(--sender-${colorSlot(sender.key)})` }}
      >
        {sender.name}
      </span>
      {sender.isBot && !outgoing ? (
        <span className="bg-ink/10 text-ink-muted rounded px-1 text-[0.625rem] leading-4 font-medium uppercase">
          bot
        </span>
      ) : null}
      {message.via_bot ? (
        <span className="text-ink-muted truncate text-xs">via @{message.via_bot.username}</span>
      ) : null}
    </span>
  );

  const radius = outgoing
    ? cn('rounded-2xl rounded-br-md', !first && 'rounded-tr-md')
    : cn('rounded-2xl rounded-bl-md', !first && 'rounded-tl-md');
  const bare = style.variant === 'bare';
  const media = style.variant === 'media';
  const spacer: ReactNode =
    style.footer === 'inline' ? (
      <span
        aria-hidden
        className="inline-block h-0 align-baseline"
        style={{ width: `${metaLength(message, signature) + 1.5}ch`, fontSize: '0.6875rem' }}
      />
    ) : null;
  const header = (
    <>
      {showName ? <div className={cn('mb-0.5', media && 'px-1.5 pt-0.5')}>{name}</div> : null}
      {message.forward_origin ? (
        <div className={cn(media && 'px-1.5')}>
          <ForwardHeader origin={message.forward_origin} />
        </div>
      ) : null}
      <div className={cn(media && 'px-0.5')}>
        <ReplyQuote message={message} onJump={env.actions.jumpTo} threadRootId={env.threadRootId} />
      </div>
    </>
  );

  return (
    <div
      className={cn(
        'group/msg relative flex min-w-0 items-end gap-2 px-3',
        outgoing ? 'flex-row-reverse' : 'flex-row',
      )}
      data-bubble-row
    >
      {avatar !== 'none' ? (
        <div className="size-8 shrink-0 self-end" aria-hidden>
          {avatar === 'show' ? (
            <Avatar
              name={sender.name}
              colorKey={sender.key}
              size={32}
              source={
                sender.avatar
                  ? sender.avatar.kind === 'user'
                    ? { kind: 'userAvatar', userId: sender.avatar.id }
                    : { kind: 'chatAvatar', chatId: sender.avatar.id }
                  : null
              }
            />
          ) : null}
        </div>
      ) : null}
      <div
        className={cn(
          'flex max-w-[min(36rem,88%)] min-w-0 flex-col',
          outgoing ? 'items-end' : 'items-start',
        )}
      >
        <div
          ref={root}
          tabIndex={0}
          role="article"
          aria-label={`${sender.name}, ${formatFullDateTime(message.date)}`}
          data-bubble
          onContextMenu={(e) => {
            if ((e.target as HTMLElement).closest('a,button,input,video,audio,summary')) return;
            e.preventDefault();
            menu.openAt(e.clientX, e.clientY);
          }}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget) return;
            if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10') || e.key === 'Enter') {
              e.preventDefault();
              const r = e.currentTarget.getBoundingClientRect();
              menu.openAt(r.left + Math.min(r.width, 160), r.top + Math.min(r.height, 40));
            } else if (e.key === 'r' && env.canReply && !e.ctrlKey && !e.metaKey && !e.altKey) {
              env.actions.reply(message);
            }
          }}
          {...press}
          className={cn(
            'focus-visible:outline-accent relative max-w-full min-w-0 touch-pan-y outline-offset-2 focus-visible:outline-2',
            message.reply_markup && 'self-stretch',
            !bare &&
              cn(
                'shadow-soft',
                radius,
                outgoing ? 'bg-bubble-out text-bubble-out-ink' : 'bg-bubble-in text-bubble-in-ink',
                media ? 'p-1' : 'px-3 py-1.5',
              ),
          )}
        >
          {header}
          <MessageContent
            message={message}
            style={style}
            album={album}
            spacer={spacer}
            openMedia={env.actions.openViewer}
            showJson={() => env.actions.showJson(message)}
          />
          <Meta message={lastOfAlbum} signature={signature} mode={style.footer} />
          {!bare ? (
            <button
              type="button"
              aria-label="Message actions"
              onClick={menu.openFrom}
              className={cn(
                'text-ink-muted bg-elevated/90 shadow-soft absolute top-1 grid size-6 place-items-center rounded-full opacity-0 transition-opacity group-hover/msg:opacity-100 focus-visible:opacity-100 [@media(pointer:coarse)]:hidden',
                outgoing ? 'left-1' : 'right-1',
              )}
            >
              <ChevronDown size={14} />
            </button>
          ) : null}
        </div>
        {message.reply_markup ? <InlineKeyboard markup={message.reply_markup} /> : null}
        {replies > 0 ? (
          <button
            type="button"
            onClick={() => env.actions.openThread(message.message_id)}
            className="text-accent bg-chip shadow-soft mt-1 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[0.8125rem] font-medium hover:brightness-95"
          >
            <MessageSquare size={14} aria-hidden /> {plural(replies, 'reply', 'replies')}
          </button>
        ) : null}
      </div>
      {env.canReply ? (
        <button
          type="button"
          aria-label="Reply"
          onClick={() => env.actions.reply(message)}
          className="text-ink-muted hover:text-accent bg-chip shadow-soft mb-1 grid size-8 shrink-0 place-items-center self-center rounded-full opacity-0 transition-opacity group-hover/msg:opacity-100 focus-visible:opacity-100 [@media(pointer:coarse)]:hidden"
        >
          <Reply size={16} />
        </button>
      ) : null}
      <Menu anchor={menu.anchor} entries={entries} onClose={menu.close} label="Message actions" />
    </div>
  );
}

function sameAlbum(a: readonly Message[] | null, b: readonly Message[] | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((m, i) => m === b[i]);
}

export const MessageBubble = memo(Bubble, (p, n) => {
  return (
    p.message === n.message &&
    p.first === n.first &&
    p.outgoing === n.outgoing &&
    p.showName === n.showName &&
    p.avatar === n.avatar &&
    sameAlbum(p.album, n.album)
  );
});
