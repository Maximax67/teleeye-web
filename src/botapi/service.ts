import {
  formatDuration,
  formatFullDateTime,
  formatMoney,
  formatTimerSeconds,
  fromNano,
  plural,
} from '@/lib/format';
import { oneLine } from '@/lib/text';
import type { Chat, MessageLike, User } from './index';
import { chatLabel, fullName, userLabel } from './names';
import { MESSAGE_FIELD_NAMES } from './types.generated';
import { FIELD_CLASS, has, type MessageFieldName } from './kinds';

export type ServiceIcon =
  | 'users'
  | 'user-plus'
  | 'user-minus'
  | 'pencil'
  | 'image'
  | 'pin'
  | 'timer'
  | 'topic'
  | 'lock'
  | 'unlock'
  | 'video'
  | 'gift'
  | 'star'
  | 'card'
  | 'rocket'
  | 'check'
  | 'list'
  | 'link'
  | 'info'
  | 'ban';

export interface ServiceInfo {
  text: string;
  icon: ServiceIcon;
  /** a message the chip refers to (pinned message, checklist, suggested post) */
  target?: number | null;
  /** the field that produced the text */
  field: MessageFieldName;
}

export interface ServiceContext {
  chatType?: Chat['type'] | null;
}

function actor(m: MessageLike): string {
  if (m.from && m.sender_chat && m.from.is_bot) return chatLabel(m.sender_chat);
  if (m.from) return userLabel(m.from);
  if (m.sender_chat) return chatLabel(m.sender_chat);
  return 'Someone';
}

function names(users: readonly User[] | null | undefined): string {
  return (users ?? []).map(userLabel).join(', ');
}

const quote = (s: string | null | undefined) => (s ? `“${oneLine(s, 80)}”` : '');

/** Text for the one service field that is set. Exhaustive over `FIELD_CLASS === 'service'`. */
export function formatService(m: MessageLike, ctx: ServiceContext = {}): ServiceInfo | null {
  const who = actor(m);
  const noun =
    ctx.chatType === 'channel' ? 'channel' : ctx.chatType === 'private' ? 'chat' : 'group';
  const make = (
    field: MessageFieldName,
    text: string,
    icon: ServiceIcon,
    target?: number | null,
  ): ServiceInfo => ({
    field,
    text,
    icon,
    target: target ?? null,
  });

  if (has(m, 'new_chat_members')) {
    const members = m.new_chat_members ?? [];
    const self = members.length === 1 && m.from && members[0]?.id === m.from.id;
    return make(
      'new_chat_members',
      self || !m.from
        ? `${names(members) || who} joined the ${noun}`
        : `${who} added ${names(members)}`,
      'user-plus',
    );
  }
  if (has(m, 'left_chat_member')) {
    const left = m.left_chat_member;
    const self = left && m.from && left.id === m.from.id;
    return make(
      'left_chat_member',
      self || !m.from ? `${userLabel(left)} left the ${noun}` : `${who} removed ${userLabel(left)}`,
      'user-minus',
    );
  }
  if (has(m, 'chat_owner_left')) {
    const next = m.chat_owner_left?.new_owner;
    return make(
      'chat_owner_left',
      `${who} left the ${noun}${next ? `; ${userLabel(next)} is the new owner` : ''}`,
      'user-minus',
    );
  }
  if (has(m, 'chat_owner_changed')) {
    return make(
      'chat_owner_changed',
      `${userLabel(m.chat_owner_changed?.new_owner)} is now the owner of the ${noun}`,
      'users',
    );
  }
  if (has(m, 'new_chat_title')) {
    return make(
      'new_chat_title',
      `${who} changed the ${noun} name to ${quote(m.new_chat_title)}`,
      'pencil',
    );
  }
  if (has(m, 'new_chat_photo'))
    return make('new_chat_photo', `${who} changed the ${noun} photo`, 'image');
  if (has(m, 'delete_chat_photo'))
    return make('delete_chat_photo', `${who} removed the ${noun} photo`, 'image');
  if (has(m, 'group_chat_created'))
    return make('group_chat_created', `${who} created the group`, 'users');
  if (has(m, 'supergroup_chat_created'))
    return make('supergroup_chat_created', `${who} created the supergroup`, 'users');
  if (has(m, 'channel_chat_created'))
    return make('channel_chat_created', 'Channel created', 'users');
  if (has(m, 'message_auto_delete_timer_changed')) {
    const t = m.message_auto_delete_timer_changed?.message_auto_delete_time ?? 0;
    return make(
      'message_auto_delete_timer_changed',
      t > 0
        ? `${who} set messages to auto-delete in ${formatTimerSeconds(t)}`
        : `${who} turned off auto-delete`,
      'timer',
    );
  }
  if (has(m, 'migrate_to_chat_id'))
    return make('migrate_to_chat_id', `The group was upgraded to a supergroup`, 'users');
  if (has(m, 'migrate_from_chat_id'))
    return make('migrate_from_chat_id', `This supergroup was upgraded from a basic group`, 'users');
  if (has(m, 'pinned_message')) {
    const pinned = m.pinned_message;
    // an inaccessible message only carries chat, message_id and date = 0: no preview then
    const preview = pinned ? previewForPin(pinned as MessageLike) : '';
    return make(
      'pinned_message',
      `${who} pinned ${preview ? quote(preview) : 'a message'}`,
      'pin',
      pinned?.message_id,
    );
  }
  if (has(m, 'successful_payment')) {
    const p = m.successful_payment;
    return make(
      'successful_payment',
      `Payment of ${formatMoney(p?.total_amount ?? 0, p?.currency ?? '')} received${p?.is_recurring ? ' (subscription)' : ''}`,
      'card',
    );
  }
  if (has(m, 'refunded_payment')) {
    const p = m.refunded_payment;
    return make(
      'refunded_payment',
      `Payment of ${formatMoney(p?.total_amount ?? 0, p?.currency ?? '')} was refunded`,
      'card',
    );
  }
  if (has(m, 'users_shared')) {
    const users = m.users_shared?.users ?? [];
    const list = users
      .map((u) => fullName(u) || (u.username ? `@${u.username}` : `User ${u.user_id}`))
      .join(', ');
    return make(
      'users_shared',
      `${who} shared ${plural(users.length, 'user')}${list ? `: ${list}` : ''}`,
      'users',
    );
  }
  if (has(m, 'chat_shared')) {
    const c = m.chat_shared;
    return make('chat_shared', `${who} shared ${c?.title ? quote(c.title) : 'a chat'}`, 'users');
  }
  if (has(m, 'gift')) {
    const g = m.gift;
    return make(
      'gift',
      `${who} sent a gift${g?.gift?.star_count ? ` worth ${g.gift.star_count} ★` : ''}`,
      'gift',
    );
  }
  if (has(m, 'unique_gift')) {
    const g = m.unique_gift?.gift;
    return make(
      'unique_gift',
      `${who} ${m.unique_gift?.origin === 'upgrade' ? 'upgraded' : 'sent'} a unique gift${g ? ` ${quote(`${g.base_name} #${g.number}`)}` : ''}`,
      'gift',
    );
  }
  if (has(m, 'gift_upgrade_sent'))
    return make('gift_upgrade_sent', `${who} paid for a gift upgrade`, 'gift');
  if (has(m, 'connected_website'))
    return make('connected_website', `${who} logged in on ${m.connected_website}`, 'link');
  if (has(m, 'write_access_allowed')) {
    const w = m.write_access_allowed;
    return make(
      'write_access_allowed',
      w?.web_app_name
        ? `${who} allowed the bot to write after using ${w.web_app_name}`
        : `${who} allowed the bot to write to them`,
      'check',
    );
  }
  if (has(m, 'passport_data'))
    return make('passport_data', `${who} sent Telegram Passport data`, 'lock');
  if (has(m, 'proximity_alert_triggered')) {
    const p = m.proximity_alert_triggered;
    return make(
      'proximity_alert_triggered',
      `${userLabel(p?.traveler)} is now within ${p?.distance ?? '?'} m of ${userLabel(p?.watcher)}`,
      'info',
    );
  }
  if (has(m, 'boost_added')) {
    const n = m.boost_added?.boost_count ?? 1;
    return make('boost_added', `${who} boosted the ${noun} ${plural(n, 'time')}`, 'rocket');
  }
  if (has(m, 'chat_background_set'))
    return make('chat_background_set', `${who} set a new chat background`, 'image');
  if (has(m, 'checklist_tasks_done')) {
    const d = m.checklist_tasks_done;
    const done = d?.marked_as_done_task_ids?.length ?? 0;
    const undone = d?.marked_as_not_done_task_ids?.length ?? 0;
    const parts = [
      done ? `marked ${plural(done, 'task')} as done` : '',
      undone ? `marked ${plural(undone, 'task')} as not done` : '',
    ].filter(Boolean);
    return make(
      'checklist_tasks_done',
      `${who} ${parts.join(' and ') || 'updated the checklist'}`,
      'check',
      d?.checklist_message?.message_id,
    );
  }
  if (has(m, 'checklist_tasks_added')) {
    const a = m.checklist_tasks_added;
    return make(
      'checklist_tasks_added',
      `${who} added ${plural(a?.tasks?.length ?? 0, 'task')} to the checklist`,
      'list',
      a?.checklist_message?.message_id,
    );
  }
  if (has(m, 'community_chat_added'))
    return make(
      'community_chat_added',
      `${who} added this chat to the community ${quote(m.community_chat_added?.community?.name)}`,
      'users',
    );
  if (has(m, 'community_chat_joined'))
    return make(
      'community_chat_joined',
      `${who} joined from the community ${quote(m.community_chat_joined?.community?.name)}`,
      'user-plus',
    );
  if (has(m, 'community_chat_removed'))
    return make(
      'community_chat_removed',
      `${who} removed this chat from its community`,
      'user-minus',
    );
  if (has(m, 'direct_message_price_changed')) {
    const d = m.direct_message_price_changed;
    return make(
      'direct_message_price_changed',
      d?.are_direct_messages_enabled
        ? `Direct messages are now enabled${d.direct_message_star_count ? ` for ${d.direct_message_star_count} ★ each` : ''}`
        : 'Direct messages were disabled',
      'star',
    );
  }
  if (has(m, 'forum_topic_created'))
    return make(
      'forum_topic_created',
      `Topic ${quote(m.forum_topic_created?.name)} was created`,
      'topic',
    );
  if (has(m, 'forum_topic_edited')) {
    const e = m.forum_topic_edited;
    const parts = [
      e?.name ? `renamed the topic to ${quote(e.name)}` : '',
      e?.icon_custom_emoji_id !== undefined && e?.icon_custom_emoji_id !== null
        ? 'changed the topic icon'
        : '',
    ].filter(Boolean);
    return make(
      'forum_topic_edited',
      `${who} ${parts.join(' and ') || 'edited the topic'}`,
      'pencil',
    );
  }
  if (has(m, 'forum_topic_closed'))
    return make('forum_topic_closed', `${who} closed the topic`, 'lock');
  if (has(m, 'forum_topic_reopened'))
    return make('forum_topic_reopened', `${who} reopened the topic`, 'unlock');
  if (has(m, 'general_forum_topic_hidden'))
    return make('general_forum_topic_hidden', `${who} hid the General topic`, 'lock');
  if (has(m, 'general_forum_topic_unhidden'))
    return make('general_forum_topic_unhidden', `${who} unhid the General topic`, 'unlock');
  if (has(m, 'giveaway_created')) {
    const s = m.giveaway_created?.prize_star_count;
    return make('giveaway_created', `A giveaway was created${s ? ` (${s} ★ prize)` : ''}`, 'gift');
  }
  if (has(m, 'giveaway_completed')) {
    const g = m.giveaway_completed;
    return make(
      'giveaway_completed',
      `The giveaway ended with ${plural(g?.winner_count ?? 0, 'winner')}`,
      'gift',
      g?.giveaway_message?.message_id,
    );
  }
  if (has(m, 'managed_bot_created'))
    return make(
      'managed_bot_created',
      `${who} created the bot ${m.managed_bot_created?.bot?.username ? `@${m.managed_bot_created.bot.username}` : ''}`.trim(),
      'users',
    );
  if (has(m, 'paid_message_price_changed')) {
    const n = m.paid_message_price_changed?.paid_message_star_count ?? 0;
    return make(
      'paid_message_price_changed',
      n ? `Messages to this chat now cost ${n} ★` : 'Messages to this chat are now free',
      'star',
    );
  }
  if (has(m, 'paid_messages_waived'))
    return make('paid_messages_waived', `${who} can message without paying`, 'star');
  if (has(m, 'poll_option_added')) {
    const o = m.poll_option_added;
    return make(
      'poll_option_added',
      `${who} added the option ${quote(o?.option_text)} to the poll`,
      'list',
      o?.poll_message?.message_id,
    );
  }
  if (has(m, 'poll_option_deleted')) {
    const o = m.poll_option_deleted;
    return make(
      'poll_option_deleted',
      `${who} removed the option ${quote(o?.option_text)} from the poll`,
      'list',
      o?.poll_message?.message_id,
    );
  }
  if (has(m, 'suggested_post_approved')) {
    const p = m.suggested_post_approved;
    return make(
      'suggested_post_approved',
      `The suggested post was approved${p?.send_date ? ` and will be published ${formatFullDateTime(p.send_date)}` : ''}`,
      'check',
      p?.suggested_post_message?.message_id,
    );
  }
  if (has(m, 'suggested_post_approval_failed')) {
    const p = m.suggested_post_approval_failed;
    return make(
      'suggested_post_approval_failed',
      `Approval of the suggested post failed: ${formatMoney(p?.price?.amount ?? 0, p?.price?.currency ?? '')} could not be charged`,
      'ban',
      p?.suggested_post_message?.message_id,
    );
  }
  if (has(m, 'suggested_post_declined')) {
    const p = m.suggested_post_declined;
    return make(
      'suggested_post_declined',
      `The suggested post was declined${p?.comment ? `: ${quote(p.comment)}` : ''}`,
      'ban',
      p?.suggested_post_message?.message_id,
    );
  }
  if (has(m, 'suggested_post_paid')) {
    const p = m.suggested_post_paid;
    const amount = p?.star_amount
      ? `${p.star_amount.amount} ★`
      : formatMoney(p?.amount ?? 0, p?.currency ?? '');
    return make(
      'suggested_post_paid',
      `Payment for the suggested post received: ${amount}`,
      'card',
      p?.suggested_post_message?.message_id,
    );
  }
  if (has(m, 'suggested_post_refunded')) {
    const p = m.suggested_post_refunded;
    return make(
      'suggested_post_refunded',
      `The suggested post was refunded (${(p?.reason ?? '').replaceAll('_', ' ')})`,
      'card',
      p?.suggested_post_message?.message_id,
    );
  }
  if (has(m, 'ton_wallet_transfer')) {
    const t = m.ton_wallet_transfer;
    // the sign of the amount is the direction
    const outgoing = !!t?.amount?.startsWith('-');
    const amount = fromNano(t?.amount?.replace(/^-/, ''));
    return make(
      'ton_wallet_transfer',
      `${outgoing ? 'Outgoing TON' : 'TON'} transfer${amount ? `: ${amount} TON` : ''}${t?.comment ? ` ${quote(t.comment)}` : ''}`,
      'card',
    );
  }
  if (has(m, 'video_chat_scheduled')) {
    return make(
      'video_chat_scheduled',
      `Video chat scheduled for ${formatFullDateTime(m.video_chat_scheduled?.start_date ?? 0)}`,
      'video',
    );
  }
  if (has(m, 'video_chat_started'))
    return make('video_chat_started', 'Video chat started', 'video');
  if (has(m, 'video_chat_ended')) {
    return make(
      'video_chat_ended',
      `Video chat ended (${formatDuration(m.video_chat_ended?.duration)})`,
      'video',
    );
  }
  if (has(m, 'video_chat_participants_invited')) {
    return make(
      'video_chat_participants_invited',
      `${who} invited ${names(m.video_chat_participants_invited?.users)} to the video chat`,
      'video',
    );
  }
  if (has(m, 'web_app_data'))
    return make('web_app_data', `${who} sent data from a web app`, 'link');
  return null;
}

function previewForPin(pinned: MessageLike): string {
  const t = (pinned.text ?? pinned.caption ?? '').trim();
  if (t) return oneLine(t, 60);
  if (pinned.photo?.length) return 'Photo';
  if (pinned.video) return 'Video';
  if (pinned.document) return pinned.document.file_name ?? 'File';
  if (pinned.sticker) return 'Sticker';
  if (pinned.poll) return pinned.poll.question;
  return '';
}

/** Every service field the formatter can produce text for (checked against FIELD_CLASS in tests). */
export const SERVICE_FIELDS: MessageFieldName[] = MESSAGE_FIELD_NAMES.filter(
  (f) => FIELD_CLASS[f] === 'service',
);
