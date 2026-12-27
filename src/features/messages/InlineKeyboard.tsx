import { Copy } from 'lucide-react';
import type { InlineKeyboardButton, InlineKeyboardMarkup } from '@/botapi';
import { copyText } from '@/lib/clipboard';
import { cn } from '@/lib/cn';
import { safeHref } from '@/lib/url';
import { toast } from '@/ui/toastStore';

const STYLES: Record<string, string> = {
  primary: 'text-accent',
  success: 'text-success',
  danger: 'text-danger',
};

function Btn({ b }: { b: InlineKeyboardButton }) {
  const tone = STYLES[b.style ?? ''] ?? 'text-accent';
  const cls = cn(
    'bg-chip min-w-0 truncate rounded-lg px-2.5 py-1.5 text-center text-[0.8125rem] font-medium backdrop-blur-sm',
    tone,
  );
  const href = b.url ? safeHref(b.url) : null;
  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(cls, 'hover:brightness-95')}
        title={href}
      >
        {b.text}
      </a>
    );
  }
  if (b.copy_text?.text) {
    const text = b.copy_text.text;
    return (
      <button
        type="button"
        className={cn(cls, 'inline-flex items-center justify-center gap-1.5 hover:brightness-95')}
        onClick={async () =>
          (await copyText(text)) ? toast.success('Copied') : toast.error('Could not copy')
        }
      >
        <Copy size={13} aria-hidden /> {b.text}
      </button>
    );
  }
  return (
    <span
      className={cn(cls, 'text-ink-muted cursor-not-allowed')}
      title="This button needs a Telegram app; it can't be pressed from here"
      aria-disabled
    >
      {b.text}
    </span>
  );
}

/** Inline keyboard under a bubble: link and copy buttons work, everything else is shown but inert. */
export function InlineKeyboard({ markup }: { markup: InlineKeyboardMarkup }) {
  const rows = markup.inline_keyboard.filter((r) => r.length > 0);
  if (!rows.length) return null;
  return (
    <div className="mt-1 flex w-full flex-col gap-1">
      {rows.map((row, i) => (
        <div
          key={i}
          className="grid gap-1"
          style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}
        >
          {row.map((b, j) => (
            <Btn key={j} b={b} />
          ))}
        </div>
      ))}
    </div>
  );
}
