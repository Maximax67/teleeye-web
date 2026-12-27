import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Bot as BotIcon, ChevronDown, Lock, SendHorizontal, X } from 'lucide-react';
import type { Bot, ChatDto } from '@/api';
import type { Message, MessageLike } from '@/botapi';
import { senderOf } from '@/botapi/names';
import { previewOf } from '@/botapi/preview';
import { cn } from '@/lib/cn';
import { colorSlot } from '@/lib/format';
import { useIsTouch } from '@/lib/hooks';
import { scopeKey, type Scope } from '@/lib/scope';
import { useDrafts } from '@/stores/drafts';
import { useMessages } from '@/stores/messages';
import { useSettings } from '@/stores/settings';
import { IconButton } from '@/ui/IconButton';
import { Menu, type MenuEntry } from '@/ui/Menu';
import { toast } from '@/ui/toastStore';
import { useMenu } from '@/ui/useMenu';

export const MAX_TEXT = 4096;
const MAX_HEIGHT_PX = 220;

export interface ComposerProps {
  scope: Scope;
  chat: ChatDto;
  bots: ReadonlyMap<number, Bot>;
  replyTo: Message | null;
  onCancelReply: () => void;
  /** called right after a message was queued (the list scrolls to it) */
  onSent: () => void;
  autoFocus: boolean;
}

function ReplyBar({ message, onCancel }: { message: Message; onCancel: () => void }) {
  const sender = senderOf(message as MessageLike);
  const color = `var(--sender-${colorSlot(sender.key)})`;
  return (
    <div className="flex items-center gap-2 px-3 pt-2">
      <div className="min-w-0 flex-1 border-l-[3px] pl-2.5" style={{ borderColor: color }}>
        <div className="truncate text-[0.8125rem] font-semibold" style={{ color }}>
          Reply to {sender.name}
        </div>
        <div className="text-ink-muted truncate text-[0.8125rem]">
          {previewOf(message as MessageLike).text || '…'}
        </div>
      </div>
      <IconButton label="Cancel reply" size="sm" onClick={onCancel}>
        <X size={18} />
      </IconButton>
    </div>
  );
}

function Notice({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="border-line bg-canvas pb-safe text-ink-muted flex items-center justify-center gap-2 border-t px-4 py-3.5 text-center text-sm">
      {icon}
      <span>{children}</span>
    </div>
  );
}

/** Text composer: autogrow, drafts per conversation, reply bar, bot picker, IME-safe Enter handling. */
export function Composer({
  scope,
  chat,
  bots,
  replyTo,
  onCancelReply,
  onSent,
  autoFocus,
}: ComposerProps) {
  const key = scopeKey(scope);
  const text = useDrafts((s) => s.texts[key] ?? '');
  const rememberedBot = useDrafts((s) => s.bots[chat.id]);
  const enterToSend = useSettings((s) => s.enterToSend);
  const touch = useIsTouch();
  const area = useRef<HTMLTextAreaElement>(null);
  const menu = useMenu();

  const sendBots = useMemo(
    () => (chat.send_bot_ids ?? []).map((id) => bots.get(id)).filter((b): b is Bot => !!b),
    [chat.send_bot_ids, bots],
  );
  const botId = sendBots.find((b) => b.id === rememberedBot)?.id ?? sendBots[0]?.id ?? null;
  const bot = botId != null ? bots.get(botId) : undefined;

  const canSend = chat.can_send !== false && sendBots.length > 0;
  const over = text.length > MAX_TEXT;
  const empty = !text.trim();

  // autogrow
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT_PX)}px`;
  }, [text, canSend]);

  useEffect(() => {
    if (autoFocus && !touch) area.current?.focus({ preventScroll: true });
  }, [autoFocus, touch, key]);

  // replying focuses the field so the user can type right away
  useEffect(() => {
    if (replyTo) area.current?.focus({ preventScroll: true });
  }, [replyTo]);

  if (!canSend) {
    return (
      <Notice icon={<Lock size={16} className="shrink-0" />}>
        {chat.can_send === false
          ? "You don't have permission to send messages from this chat."
          : 'None of your bots can send messages to this chat.'}
      </Notice>
    );
  }

  const submit = () => {
    if (empty) return;
    if (over) {
      toast.error(`Message is too long (${text.length}/${MAX_TEXT}).`);
      return;
    }
    void useMessages.getState().send(scope, { text: text.replace(/\s+$/u, ''), botId, replyTo });
    useDrafts.getState().setText(key, '');
    onCancelReply();
    onSent();
    area.current?.focus({ preventScroll: true });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape' && replyTo) {
      e.preventDefault();
      onCancelReply();
      return;
    }
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return;
    const modifier = e.ctrlKey || e.metaKey;
    // phones: Enter is a newline, the send button sends
    const sends = touch ? modifier : enterToSend ? !e.shiftKey && !e.altKey : modifier;
    if (sends) {
      e.preventDefault();
      submit();
    }
  };

  const entries: MenuEntry[] = [
    { heading: 'Send as', key: 'h' },
    ...sendBots.map<MenuEntry>((b) => ({
      key: String(b.id),
      label: `${b.first_name} (@${b.username})`,
      icon: <BotIcon size={16} />,
      checked: b.id === botId,
      onSelect: () => useDrafts.getState().setBot(chat.id, b.id),
    })),
  ];

  return (
    <div className="border-line bg-canvas pb-safe border-t">
      {replyTo ? (
        <div className="conv-column">
          <ReplyBar message={replyTo} onCancel={onCancelReply} />
        </div>
      ) : null}
      <div className="conv-column flex items-end gap-2 px-2 py-2">
        {sendBots.length > 1 ? (
          <button
            type="button"
            onClick={menu.openFrom}
            aria-label={`Sending as ${bot?.first_name ?? 'bot'}. Change bot`}
            className="text-ink-muted hover:bg-subtle flex h-10 max-w-[9.5rem] shrink-0 items-center gap-1.5 rounded-full px-2.5 text-sm [@media(pointer:coarse)]:h-11"
          >
            <BotIcon size={17} className="shrink-0" />
            <span className="hidden truncate sm:inline">@{bot?.username}</span>
            <ChevronDown size={14} className="shrink-0" />
          </button>
        ) : null}
        <div
          className={cn(
            'bg-subtle border-line focus-within:border-accent/60 flex min-w-0 flex-1 items-end rounded-[1.25rem] border transition-colors',
            over && 'border-danger/70',
          )}
        >
          <textarea
            ref={area}
            rows={1}
            value={text}
            onChange={(e) => useDrafts.getState().setText(key, e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={
              replyTo
                ? 'Write a reply…'
                : bot && sendBots.length === 1
                  ? `Message as @${bot.username}`
                  : 'Message'
            }
            aria-label="Message"
            enterKeyHint={touch ? 'enter' : 'send'}
            autoComplete="off"
            autoCorrect="on"
            spellCheck
            className="placeholder:text-ink-subtle max-h-[220px] min-h-10 w-full resize-none bg-transparent px-3.5 py-2.5 text-[0.9375rem] leading-5 outline-none [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:text-base"
          />
        </div>
        <button
          type="button"
          aria-label="Send"
          disabled={empty}
          onMouseDown={(e) => e.preventDefault()}
          onClick={submit}
          className="bg-accent text-accent-ink grid size-10 shrink-0 place-items-center rounded-full transition-[opacity,transform] enabled:hover:brightness-110 enabled:active:scale-95 disabled:opacity-35 [@media(pointer:coarse)]:size-11"
        >
          <SendHorizontal size={20} />
        </button>
      </div>
      {text.length > MAX_TEXT - 300 ? (
        <div
          className={cn(
            'conv-column px-4 pb-1 text-right text-xs tabular-nums',
            over ? 'text-danger' : 'text-ink-subtle',
          )}
        >
          {text.length} / {MAX_TEXT}
        </div>
      ) : null}
      <Menu anchor={menu.anchor} entries={entries} onClose={menu.close} label="Send as" />
    </div>
  );
}
