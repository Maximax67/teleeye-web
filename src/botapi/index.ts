/**
 * Bot API object types as the TeleEye API serves them.
 *
 * `types.generated.ts` is produced from the official Bot API description (`pnpm gen:botapi`). The API
 * sends python-telegram-bot's `to_dict()` output with three differences that are modelled here:
 *  - `chat` is removed from list items (the caller already knows the chat), it only survives inside
 *    nested objects such as `reply_to_message`;
 *  - `file_id` is removed everywhere – files are addressed by `file_unique_id`;
 *  - `message_type` and `bot_ids` are added.
 */
import type { Message as BotApiMessage } from './types.generated';

export * from './types.generated';

export const MESSAGE_TYPES = [
  'text',
  'photo',
  'audio',
  'document',
  'video',
  'animation',
  'voice',
  'video_note',
  'paid_media',
  'location',
  'venue',
  'contact',
  'poll',
  'checklist',
  'dice',
  'sticker',
  'story',
  'invoice',
  'game',
  'giveaway',
  'passport',
  'service',
] as const;

/** Mirror of the API's `MessageType` enum (informational; rendering is driven by field presence). */
export type MessageType = (typeof MESSAGE_TYPES)[number];

/** A message without the `chat` field: what nested objects and list items look like. */
export type MessageLike = Omit<BotApiMessage, 'chat'>;

/** A message list item / single message as returned by the TeleEye API. */
export interface Message extends MessageLike {
  chat?: BotApiMessage['chat'] | null;
  message_type?: MessageType | null;
  /** Bots (among the ones the caller may see) that logged this message. */
  bot_ids?: number[];
}

/** The first line of the text or caption (used by notifications, titles, previews). */
export function plainText(m: MessageLike): string {
  return (m.text ?? m.caption ?? '').trim();
}
