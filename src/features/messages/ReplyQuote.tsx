import type { ExternalReplyInfo, Message, MessageLike } from '@/botapi';
import { previewOf } from '@/botapi/preview';
import { chatLabel, senderOf } from '@/botapi/names';
import { colorSlot } from '@/lib/format';
import { isTopicPseudoReply } from '@/lib/topics';
import { cn } from '@/lib/cn';
import { oneLine } from '@/lib/text';
import { originKey, originName } from './origin';

function QuoteBox({
  colorKey,
  name,
  text,
  onClick,
  className,
}: {
  colorKey: string;
  name: string;
  text: string;
  onClick?: () => void;
  className?: string;
}) {
  const color = `var(--sender-${colorSlot(colorKey)})`;
  const body = (
    <>
      <span
        className="block truncate text-[0.8125rem] leading-tight font-semibold"
        style={{ color }}
      >
        {name}
      </span>
      <span className="text-ink block truncate text-[0.8125rem] leading-snug opacity-80">
        {text || '…'}
      </span>
    </>
  );
  const cls = cn(
    'mb-1 block w-full min-w-0 rounded-md border-l-[3px] py-0.5 pr-2 pl-2 text-left',
    className,
  );
  const style = { borderColor: color, background: `color-mix(in srgb, ${color} 10%, transparent)` };
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className={cn(cls, 'tap hover:brightness-95')}
      style={style}
    >
      {body}
    </button>
  ) : (
    <div className={cls} style={style}>
      {body}
    </div>
  );
}

/**
 * The "replying to …" quote on top of a bubble. Inside forum topics Telegram attaches the topic's
 * creation message as `reply_to_message` to every plain message; that is not a reply and renders nothing.
 */
export function ReplyQuote({
  message,
  onJump,
  threadRootId = null,
}: {
  message: Message;
  onJump: (id: number) => void;
  threadRootId?: number | null;
}) {
  if (isTopicPseudoReply(message)) return null;
  const reply = message.reply_to_message;
  // inside a reply thread a plain reply to its first message is implied; a hand-picked quote still shows
  if (reply && reply.message_id === threadRootId && !message.quote?.is_manual) return null;
  if (reply) {
    const sender = senderOf(reply as MessageLike);
    const quoted = message.quote?.text
      ? oneLine(message.quote.text, 200)
      : previewOf(reply as MessageLike).text;
    return (
      <QuoteBox
        colorKey={sender.key}
        name={sender.name}
        text={quoted}
        onClick={() => onJump(reply.message_id)}
      />
    );
  }
  const ext = message.external_reply;
  if (ext) {
    const preview = externalPreview(ext);
    return (
      <QuoteBox
        colorKey={originKey(ext.origin)}
        name={originName(ext.origin)}
        text={message.quote?.text ? oneLine(message.quote.text, 200) : preview}
      />
    );
  }
  if (message.reply_to_story) {
    return <QuoteBox colorKey="story" name={chatLabel(message.reply_to_story.chat)} text="Story" />;
  }
  if (message.reply_to_checklist_task_id != null) {
    return (
      <QuoteBox
        colorKey="task"
        name="Checklist"
        text={`Task #${message.reply_to_checklist_task_id}`}
      />
    );
  }
  if (message.reply_to_poll_option_id) {
    return <QuoteBox colorKey="poll" name="Poll" text="Replying to an option" />;
  }
  return null;
}

function externalPreview(ext: ExternalReplyInfo): string {
  const p = previewOf(ext as unknown as MessageLike);
  return p.kind === 'unknown' ? 'Message from another chat' : p.text;
}
