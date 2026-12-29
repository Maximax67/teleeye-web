import { ArrowLeft, Info, ShieldCheck, X } from 'lucide-react';
import type { ChatDto } from '@/api';
import { navigate } from '@/lib/router';
import { chatTitle } from '@/stores/chats';
import { useSettings } from '@/stores/settings';
import { Avatar } from '@/ui/Avatar';
import { IconButton } from '@/ui/IconButton';
import { cn } from '@/lib/cn';
import { chatKindLabel } from './labels';

export interface ConversationHeaderProps {
  chat: ChatDto;
  /** topic / thread name or "All messages"; the chat title becomes the subtitle */
  heading: string | null;
  variant: 'main' | 'panel';
  onBack?: () => void;
  onClose?: () => void;
  onInfo: () => void;
}

export function ConversationHeader({
  chat,
  heading,
  variant,
  onBack,
  onClose,
  onInfo,
}: ConversationHeaderProps) {
  const readOnly = useSettings((s) => s.readOnly);
  const title = chatTitle(chat);
  const subtitle = heading ? title : chatKindLabel(chat);
  return (
    <header
      className={cn(
        'border-line bg-canvas pt-safe flex min-h-14 shrink-0 items-center gap-1 border-b px-1.5',
        variant === 'panel' && 'min-h-12',
      )}
    >
      {onBack ? (
        <IconButton label="Back" onClick={onBack}>
          <ArrowLeft size={22} />
        </IconButton>
      ) : null}
      <button
        type="button"
        onClick={onInfo}
        className="hover:bg-subtle flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors"
        aria-label={`Chat info: ${title}`}
      >
        {variant === 'main' ? (
          <Avatar
            name={title}
            colorKey={chat.id}
            size={40}
            source={{ kind: 'chatAvatar', chatId: chat.id }}
          />
        ) : null}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.9375rem] leading-tight font-semibold">
            {heading ?? title}
          </span>
          <span className="text-ink-muted block truncate text-[0.8125rem] leading-tight">
            {subtitle}
          </span>
        </span>
      </button>
      {readOnly ? (
        <IconButton
          label="Safe mode is on: sending is off"
          onClick={() => navigate('#/settings')}
          className="text-accent"
        >
          <ShieldCheck size={20} />
        </IconButton>
      ) : null}
      <IconButton label="Chat info" onClick={onInfo} className="hidden sm:inline-flex">
        <Info size={20} />
      </IconButton>
      {onClose ? (
        <IconButton label="Close" onClick={onClose}>
          <X size={20} />
        </IconButton>
      ) : null}
    </header>
  );
}
