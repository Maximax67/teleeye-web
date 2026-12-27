import type { MessageLike } from '@/botapi';
import { contentKind, type ContentKind } from '@/botapi/kinds';
import { bigEmojiCount } from '@/lib/text';

export interface BubbleStyle {
  kind: ContentKind;
  /** text: padded bubble; media: thin padding around the media; bare: no bubble at all (stickers, big emoji) */
  variant: 'text' | 'media' | 'bare';
  /** inline: floats at the end of the text; overlay: pill on the media; below: its own line */
  footer: 'inline' | 'overlay' | 'below';
  bigEmoji: number;
}

const MEDIA_KINDS = new Set<ContentKind>([
  'photo',
  'live_photo',
  'video',
  'animation',
  'paid_media',
  'game',
]);

export function bubbleStyleOf(m: MessageLike, inAlbum = false): BubbleStyle {
  const kind = contentKind(m);
  const hasCaption = !!(m.caption && m.caption.trim());
  if (kind === 'sticker' || kind === 'video_note')
    return { kind, variant: 'bare', footer: 'overlay', bigEmoji: 0 };
  if (kind === 'text') {
    const big = m.text && !m.reply_markup ? bigEmojiCount(m.text, m.entities) : 0;
    if (big > 0) return { kind, variant: 'bare', footer: 'below', bigEmoji: big };
    return { kind, variant: 'text', footer: 'inline', bigEmoji: 0 };
  }
  if (MEDIA_KINDS.has(kind) || inAlbum) {
    return {
      kind,
      variant: 'media',
      footer: hasCaption || kind === 'game' ? 'inline' : 'overlay',
      bigEmoji: 0,
    };
  }
  if (kind === 'document' || kind === 'audio' || kind === 'voice') {
    return { kind, variant: 'text', footer: hasCaption ? 'inline' : 'below', bigEmoji: 0 };
  }
  return { kind, variant: 'text', footer: 'below', bigEmoji: 0 };
}
