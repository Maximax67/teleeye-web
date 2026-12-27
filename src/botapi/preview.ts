import { formatDuration } from '@/lib/format';
import { oneLine } from '@/lib/text';
import type { MessageLike } from './index';
import { contentKind, type ContentKind } from './kinds';
import { fullName, userLabel } from './names';
import { formatService } from './service';

export interface Preview {
  kind: ContentKind;
  /** one line, already trimmed: "🖼 Photo · caption" */
  text: string;
}

function withCaption(label: string, m: MessageLike): string {
  const cap = oneLine(m.caption, 100);
  return cap ? `${label} · ${cap}` : label;
}

/** One-line summary of any message (chat list, reply quotes, pinned messages, notifications). */
export function previewOf(m: MessageLike): Preview {
  const kind = contentKind(m);
  switch (kind) {
    case 'text':
      return { kind, text: oneLine(m.text ?? m.caption, 160) };
    case 'photo':
      return { kind, text: withCaption('🖼 Photo', m) };
    case 'live_photo':
      return { kind, text: withCaption('🖼 Live photo', m) };
    case 'video':
      return { kind, text: withCaption('🎬 Video', m) };
    case 'animation':
      return { kind, text: withCaption('🎞 GIF', m) };
    case 'audio': {
      const a = m.audio;
      const title = [a?.performer, a?.title].filter(Boolean).join(' – ') || a?.file_name || 'Audio';
      return { kind, text: withCaption(`🎵 ${title}`, m) };
    }
    case 'voice':
      return {
        kind,
        text: withCaption(`🎤 Voice message ${formatDuration(m.voice?.duration)}`, m),
      };
    case 'video_note':
      return { kind, text: `📹 Video message ${formatDuration(m.video_note?.duration)}` };
    case 'document':
      return { kind, text: withCaption(`📎 ${m.document?.file_name ?? 'File'}`, m) };
    case 'sticker':
      return { kind, text: `${m.sticker?.emoji ?? ''} Sticker`.trim() };
    case 'paid_media':
      return { kind, text: withCaption(`⭐ Paid media (${m.paid_media?.star_count ?? 0} ★)`, m) };
    case 'venue':
      return { kind, text: `📍 ${m.venue?.title ?? 'Venue'}` };
    case 'location':
      return { kind, text: m.location?.live_period ? '📍 Live location' : '📍 Location' };
    case 'contact':
      return { kind, text: `👤 ${fullName(m.contact) || m.contact?.phone_number || 'Contact'}` };
    case 'poll':
      return { kind, text: `📊 ${oneLine(m.poll?.question, 120) || 'Poll'}` };
    case 'dice':
      return { kind, text: m.dice?.emoji ?? '🎲' };
    case 'checklist':
      return { kind, text: `☑️ ${oneLine(m.checklist?.title, 120) || 'Checklist'}` };
    case 'story':
      return { kind, text: '📖 Story' };
    case 'invoice':
      return { kind, text: `🧾 ${oneLine(m.invoice?.title, 120) || 'Invoice'}` };
    case 'game':
      return { kind, text: `🎮 ${oneLine(m.game?.title, 120) || 'Game'}` };
    case 'giveaway':
      return { kind, text: '🎁 Giveaway' };
    case 'giveaway_winners':
      return { kind, text: '🏆 Giveaway winners' };
    case 'rich_message':
      return { kind, text: '📰 Rich message' };
    case 'widget':
      return { kind, text: '🧩 Widget' };
    case 'service':
      return { kind, text: formatService(m)?.text ?? 'Service message' };
    default:
      return { kind, text: 'Message' };
  }
}

/** "Alice: 🖼 Photo" – the sender is prefixed for group chats. */
export function previewWithSender(m: MessageLike, showSender: boolean): string {
  const p = previewOf(m);
  if (!showSender || p.kind === 'service') return p.text;
  const who = m.from ? userLabel(m.from) : (m.sender_chat?.title ?? '');
  return who ? `${who.split(' ')[0]}: ${p.text}` : p.text;
}
