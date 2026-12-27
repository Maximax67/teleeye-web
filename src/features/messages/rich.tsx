import { createContext, Fragment, useContext, useState, type ReactNode } from 'react';
import type { RichBlock, RichBlockCaption, RichMessage, RichText } from '@/botapi';
import { cn } from '@/lib/cn';
import { formatEntityDate } from '@/lib/format';
import { safeHref } from '@/lib/url';
import { Banner } from '@/ui/Banner';
import { LocationCard } from './cards';
import { AudioView, DocumentView, PhotoView, VideoView, VoiceView } from './media';

const ACCENT = 'text-accent';

/** True inside an `<a>`: a link in a link is not valid HTML, so the inner one stays plain. */
const InLink = createContext(false);

function RichLink({
  href,
  external,
  className,
  children,
}: {
  href: string | null;
  external?: boolean;
  className: string;
  children: ReactNode;
}) {
  const nested = useContext(InLink);
  if (!href || nested) return <span className={ACCENT}>{children}</span>;
  return (
    <InLink.Provider value>
      <a
        href={href}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        onClick={(e) => e.stopPropagation()}
        className={className}
      >
        {children}
      </a>
    </InLink.Provider>
  );
}

/** Rich text: a plain string, a list of runs, or one typed run. Unknown runs degrade to their inner text. */
export function RichTextView({ text }: { text: RichText | undefined | null }) {
  if (text == null) return null;
  if (typeof text === 'string') return <>{text}</>;
  if (Array.isArray(text)) {
    return (
      <>
        {text.map((t, i) => (
          <Fragment key={i}>
            <RichTextView text={t} />
          </Fragment>
        ))}
      </>
    );
  }
  switch (text.type) {
    case 'bold':
      return (
        <strong>
          <RichTextView text={text.text} />
        </strong>
      );
    case 'italic':
      return (
        <em>
          <RichTextView text={text.text} />
        </em>
      );
    case 'underline':
      return (
        <u>
          <RichTextView text={text.text} />
        </u>
      );
    case 'strikethrough':
      return (
        <s>
          <RichTextView text={text.text} />
        </s>
      );
    case 'subscript':
      return (
        <sub>
          <RichTextView text={text.text} />
        </sub>
      );
    case 'superscript':
      return (
        <sup>
          <RichTextView text={text.text} />
        </sup>
      );
    case 'marked':
      return (
        <mark className="bg-warning/30 rounded px-0.5 text-inherit">
          <RichTextView text={text.text} />
        </mark>
      );
    case 'code':
      return (
        <code className="bg-ink/8 rounded px-1 font-mono text-[0.88em]">
          <RichTextView text={text.text} />
        </code>
      );
    case 'spoiler':
      return <Spoiler text={text.text} />;
    case 'custom_emoji':
      return <>{text.alternative_text}</>;
    case 'mathematical_expression':
      return <code className="font-mono">{text.expression}</code>;
    case 'date_time':
      return (
        <time
          dateTime={new Date(text.unix_time * 1000).toISOString()}
          className="underline decoration-dotted underline-offset-2"
        >
          {formatEntityDate(text.unix_time, text.date_time_format)}
        </time>
      );
    case 'url':
      return (
        <RichLink
          href={safeHref(text.url)}
          external
          className={cn(ACCENT, 'underline underline-offset-2')}
        >
          <RichTextView text={text.text} />
        </RichLink>
      );
    case 'email_address':
      return (
        <RichLink href={safeHref(`mailto:${text.email_address}`)} className={ACCENT}>
          <RichTextView text={text.text} />
        </RichLink>
      );
    case 'phone_number':
      return (
        <RichLink
          href={safeHref(`tel:${text.phone_number.replace(/[^\d+]/g, '')}`)}
          className={ACCENT}
        >
          <RichTextView text={text.text} />
        </RichLink>
      );
    case 'mention':
    case 'hashtag':
    case 'cashtag':
    case 'bot_command':
    case 'text_mention':
    case 'bank_card_number':
    case 'ton_address':
    case 'anchor_link':
    case 'reference_link':
    case 'reference':
      return (
        <span className={ACCENT}>
          <RichTextView text={text.text} />
        </span>
      );
    case 'button':
      return (
        <span
          className="bg-ink/8 rounded px-1.5 text-[0.92em]"
          title="Buttons can't be pressed from here"
        >
          <RichTextView text={text.button.text} />
        </span>
      );
    case 'anchor':
      return null;
    default:
      return null;
  }
}

function Spoiler({ text }: { text: RichText }) {
  const [shown, setShown] = useState(false);
  return (
    <span
      className="spoiler"
      data-revealed={shown ? 'true' : 'false'}
      role="button"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        // the first press on a spoiler inside a link reveals it instead of following the link
        if (!shown) e.preventDefault();
        setShown(true);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') setShown(true);
      }}
    >
      <RichTextView text={text} />
    </span>
  );
}

function Caption({ caption }: { caption?: RichBlockCaption | null }) {
  if (!caption) return null;
  return (
    <figcaption className="text-ink-muted mt-1 text-sm">
      <RichTextView text={caption.text} />
      {caption.credit ? (
        <span className="text-ink-subtle">
          {' — '}
          <RichTextView text={caption.credit} />
        </span>
      ) : null}
    </figcaption>
  );
}

function Details({
  summary,
  blocks,
  open,
}: {
  summary: RichText;
  blocks: RichBlock[];
  open?: boolean | null;
}) {
  const [isOpen, setOpen] = useState(!!open);
  return (
    <details
      open={isOpen}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="border-line rounded-lg border px-3 py-2"
    >
      <summary className="cursor-pointer font-medium">
        <RichTextView text={summary} />
      </summary>
      <div className="mt-2 flex flex-col gap-2">
        <Blocks blocks={blocks} />
      </div>
    </details>
  );
}

function Credit({ credit }: { credit?: RichText | null }) {
  if (!credit) return null;
  return (
    <footer className="text-ink-muted mt-1 text-sm not-italic">
      — <RichTextView text={credit} />
    </footer>
  );
}

const ALIGN: Record<string, 'left' | 'center' | 'right'> = {
  left: 'left',
  center: 'center',
  right: 'right',
};

function Block({ block }: { block: RichBlock }) {
  switch (block.type) {
    case 'paragraph':
      return (
        <p className="msg-text">
          <RichTextView text={block.text} />
        </p>
      );
    case 'heading': {
      const size = block.size <= 1 ? 'text-xl' : block.size === 2 ? 'text-lg' : 'text-base';
      return (
        <h3 className={cn('font-semibold', size)}>
          <RichTextView text={block.text} />
        </h3>
      );
    }
    case 'pre':
      return (
        <pre
          className="bg-ink/6 overflow-x-auto rounded-lg p-2.5 font-mono text-[0.85em]"
          data-language={block.language ?? undefined}
        >
          <code>
            <RichTextView text={block.text} />
          </code>
        </pre>
      );
    case 'footer':
      return (
        <p className="text-ink-subtle text-xs">
          <RichTextView text={block.text} />
        </p>
      );
    case 'divider':
      return <hr className="border-line" />;
    case 'mathematical_expression':
      return (
        <code className="bg-ink/6 block overflow-x-auto rounded-lg p-2 font-mono">
          {block.expression}
        </code>
      );
    case 'anchor':
      return null;
    case 'list':
      return (
        <ul className="flex flex-col gap-1">
          {block.items.map((item, i) => (
            <li key={i} className="flex gap-2">
              <span
                className="text-ink-muted min-w-6 shrink-0 text-right tabular-nums"
                aria-hidden={item.has_checkbox ? true : undefined}
              >
                {item.has_checkbox ? (item.is_checked ? '☑' : '☐') : item.label}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Blocks blocks={item.blocks} />
              </div>
            </li>
          ))}
        </ul>
      );
    case 'blockquote':
      return (
        <blockquote className="border-accent/70 flex flex-col gap-1 border-l-2 pl-3">
          <Blocks blocks={block.blocks} />
          <Credit credit={block.credit} />
        </blockquote>
      );
    case 'expandable_blockquote':
      return <Details summary="Quote" blocks={block.blocks} />;
    case 'pullquote':
      return (
        <blockquote className="border-accent/70 border-l-4 pl-3 text-lg italic">
          <RichTextView text={block.text} />
          <Credit credit={block.credit} />
        </blockquote>
      );
    case 'collage':
    case 'slideshow':
      return (
        <figure>
          <div className="grid grid-cols-2 gap-1">
            <Blocks blocks={block.blocks} />
          </div>
          <Caption caption={block.caption} />
        </figure>
      );
    case 'table':
      return (
        <div className="overflow-x-auto">
          <table
            className={cn(
              'w-full border-collapse text-sm',
              block.is_bordered && 'border-line border',
            )}
          >
            <tbody>
              {block.cells.map((row, r) => (
                <tr key={r} className={cn(block.is_striped && r % 2 === 1 && 'bg-ink/5')}>
                  {row.map((cell, c) => {
                    const Tag = cell.is_header ? 'th' : 'td';
                    return (
                      <Tag
                        key={c}
                        colSpan={cell.colspan ?? undefined}
                        rowSpan={cell.rowspan ?? undefined}
                        className={cn(
                          'px-2',
                          block.is_compact ? 'py-0.5' : 'py-1.5',
                          block.is_bordered && 'border-line border',
                          cell.is_header && 'font-semibold',
                        )}
                        style={{
                          textAlign: ALIGN[cell.align],
                          verticalAlign:
                            cell.valign === 'middle' || cell.valign === 'bottom'
                              ? cell.valign
                              : 'top',
                        }}
                      >
                        <RichTextView text={cell.text} />
                      </Tag>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {block.caption ? (
            <p className="text-ink-muted mt-1 text-sm">
              <RichTextView text={block.caption} />
            </p>
          ) : null}
        </div>
      );
    case 'details':
      return <Details summary={block.summary} blocks={block.blocks} open={block.is_open} />;
    case 'map':
      return (
        <figure>
          <LocationCard location={block.location} />
          <Caption caption={block.caption} />
        </figure>
      );
    case 'buttons':
      return (
        <div
          className="flex flex-wrap gap-1.5"
          style={{
            justifyContent:
              block.align === 'center'
                ? 'center'
                : block.align === 'right'
                  ? 'flex-end'
                  : undefined,
          }}
        >
          {block.buttons.map((b, i) => {
            const href = safeHref(b.url);
            return href ? (
              <RichLink
                key={i}
                href={href}
                external
                className="bg-accent-soft text-accent rounded-lg px-3 py-1.5 text-sm font-medium"
              >
                <RichTextView text={b.text} />
              </RichLink>
            ) : (
              <span
                key={i}
                title="Buttons can't be pressed from here"
                className="bg-ink/8 text-ink-muted rounded-lg px-3 py-1.5 text-sm"
              >
                <RichTextView text={b.text} />
              </span>
            );
          })}
        </div>
      );
    case 'animation':
      return (
        <figure>
          <VideoView video={block.animation} kind="animation" spoiler={!!block.has_spoiler} />
          <Caption caption={block.caption} />
        </figure>
      );
    case 'audio':
      return (
        <figure>
          <AudioView audio={block.audio} />
          <Caption caption={block.caption} />
        </figure>
      );
    case 'document':
      return (
        <figure>
          <DocumentView doc={block.document} />
          <Caption caption={block.caption} />
        </figure>
      );
    case 'photo':
      return (
        <figure>
          <PhotoView sizes={block.photo} spoiler={!!block.has_spoiler} />
          <Caption caption={block.caption} />
        </figure>
      );
    case 'video':
      return (
        <figure>
          <VideoView video={block.video} kind="video" spoiler={!!block.has_spoiler} />
          <Caption caption={block.caption} />
        </figure>
      );
    case 'voice_note':
      return (
        <figure>
          <VoiceView voice={block.voice_note} />
          <Caption caption={block.caption} />
        </figure>
      );
    case 'thinking':
      return <Details summary="Thinking…" blocks={[{ type: 'paragraph', text: block.text }]} />;
    default:
      return (
        <Banner kind="info">
          Unsupported block <code>{String((block as { type?: unknown }).type)}</code>
        </Banner>
      );
  }
}

function Blocks({ blocks }: { blocks: RichBlock[] }) {
  return (
    <>
      {blocks.map((b, i) => (
        <Block key={i} block={b} />
      ))}
    </>
  );
}

export function RichMessageView({ rich }: { rich: RichMessage }) {
  return (
    <div className="flex min-w-60 flex-col gap-2 py-1" dir={rich.is_rtl ? 'rtl' : undefined}>
      <Blocks blocks={rich.blocks} />
    </div>
  );
}
