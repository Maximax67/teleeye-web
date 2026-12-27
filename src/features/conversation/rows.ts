import type { ChatType } from '@/api';
import type { Message } from '@/botapi';
import { albumKind, contentKind } from '@/botapi/kinds';
import { senderOf } from '@/botapi/names';
import { dayKey, formatDayLabel } from '@/lib/format';
import { isOutgoingMessage } from '@/lib/own';
import { effectiveTopic } from '@/lib/topics';
import type { PendingMessage } from '@/stores/messages';

export interface RowContext {
  chatType: ChatType | null;
  myBotIds: ReadonlySet<number>;
  chatBotIds: readonly number[];
  /** read pointer when the conversation was opened; the "new messages" bar goes after it */
  dividerAfter: number | null;
  dividerCount: number;
  /** whole-chat view of a forum: label the topic whenever it changes */
  labelTopics: boolean;
  now?: Date;
}

export interface MessageRow {
  type: 'message';
  key: string;
  message: Message;
  /** every member when the row is an album, else null */
  album: Message[] | null;
  first: boolean;
  last: boolean;
  outgoing: boolean;
  showName: boolean;
  avatar: 'none' | 'space' | 'show';
  pending: PendingMessage | null;
  /** ids of every message the row shows (jump targets, read tracking) */
  ids: number[];
}

export type Row =
  | { type: 'day'; key: string; label: string }
  | { type: 'divider'; key: 'unread'; count: number }
  | { type: 'topic'; key: string; topicId: number }
  | { type: 'service'; key: string; message: Message; ids: number[] }
  | MessageRow;

export interface BuiltRows {
  rows: Row[];
  /** message id → key of the row that shows it */
  keyOf: Map<number, string>;
  /** key of the unread bar, when there is one */
  dividerKey: string | null;
}

const RUN_GAP_SECONDS = 5 * 60;

interface Item {
  m: Message;
  pending: PendingMessage | null;
}

/**
 * Turns an ordered list of messages into the rows the list renders: day separators, the unread bar,
 * service chips, albums and grouped bubbles. Pure: no store access, easy to test.
 */
export function buildRows(
  messages: readonly Message[],
  pending: readonly PendingMessage[],
  ctx: RowContext,
): BuiltRows {
  const items: Item[] = [
    ...messages.map((m) => ({ m, pending: null })),
    ...pending.map((p) => ({ m: p.message, pending: p })),
  ];
  const rows: Row[] = [];
  const keyOf = new Map<number, string>();
  const groupChat = ctx.chatType === 'group' || ctx.chatType === 'supergroup';
  const multiBot = ctx.chatBotIds.length > 1;
  let prevDay: string | null = null;
  let prevTopic: number | null = null;
  let dividerKey: string | null = null;
  let run: { sender: string; outgoing: boolean; date: number; topic: number } | null = null;
  let lastRow: MessageRow | null = null;

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i] as Item;
    const m = item.m;
    const day = dayKey(m.date);
    let breakRun = false;
    if (day !== prevDay) {
      rows.push({ type: 'day', key: `d${day}`, label: formatDayLabel(m.date, ctx.now) });
      prevDay = day;
      breakRun = true;
    }
    const outgoing = isOutgoingMessage(m, ctx.myBotIds, ctx.chatBotIds);

    if (
      dividerKey == null &&
      ctx.dividerAfter != null &&
      m.message_id > ctx.dividerAfter &&
      !outgoing &&
      contentKind(m) !== 'service'
    ) {
      rows.push({ type: 'divider', key: 'unread', count: ctx.dividerCount });
      dividerKey = 'unread';
      breakRun = true;
    }

    if (contentKind(m) === 'service') {
      const key = `m${m.message_id}`;
      rows.push({ type: 'service', key, message: m, ids: [m.message_id] });
      keyOf.set(m.message_id, key);
      run = null;
      lastRow = null;
      continue;
    }

    const topic = effectiveTopic(m);
    if (ctx.labelTopics && topic !== prevTopic) {
      rows.push({ type: 'topic', key: `t${m.message_id}`, topicId: topic });
      breakRun = true;
    }
    prevTopic = topic;

    // albums: consecutive messages of the same media group and kind
    let members: Message[] | null = null;
    const kind = albumKind(m);
    if (kind && !item.pending) {
      const group = m.media_group_id;
      let j = i + 1;
      while (j < items.length) {
        const next = items[j] as Item;
        if (next.pending || next.m.media_group_id !== group || albumKind(next.m) !== kind) break;
        j += 1;
      }
      if (j - i > 1) {
        members = items.slice(i, j).map((x) => x.m);
        i = j - 1;
      }
    }
    const last = members ? (members[members.length - 1] as Message) : m;
    // an album shows its caption from whichever member has one; that message is the row's face
    const face = members ? (members.find((x) => x.caption?.trim()) ?? m) : m;

    const sender = senderOf(m).key;
    const same =
      !breakRun &&
      run != null &&
      run.sender === sender &&
      run.outgoing === outgoing &&
      Math.abs(m.date - run.date) < RUN_GAP_SECONDS &&
      run.topic === topic;
    if (same && lastRow) lastRow.last = false;
    const row: MessageRow = {
      type: 'message',
      key: item.pending
        ? `p${item.pending.tempId}`
        : `m${(members ? (members[0] as Message) : m).message_id}`,
      message: face,
      album: members,
      first: !same,
      last: true,
      outgoing,
      showName: false,
      avatar: 'none',
      pending: item.pending,
      ids: members ? members.map((x) => x.message_id) : [m.message_id],
    };
    rows.push(row);
    for (const id of row.ids) keyOf.set(id, row.key);
    run = { sender, outgoing, date: last.date, topic };
    lastRow = row;
  }

  for (const r of rows) {
    if (r.type !== 'message') continue;
    if (r.outgoing) {
      r.showName = r.first && groupChat && multiBot;
    } else {
      r.showName = r.first && groupChat;
      r.avatar = groupChat ? (r.last ? 'show' : 'space') : 'none';
    }
  }
  return { rows, keyOf, dividerKey };
}

/** Last message id a row shows (what "seen" means for read tracking). */
export function lastIdOf(row: Row): number | null {
  if (row.type === 'message' || row.type === 'service') return row.ids[row.ids.length - 1] ?? null;
  return null;
}
