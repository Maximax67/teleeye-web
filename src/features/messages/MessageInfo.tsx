import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { Message } from '@/botapi';
import { chatLabel, senderOf } from '@/botapi/names';
import type { Bot } from '@/api';
import { copyText } from '@/lib/clipboard';
import { formatFullDateTime } from '@/lib/format';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-2 py-1 text-sm">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/** Details of one logged message: who/when, which bots saw it, and the raw Bot API object. */
export function MessageInfoDialog({
  message,
  bots,
  onClose,
}: {
  message: Message | null;
  bots: ReadonlyMap<number, Bot>;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const json = useMemo(() => (message ? JSON.stringify(message, null, 2) : ''), [message]);
  if (!message) return null;
  const sender = senderOf(message);
  const seen = (message.bot_ids ?? []).map((id) => bots.get(id)).filter((b): b is Bot => !!b);
  const unknownBots = (message.bot_ids ?? []).filter((id) => !bots.has(id));
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Message ${message.message_id}`}
      size="lg"
      footer={
        <>
          <Button
            icon={copied ? <Check size={16} /> : <Copy size={16} />}
            onClick={async () => {
              setCopied(await copyText(json));
              window.setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? 'Copied' : 'Copy JSON'}
          </Button>
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <dl className="mb-3">
        <Row label="Sent">{formatFullDateTime(message.date)}</Row>
        {message.edit_date ? (
          <Row label="Edited">{formatFullDateTime(message.edit_date)}</Row>
        ) : null}
        <Row label="From">
          {sender.name}
          {sender.username ? <span className="text-ink-muted"> @{sender.username}</span> : null}
          {sender.isBot ? <span className="text-ink-muted"> · bot</span> : null}
        </Row>
        {message.chat ? <Row label="Chat">{chatLabel(message.chat)}</Row> : null}
        {message.message_thread_id != null ? (
          <Row label="Thread">
            {message.message_thread_id}
            {message.is_topic_message ? ' (topic)' : ''}
          </Row>
        ) : null}
        {message.media_group_id ? <Row label="Album">{message.media_group_id}</Row> : null}
        <Row label="Logged by">
          {seen.length || unknownBots.length ? (
            <>
              {seen.map((b) => (
                <span key={b.id} className="mr-2 inline-block">
                  {b.first_name} <span className="text-ink-muted">@{b.username}</span>
                </span>
              ))}
              {unknownBots.map((id) => (
                <span key={id} className="text-ink-muted mr-2 inline-block">
                  bot {id}
                </span>
              ))}
            </>
          ) : (
            <span className="text-ink-muted">unknown</span>
          )}
        </Row>
      </dl>
      <pre className="bg-subtle border-line max-h-[45dvh] overflow-auto rounded-lg border p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">
        {json}
      </pre>
    </Dialog>
  );
}
