import { getApi } from '@/api';
import { registerReset } from '@/lib/reset';
import type { Scope } from '@/lib/scope';
import { pointerFor, useChats } from './chats';
import { useThreads } from './threads';

/** Highest message id we already told the server about, per `chat:thread`. Pointers only move forward. */
const sent = new Map<string, number>();
registerReset(() => sent.clear());

/** The read-pointer thread of a scope: the topic in forums, 1 for other chats, none for reply threads. */
export function readThreadId(scope: Scope, isForum: boolean): number | null {
  if (isForum) return scope.thread?.kind === 'topic' ? scope.thread.id : null;
  return scope.thread ? null : 1;
}

/** Marks everything up to `messageId` as read in the scope. No-op unless it advances the pointer. */
export async function markRead(scope: Scope, messageId: number): Promise<void> {
  if (messageId <= 0) return; // optimistic (not yet sent) messages
  const chat = useChats.getState().byId[scope.chatId];
  if (!chat) return;
  const threadId = readThreadId(scope, !!chat.is_forum);
  if (threadId == null) return;
  const key = `${scope.chatId}:${threadId}`;
  const known = Math.max(sent.get(key) ?? 0, pointerFor(chat, threadId) ?? 0);
  if (messageId <= known) return;
  sent.set(key, messageId);
  try {
    const res = await getApi().chats.markRead(scope.chatId, {
      message_thread_id: threadId,
      message_id: messageId,
    });
    useChats.getState().applyRead(scope.chatId, res);
    if (chat.is_forum) {
      useThreads
        .getState()
        .applyUnread(scope.chatId, res.message_thread_id, res.thread_unread_count);
    }
  } catch (e) {
    // let the next advance retry
    if (sent.get(key) === messageId) sent.delete(key);
    throw e;
  }
}
