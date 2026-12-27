import type { MessageLike } from '@/botapi';

/**
 * A message is "ours" (outgoing, never unread) when its sender is one of the caller's bots:
 * the bots linked to the account plus the bots that logged messages in this chat.
 */
export function isOutgoingMessage(
  m: Pick<MessageLike, 'from'> | null | undefined,
  botIds: ReadonlySet<number>,
  chatBotIds?: readonly number[] | null,
): boolean {
  const from = m?.from;
  if (!from || !from.is_bot) return false;
  return botIds.has(from.id) || !!chatBotIds?.includes(from.id);
}
