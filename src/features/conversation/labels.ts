import type { ChatDto } from '@/api';

const TYPE_LABEL: Record<ChatDto['type'], string> = {
  private: 'Private chat',
  group: 'Group',
  supergroup: 'Supergroup',
  channel: 'Channel',
};

export function chatKindLabel(chat: Pick<ChatDto, 'type' | 'is_forum'>): string {
  return chat.is_forum ? 'Forum' : TYPE_LABEL[chat.type];
}
