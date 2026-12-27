import { Forward } from 'lucide-react';
import type { MessageOrigin } from '@/botapi';
import { colorSlot } from '@/lib/format';
import { originKey, originName, originSignature } from './origin';

export function ForwardHeader({ origin }: { origin: MessageOrigin }) {
  const sig = originSignature(origin);
  const color = `var(--sender-${colorSlot(originKey(origin))})`;
  return (
    <div className="mb-1 min-w-0 text-[0.8125rem] leading-snug">
      <span className="text-ink-muted inline-flex items-center gap-1">
        <Forward size={12} aria-hidden /> Forwarded from
      </span>{' '}
      <span className="font-semibold" style={{ color }}>
        {originName(origin)}
      </span>
      {sig ? <span className="text-ink-muted"> · {sig}</span> : null}
    </div>
  );
}
