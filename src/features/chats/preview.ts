import type { ChatDto } from '@/api';
import { previewWithSender } from '@/botapi/preview';

/** Preview line of a chat: "Alice: 🖼 Photo" in groups, the plain preview elsewhere. */
export function chatPreview(chat: ChatDto): string {
  const last = chat.last_message;
  if (!last) return 'No messages yet';
  return previewWithSender(last, chat.type === 'group' || chat.type === 'supergroup');
}
