import type { Chat, MessageLike, User } from './index';

export function fullName(
  u: { first_name?: string | null; last_name?: string | null } | null | undefined,
): string {
  if (!u) return '';
  return [u.first_name, u.last_name].filter(Boolean).join(' ').trim();
}

export function userLabel(u: User | null | undefined): string {
  if (!u) return 'Unknown';
  return fullName(u) || (u.username ? `@${u.username}` : `User ${u.id}`);
}

export function chatLabel(
  c: Pick<Chat, 'id' | 'title' | 'first_name' | 'last_name' | 'username'> | null | undefined,
): string {
  if (!c) return 'Unknown chat';
  return c.title?.trim() || fullName(c) || (c.username ? `@${c.username}` : `Chat ${c.id}`);
}

/** ids of the helper bots Telegram uses for anonymous admins and channel posts */
const ANONYMOUS_SENDER_IDS = new Set([1087968824, 136817688]);

export interface Sender {
  /** stable key for colours / grouping */
  key: string;
  name: string;
  username: string | null;
  isBot: boolean;
  /** which avatar endpoint to use */
  avatar: { kind: 'user'; id: number } | { kind: 'chat'; id: number } | null;
  signature: string | null;
}

/** Who a message is from: the user, the sender chat (channel posts, anonymous admins) or unknown. */
export function senderOf(m: MessageLike): Sender {
  const signature = m.author_signature?.trim() || m.sender_tag?.trim() || null;
  const from = m.from;
  const chat = m.sender_chat;
  if (chat && (!from || ANONYMOUS_SENDER_IDS.has(from.id) || chat.type === 'channel')) {
    return {
      key: `c${chat.id}`,
      name: chatLabel(chat),
      username: chat.username ?? null,
      isBot: false,
      avatar: { kind: 'chat', id: chat.id },
      signature: m.author_signature?.trim() || null,
    };
  }
  if (from) {
    return {
      key: `u${from.id}`,
      name: userLabel(from),
      username: from.username ?? null,
      isBot: !!from.is_bot,
      avatar: { kind: 'user', id: from.id },
      signature,
    };
  }
  return { key: 'unknown', name: 'Unknown', username: null, isBot: false, avatar: null, signature };
}

export function numericId(key: string): number {
  const n = Number(key.slice(1));
  return Number.isFinite(n) ? n : 0;
}
