import { memo, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import type { MessageEntity } from '@/botapi';
import { copyText } from '@/lib/clipboard';
import { cn } from '@/lib/cn';
import { formatEntityDate } from '@/lib/format';
import { buildTextTree, type TextNode } from '@/lib/text';
import { mentionHref, safeHref } from '@/lib/url';
import { toast } from '@/ui/toastStore';

function Spoiler({ children }: { children: ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      className="spoiler"
      data-revealed={revealed}
      role={revealed ? undefined : 'button'}
      tabIndex={revealed ? undefined : 0}
      aria-label={revealed ? undefined : 'Spoiler, press to reveal'}
      onClick={(e) => {
        if (!revealed) {
          e.preventDefault();
          e.stopPropagation();
          setRevealed(true);
        }
      }}
      onKeyDown={(e) => {
        if (!revealed && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          setRevealed(true);
        }
      }}
    >
      {children}
    </span>
  );
}

function PreBlock({ text, language }: { text: string; language?: string | null }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="bg-ink/6 border-line/60 relative my-1 block rounded-lg border">
      <span className="text-ink-subtle flex items-center justify-between gap-2 px-3 pt-1.5 text-xs">
        <span>{language || 'code'}</span>
        <button
          type="button"
          aria-label="Copy code"
          className="hover:text-ink inline-flex items-center gap-1 rounded px-1 py-0.5"
          onClick={async (e) => {
            e.stopPropagation();
            if (await copyText(text)) {
              setCopied(true);
              setTimeout(() => setCopied(false), 1400);
            } else toast.error('Could not copy');
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </span>
      <code className="block overflow-x-auto px-3 pt-1 pb-2 font-mono text-[0.85em] whitespace-pre">
        {text}
      </code>
    </span>
  );
}

function ExpandableQuote({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <blockquote className="border-accent/70 my-1 border-l-2 pl-2.5">
      <span className={cn('block', !open && 'line-clamp-3')}>{children}</span>
      <button
        type="button"
        className="text-accent mt-0.5 text-xs font-medium"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        {open ? 'Show less' : 'Show more'}
      </button>
    </blockquote>
  );
}

function ExternalLink({ href, children }: { href: string | null; children: ReactNode }) {
  if (!href) return <>{children}</>;
  const web = /^https?:/i.test(href);
  return (
    <a
      href={href}
      {...(web ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      onClick={(e) => e.stopPropagation()}
      className="text-accent break-words underline decoration-current/30 underline-offset-2 hover:decoration-current"
    >
      {children}
    </a>
  );
}

function flatten(nodes: TextNode[]): string {
  return nodes.map((n) => (n.kind === 'text' ? n.text : flatten(n.children))).join('');
}

const LINK_TYPES = new Set(['url', 'text_link', 'mention', 'email', 'phone_number']);

/** `inLink`: inside an `<a>`, where another link or a button would be invalid HTML. */
function renderNodes(nodes: TextNode[], inLink = false, keyPrefix = ''): ReactNode[] {
  return nodes.map((node, i) => {
    const key = `${keyPrefix}${i}`;
    if (node.kind === 'text') return node.text;
    const { entity } = node;
    const isLink = LINK_TYPES.has(entity.type);
    const children = renderNodes(node.children, inLink || isLink, `${key}.`);
    const inner = flatten(node.children);
    if (inLink && (isLink || entity.type === 'pre' || entity.type === 'expandable_blockquote')) {
      return <span key={key}>{children}</span>;
    }
    switch (entity.type) {
      case 'bold':
        return <strong key={key}>{children}</strong>;
      case 'italic':
        return <em key={key}>{children}</em>;
      case 'underline':
        return <u key={key}>{children}</u>;
      case 'strikethrough':
        return <s key={key}>{children}</s>;
      case 'spoiler':
        return <Spoiler key={key}>{children}</Spoiler>;
      case 'code':
        return (
          <code key={key} className="bg-ink/8 rounded px-1 py-px font-mono text-[0.88em]">
            {children}
          </code>
        );
      case 'pre':
        return <PreBlock key={key} text={inner} language={entity.language} />;
      case 'blockquote':
        return (
          <blockquote key={key} className="border-accent/70 my-1 border-l-2 pl-2.5">
            {children}
          </blockquote>
        );
      case 'expandable_blockquote':
        return <ExpandableQuote key={key}>{children}</ExpandableQuote>;
      case 'url':
        return (
          <ExternalLink key={key} href={safeHref(inner)}>
            {children}
          </ExternalLink>
        );
      case 'text_link':
        return (
          <ExternalLink key={key} href={safeHref(entity.url)}>
            {children}
          </ExternalLink>
        );
      case 'mention':
        return (
          <ExternalLink key={key} href={mentionHref(inner)}>
            {children}
          </ExternalLink>
        );
      case 'email':
        return (
          <ExternalLink key={key} href={safeHref(`mailto:${inner}`)}>
            {children}
          </ExternalLink>
        );
      case 'phone_number':
        return (
          <ExternalLink key={key} href={safeHref(`tel:${inner.replace(/[^\d+]/g, '')}`)}>
            {children}
          </ExternalLink>
        );
      case 'hashtag':
      case 'cashtag':
      case 'bot_command':
        return (
          <span key={key} className="text-accent">
            {children}
          </span>
        );
      case 'text_mention':
        return (
          <span
            key={key}
            className="text-accent"
            title={entity.user ? `User ${entity.user.id}` : undefined}
          >
            {children}
          </span>
        );
      case 'date_time':
        return entity.unix_time != null ? (
          <time
            key={key}
            dateTime={new Date(entity.unix_time * 1000).toISOString()}
            className="underline decoration-dotted underline-offset-2"
          >
            {formatEntityDate(entity.unix_time, entity.date_time_format)}
          </time>
        ) : (
          children
        );
      case 'bank_card_number':
      case 'ton_address':
        return (
          <span key={key} className="font-mono text-[0.92em]">
            {children}
          </span>
        );
      default:
        // custom_emoji and anything newer: show the underlying text
        return <span key={key}>{children}</span>;
    }
  });
}

export interface EntityTextProps {
  text: string;
  entities?: readonly MessageEntity[] | null;
  className?: string;
}

/** Text with Telegram entities. Never uses innerHTML: every node is a React element. */
export const EntityText = memo(function EntityText({ text, entities, className }: EntityTextProps) {
  const tree = buildTextTree(text, entities);
  return <span className={cn('msg-text', className)}>{renderNodes(tree)}</span>;
});
