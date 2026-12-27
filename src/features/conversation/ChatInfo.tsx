import { ExternalLink } from 'lucide-react';
import type { Bot, ChatDto } from '@/api';
import { chatTitle } from '@/stores/chats';
import { Dialog } from '@/ui/Dialog';
import { Button } from '@/ui/Button';
import { Avatar } from '@/ui/Avatar';
import { safeHref } from '@/lib/url';
import { chatKindLabel } from './labels';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] gap-2 py-1.5 text-sm">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

export function ChatInfoDialog({
  chat,
  bots,
  onClose,
}: {
  chat: ChatDto;
  bots: ReadonlyMap<number, Bot>;
  onClose: () => void;
}) {
  const title = chatTitle(chat);
  const link = chat.username ? safeHref(`https://t.me/${chat.username}`) : null;
  const connected = (chat.bot_ids ?? []).map((id) => ({ id, bot: bots.get(id) }));
  return (
    <Dialog
      open
      onClose={onClose}
      title="Chat info"
      footer={
        <Button variant="primary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="mb-3 flex items-center gap-3">
        <Avatar
          name={title}
          colorKey={chat.id}
          size={56}
          source={{ kind: 'chatAvatar', chatId: chat.id }}
        />
        <div className="min-w-0">
          <div className="truncate text-lg font-semibold">{title}</div>
          <div className="text-ink-muted text-sm">{chatKindLabel(chat)}</div>
        </div>
      </div>
      <dl>
        {chat.username ? (
          <Row label="Username">
            @{chat.username}
            {link ? (
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent ml-2 inline-flex items-center gap-1"
              >
                t.me <ExternalLink size={12} />
              </a>
            ) : null}
          </Row>
        ) : null}
        <Row label="Chat id">
          <code className="font-mono text-[0.85em]">{chat.id}</code>
        </Row>
        <Row label="Bots in this chat">
          {connected.length ? (
            <ul className="flex flex-col gap-1">
              {connected.map(({ id, bot }) => (
                <li key={id}>
                  {bot ? (
                    <>
                      {bot.first_name} <span className="text-ink-muted">@{bot.username}</span>
                      {chat.send_bot_ids?.includes(id) ? (
                        <span className="text-success ml-2 text-xs">can send</span>
                      ) : (
                        <span className="text-ink-subtle ml-2 text-xs">read only</span>
                      )}
                    </>
                  ) : (
                    <span className="text-ink-muted">bot {id} (not linked to your account)</span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <span className="text-ink-muted">none yet</span>
          )}
        </Row>
        <Row label="Your access">{chat.can_send === false ? 'Read only' : 'Can send messages'}</Row>
      </dl>
      <p className="text-ink-subtle mt-3 text-xs">
        Only messages that the connected bots received are in the log: a bot never sees what
        happened before it joined, or messages it is not allowed to read.
      </p>
    </Dialog>
  );
}
