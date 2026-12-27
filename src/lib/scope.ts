import type { ThreadRef } from './router';

/**
 * A scope is one message list: a whole chat, a forum topic or a reply thread of a non-forum chat.
 * (The "all messages of a forum" timeline `#/c/:id/t/all` is the whole-chat scope.)
 */
export interface Scope {
  chatId: number;
  thread: Exclude<ThreadRef, { kind: 'all' }> | null;
}

export function makeScope(chatId: number, thread: ThreadRef | null | undefined): Scope {
  return { chatId, thread: thread && thread.kind !== 'all' ? thread : null };
}

export function scopeKey(s: Scope): string {
  if (!s.thread) return `c${s.chatId}`;
  return `c${s.chatId}:${s.thread.kind === 'topic' ? 't' : 'r'}${s.thread.id}`;
}

/** Value of the `message_thread_id` query parameter for this scope (null = whole chat). */
export function scopeThreadId(s: Scope): number | null {
  return s.thread ? s.thread.id : null;
}

export function messageKey(chatId: number, messageId: number): string {
  return `${chatId}:${messageId}`;
}

export function sameScope(a: Scope | null, b: Scope | null): boolean {
  if (!a || !b) return a === b;
  return scopeKey(a) === scopeKey(b);
}
