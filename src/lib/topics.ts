import type { Message, MessageLike } from '@/botapi';

export const GENERAL_TOPIC_ID = 1;

/**
 * The forum topic a message belongs to. Messages without a thread id and non-topic replies (which
 * carry the id of the replied message in `message_thread_id` but `is_topic_message = false`)
 * belong to General.
 */
export function effectiveTopic(
  m: Pick<MessageLike, 'is_topic_message' | 'message_thread_id'>,
): number {
  return m.is_topic_message ? (m.message_thread_id ?? GENERAL_TOPIC_ID) : GENERAL_TOPIC_ID;
}

/**
 * In a forum, a plain message inside a topic carries a `reply_to_message` that is the topic creation
 * message. That is not a user-visible reply and must not render a quote.
 */
export function isTopicPseudoReply(m: MessageLike): boolean {
  const r = m.reply_to_message;
  if (!r) return false;
  if (r.forum_topic_created) return true;
  return (
    !!m.is_topic_message &&
    m.message_thread_id != null &&
    r.message_id === m.message_thread_id &&
    !m.quote
  );
}

export type NameRank = 0 | 1 | 2 | 3; // none < embedded reply < created < edited

export interface TopicMeta {
  name: string | null;
  nameRank: NameRank;
  /** message id of the service message that gave the name (newest `edited` wins) */
  nameMessageId: number;
  iconColor: number | null;
  iconCustomEmojiId: string | null;
  iconEmojiMessageId: number;
  closed: boolean | null;
  closedMessageId: number;
  hidden: boolean | null;
  hiddenMessageId: number;
}

export function emptyMeta(): TopicMeta {
  return {
    name: null,
    nameRank: 0,
    nameMessageId: 0,
    iconColor: null,
    iconCustomEmojiId: null,
    iconEmojiMessageId: 0,
    closed: null,
    closedMessageId: 0,
    hidden: null,
    hiddenMessageId: 0,
  };
}

function setName(
  meta: TopicMeta,
  name: string | null | undefined,
  rank: NameRank,
  messageId: number,
): void {
  const n = name?.trim();
  if (!n) return;
  if (rank > meta.nameRank || (rank === meta.nameRank && messageId >= meta.nameMessageId)) {
    meta.name = n;
    meta.nameRank = rank;
    meta.nameMessageId = messageId;
  }
}

/**
 * Folds messages into per-topic metadata. Sources, best first (docs/API_CONTRACT.md §2):
 *  1. newest `forum_topic_edited.name`  2. `forum_topic_created.name`
 *  3. `reply_to_message.forum_topic_created.name` embedded in any message of the topic
 * Returns the same `Map` it was given (mutated) so callers can accumulate.
 */
export function foldTopicMeta(
  into: Map<number, TopicMeta>,
  messages: readonly MessageLike[],
): Map<number, TopicMeta> {
  const get = (id: number) => {
    let m = into.get(id);
    if (!m) {
      m = emptyMeta();
      into.set(id, m);
    }
    return m;
  };

  for (const m of messages) {
    const topic = effectiveTopic(m);

    const created = m.forum_topic_created;
    if (created) {
      const meta = get(m.message_id);
      setName(meta, created.name, 2, m.message_id);
      if (created.icon_color != null && meta.iconColor == null) meta.iconColor = created.icon_color;
      if (created.icon_custom_emoji_id && meta.iconEmojiMessageId === 0) {
        meta.iconCustomEmojiId = created.icon_custom_emoji_id;
      }
    }

    const edited = m.forum_topic_edited;
    if (edited) {
      const meta = get(topic);
      setName(meta, edited.name, 3, m.message_id);
      if (edited.icon_custom_emoji_id != null && m.message_id >= meta.iconEmojiMessageId) {
        meta.iconCustomEmojiId = edited.icon_custom_emoji_id || null;
        meta.iconEmojiMessageId = m.message_id;
      }
    }

    if (m.forum_topic_closed && m.message_id >= get(topic).closedMessageId) {
      const meta = get(topic);
      meta.closed = true;
      meta.closedMessageId = m.message_id;
    }
    if (m.forum_topic_reopened && m.message_id >= get(topic).closedMessageId) {
      const meta = get(topic);
      meta.closed = false;
      meta.closedMessageId = m.message_id;
    }
    if (m.general_forum_topic_hidden && m.message_id >= get(GENERAL_TOPIC_ID).hiddenMessageId) {
      const meta = get(GENERAL_TOPIC_ID);
      meta.hidden = true;
      meta.hiddenMessageId = m.message_id;
    }
    if (m.general_forum_topic_unhidden && m.message_id >= get(GENERAL_TOPIC_ID).hiddenMessageId) {
      const meta = get(GENERAL_TOPIC_ID);
      meta.hidden = false;
      meta.hiddenMessageId = m.message_id;
    }

    // The creation message embedded as `reply_to_message` names the topic even when the bot never
    // saw the creation itself.
    const r = m.reply_to_message;
    if (r?.forum_topic_created) {
      const meta = get(r.message_id);
      setName(meta, r.forum_topic_created.name, 1, r.message_id);
      if (r.forum_topic_created.icon_color != null && meta.iconColor == null) {
        meta.iconColor = r.forum_topic_created.icon_color;
      }
    }
  }
  return into;
}

export function topicDisplayName(
  topicId: number,
  serverName: string | null | undefined,
  derived: TopicMeta | undefined,
): string {
  const name = serverName?.trim() || derived?.name?.trim();
  if (name) return name;
  return topicId === GENERAL_TOPIC_ID ? 'General' : `Topic ${topicId}`;
}

export function isGeneral(topicId: number): boolean {
  return topicId === GENERAL_TOPIC_ID;
}

export function messageTopic(m: Message): number {
  return effectiveTopic(m);
}
