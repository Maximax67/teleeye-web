import type { MessageOrigin } from '@/botapi';
import { chatLabel, userLabel } from '@/botapi/names';

export function originName(origin: MessageOrigin): string {
  switch (origin.type) {
    case 'user':
      return userLabel(origin.sender_user);
    case 'hidden_user':
      return origin.sender_user_name || 'Hidden user';
    case 'chat':
      return chatLabel(origin.sender_chat);
    case 'channel':
      return chatLabel(origin.chat);
  }
}

/** Stable key for colours. */
export function originKey(origin: MessageOrigin): string {
  switch (origin.type) {
    case 'user':
      return `u${origin.sender_user.id}`;
    case 'hidden_user':
      return `h${origin.sender_user_name}`;
    case 'chat':
      return `c${origin.sender_chat.id}`;
    case 'channel':
      return `c${origin.chat.id}`;
  }
}

export function originSignature(origin: MessageOrigin): string | null {
  return origin.type === 'channel' || origin.type === 'chat'
    ? origin.author_signature?.trim() || null
    : null;
}
