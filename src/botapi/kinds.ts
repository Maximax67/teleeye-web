import { MESSAGE_FIELD_NAMES, type MessageLike } from './index';

export type MessageFieldName = (typeof MESSAGE_FIELD_NAMES)[number];

/**
 * How the UI treats each field of the Bot API `Message`:
 *  - content: what the bubble is made of (text, media, polls …)
 *  - service: the message is a service event, shown as a centred chip
 *  - chrome:  decoration around the content (reply quote, forward header, signature, keyboard …)
 *  - meta:    identifiers and routing data that never render
 *
 * Typed as an exhaustive record: when `pnpm gen:botapi` brings a new field, `tsc` fails here until
 * somebody decides how to show it. (`kinds.test.ts` re-checks it against the spec at runtime.)
 */
export type FieldClass = 'content' | 'service' | 'chrome' | 'meta';

export const FIELD_CLASS: Record<MessageFieldName, FieldClass> = {
  message_id: 'meta',
  message_thread_id: 'meta',
  direct_messages_topic: 'meta',
  from: 'chrome',
  sender_chat: 'chrome',
  sender_boost_count: 'chrome',
  sender_business_bot: 'chrome',
  sender_tag: 'chrome',
  receiver_user: 'meta',
  ephemeral_message_id: 'meta',
  date: 'meta',
  guest_query_id: 'meta',
  business_connection_id: 'meta',
  chat: 'meta',
  forward_origin: 'chrome',
  is_topic_message: 'meta',
  is_automatic_forward: 'chrome',
  reply_to_message: 'chrome',
  external_reply: 'chrome',
  quote: 'chrome',
  reply_to_story: 'chrome',
  reply_to_checklist_task_id: 'chrome',
  reply_to_poll_option_id: 'chrome',
  via_bot: 'chrome',
  guest_bot_caller_user: 'chrome',
  guest_bot_caller_chat: 'chrome',
  edit_date: 'chrome',
  has_protected_content: 'chrome',
  is_from_offline: 'meta',
  is_paid_post: 'chrome',
  media_group_id: 'chrome',
  author_signature: 'chrome',
  paid_star_count: 'chrome',
  text: 'content',
  entities: 'content',
  link_preview_options: 'chrome',
  suggested_post_info: 'chrome',
  effect_id: 'meta',
  rich_message: 'content',
  animation: 'content',
  audio: 'content',
  document: 'content',
  live_photo: 'content',
  paid_media: 'content',
  photo: 'content',
  sticker: 'content',
  story: 'content',
  video: 'content',
  video_note: 'content',
  voice: 'content',
  widget: 'content',
  caption: 'content',
  caption_entities: 'content',
  show_caption_above_media: 'content',
  has_media_spoiler: 'content',
  checklist: 'content',
  contact: 'content',
  dice: 'content',
  game: 'content',
  poll: 'content',
  venue: 'content',
  location: 'content',
  new_chat_members: 'service',
  left_chat_member: 'service',
  chat_owner_left: 'service',
  chat_owner_changed: 'service',
  new_chat_title: 'service',
  new_chat_photo: 'service',
  delete_chat_photo: 'service',
  group_chat_created: 'service',
  supergroup_chat_created: 'service',
  channel_chat_created: 'service',
  message_auto_delete_timer_changed: 'service',
  migrate_to_chat_id: 'service',
  migrate_from_chat_id: 'service',
  pinned_message: 'service',
  invoice: 'content',
  successful_payment: 'service',
  refunded_payment: 'service',
  users_shared: 'service',
  chat_shared: 'service',
  gift: 'service',
  unique_gift: 'service',
  gift_upgrade_sent: 'service',
  connected_website: 'service',
  write_access_allowed: 'service',
  passport_data: 'service',
  proximity_alert_triggered: 'service',
  boost_added: 'service',
  chat_background_set: 'service',
  checklist_tasks_done: 'service',
  checklist_tasks_added: 'service',
  community_chat_added: 'service',
  community_chat_joined: 'service',
  community_chat_removed: 'service',
  direct_message_price_changed: 'service',
  forum_topic_created: 'service',
  forum_topic_edited: 'service',
  forum_topic_closed: 'service',
  forum_topic_reopened: 'service',
  general_forum_topic_hidden: 'service',
  general_forum_topic_unhidden: 'service',
  giveaway_created: 'service',
  giveaway: 'content',
  giveaway_winners: 'content',
  giveaway_completed: 'service',
  managed_bot_created: 'service',
  paid_message_price_changed: 'service',
  paid_messages_waived: 'service',
  poll_option_added: 'service',
  poll_option_deleted: 'service',
  suggested_post_approved: 'service',
  suggested_post_approval_failed: 'service',
  suggested_post_declined: 'service',
  suggested_post_paid: 'service',
  suggested_post_refunded: 'service',
  ton_wallet_transfer: 'service',
  video_chat_scheduled: 'service',
  video_chat_started: 'service',
  video_chat_ended: 'service',
  video_chat_participants_invited: 'service',
  web_app_data: 'service',
  reply_markup: 'chrome',
};

export type ContentKind =
  | 'text'
  | 'photo'
  | 'live_photo'
  | 'video'
  | 'animation'
  | 'audio'
  | 'voice'
  | 'video_note'
  | 'document'
  | 'sticker'
  | 'paid_media'
  | 'venue'
  | 'location'
  | 'contact'
  | 'poll'
  | 'dice'
  | 'checklist'
  | 'story'
  | 'invoice'
  | 'game'
  | 'giveaway'
  | 'giveaway_winners'
  | 'rich_message'
  | 'widget'
  | 'service'
  | 'unknown';

/** Present = not null/undefined/false/''/[] (an empty object counts: `forum_topic_closed: {}` is real). */
export function has(m: MessageLike, key: MessageFieldName): boolean {
  const v = (m as unknown as Record<string, unknown>)[key];
  if (v == null || v === false || v === '') return false;
  if (Array.isArray(v) && v.length === 0) return false;
  return true;
}

export function serviceFields(m: MessageLike): MessageFieldName[] {
  return MESSAGE_FIELD_NAMES.filter((f) => FIELD_CLASS[f] === 'service' && has(m, f));
}

/**
 * Order matters: an animation also carries `document`, a venue also carries `location`, a live photo
 * also carries `photo` (Bot API compatibility), so the specific kinds are tested first.
 */
const ORDER: [MessageFieldName, ContentKind][] = [
  ['live_photo', 'live_photo'],
  ['animation', 'animation'],
  ['video', 'video'],
  ['video_note', 'video_note'],
  ['voice', 'voice'],
  ['audio', 'audio'],
  ['photo', 'photo'],
  ['sticker', 'sticker'],
  ['paid_media', 'paid_media'],
  ['document', 'document'],
  ['venue', 'venue'],
  ['location', 'location'],
  ['contact', 'contact'],
  ['poll', 'poll'],
  ['dice', 'dice'],
  ['checklist', 'checklist'],
  ['story', 'story'],
  ['invoice', 'invoice'],
  ['game', 'game'],
  ['giveaway', 'giveaway'],
  ['giveaway_winners', 'giveaway_winners'],
  ['rich_message', 'rich_message'],
  ['widget', 'widget'],
];

export function contentKind(m: MessageLike): ContentKind {
  if (serviceFields(m).length) return 'service';
  for (const [field, kind] of ORDER) if (has(m, field)) return kind;
  if (has(m, 'text')) return 'text';
  // a caption-only edit or an empty shell: show what we know instead of an empty bubble
  return has(m, 'caption') ? 'text' : 'unknown';
}

/** Fields that carry information the bubble might not show (the "unknown" fallback card). */
export function presentFields(m: MessageLike): string[] {
  const out: string[] = [];
  for (const key of Object.keys(m)) {
    const cls = (FIELD_CLASS as Record<string, FieldClass | undefined>)[key];
    if (cls === 'meta') continue;
    if (has(m, key as MessageFieldName)) out.push(key);
  }
  return out;
}

/** Media that can be grouped into an album by `media_group_id`. */
export function albumKind(m: MessageLike): 'visual' | 'document' | 'audio' | null {
  if (!m.media_group_id) return null;
  const kind = contentKind(m);
  if (kind === 'photo' || kind === 'video' || kind === 'live_photo') return 'visual';
  if (kind === 'document') return 'document';
  if (kind === 'audio') return 'audio';
  return null;
}
