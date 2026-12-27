/** The topic last opened in each forum chat (in memory): reopening the chat returns there, not to General. */
const last = new Map<number, number>();

export function rememberTopic(chatId: number, topicId: number): void {
  last.set(chatId, topicId);
}

export function lastTopicOf(chatId: number): number | null {
  return last.get(chatId) ?? null;
}
