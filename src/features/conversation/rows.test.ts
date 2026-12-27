import { describe, expect, it } from 'vitest';
import type { Message } from '@/botapi';
import { buildRows, type MessageRow, type RowContext } from './rows';

const NOW = new Date('2026-03-10T12:00:00Z');
const t = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

let seq = 0;
function msg(over: Partial<Message> & { message_id?: number } = {}): Message {
  const id = over.message_id ?? ++seq;
  return {
    message_id: id,
    date: t('2026-03-10T10:00:00Z') + id,
    text: `m${id}`,
    from: { id: 1, is_bot: false, first_name: 'A' },
    ...over,
  } as Message;
}

const ctx = (over: Partial<RowContext> = {}): RowContext => ({
  chatType: 'supergroup',
  myBotIds: new Set([900]),
  chatBotIds: [900],
  dividerAfter: null,
  dividerCount: 0,
  labelTopics: false,
  now: NOW,
  ...over,
});

const messagesOf = (r: ReturnType<typeof buildRows>) =>
  r.rows.filter((x): x is MessageRow => x.type === 'message');

describe('buildRows', () => {
  it('adds one day separator per day, including before the first message', () => {
    const a = msg({ message_id: 1, date: t('2026-03-09T10:00:00Z') });
    const b = msg({ message_id: 2, date: t('2026-03-10T10:00:00Z') });
    const c = msg({ message_id: 3, date: t('2026-03-10T11:00:00Z') });
    const { rows } = buildRows([a, b, c], [], ctx());
    expect(rows.map((r) => r.type)).toEqual(['day', 'message', 'day', 'message', 'message']);
    expect(rows[0]).toMatchObject({ label: 'Yesterday' });
    expect(rows[2]).toMatchObject({ label: 'Today' });
  });

  it('groups consecutive messages of one sender and splits on sender, outgoing and time gaps', () => {
    const u2 = { id: 2, is_bot: false, first_name: 'B' };
    const base = t('2026-03-10T10:00:00Z');
    const list = [
      msg({ message_id: 1, date: base }),
      msg({ message_id: 2, date: base + 30 }),
      msg({ message_id: 3, date: base + 60, from: u2 }),
      msg({ message_id: 4, date: base + 90, from: u2 }),
      msg({ message_id: 5, date: base + 90 + 600, from: u2 }),
    ];
    const rows = messagesOf(buildRows(list, [], ctx()));
    expect(rows.map((r) => [r.first, r.last])).toEqual([
      [true, false],
      [false, true],
      [true, false],
      [false, true],
      [true, true],
    ]);
  });

  it('shows names and avatars in group chats only, avatar on the last bubble of a run', () => {
    const list = [msg({ message_id: 1 }), msg({ message_id: 2 })];
    const group = messagesOf(buildRows(list, [], ctx()));
    expect(group.map((r) => r.showName)).toEqual([true, false]);
    expect(group.map((r) => r.avatar)).toEqual(['space', 'show']);
    const dm = messagesOf(buildRows(list, [], ctx({ chatType: 'private' })));
    expect(dm.map((r) => r.showName)).toEqual([false, false]);
    expect(dm.map((r) => r.avatar)).toEqual(['none', 'none']);
  });

  it('treats messages of our bots as outgoing and names them only when several bots talk', () => {
    const mine = msg({ message_id: 1, from: { id: 900, is_bot: true, first_name: 'Me' } });
    const one = messagesOf(buildRows([mine], [], ctx()));
    expect(one[0]).toMatchObject({ outgoing: true, showName: false, avatar: 'none' });
    const many = messagesOf(buildRows([mine], [], ctx({ chatBotIds: [900, 901] })));
    expect(many[0]?.showName).toBe(true);
  });

  it('merges a media group into one album row and keeps its caption holder as the face', () => {
    const g = {
      media_group_id: 'g1',
      photo: [{ file_unique_id: 'x', width: 10, height: 10 }],
      text: undefined,
    };
    const a = msg({ message_id: 10, ...g });
    const b = msg({ message_id: 11, ...g, caption: 'hello' });
    const c = msg({ message_id: 12, ...g });
    const other = msg({ message_id: 13 });
    const built = buildRows([a, b, c, other], [], ctx());
    const rows = messagesOf(built);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ key: 'm10', ids: [10, 11, 12] });
    expect(rows[0]?.message.message_id).toBe(11);
    expect(rows[0]?.album).toHaveLength(3);
    expect(built.keyOf.get(12)).toBe('m10');
  });

  it('does not merge a lone media-group member', () => {
    const only = msg({
      message_id: 5,
      media_group_id: 'g',
      photo: [{ file_unique_id: 'x', width: 1, height: 1 }],
      text: undefined,
    });
    const rows = messagesOf(buildRows([only], [], ctx()));
    expect(rows[0]?.album).toBeNull();
  });

  it('breaks runs at service messages and renders them as service rows', () => {
    const a = msg({ message_id: 1 });
    const s = msg({ message_id: 2, text: undefined, new_chat_title: 'New title' });
    const b = msg({ message_id: 3 });
    const { rows } = buildRows([a, s, b], [], ctx());
    expect(rows.map((r) => r.type)).toEqual(['day', 'message', 'service', 'message']);
    const m = rows.filter((r): r is MessageRow => r.type === 'message');
    expect(m.map((r) => r.first)).toEqual([true, true]);
  });

  it('places the unread bar before the first incoming message after the pointer', () => {
    const mine = { id: 900, is_bot: true, first_name: 'Me' };
    const list = [
      msg({ message_id: 1 }),
      msg({ message_id: 2 }),
      msg({ message_id: 3, from: mine }),
      msg({ message_id: 4 }),
      msg({ message_id: 5 }),
    ];
    const built = buildRows(list, [], ctx({ dividerAfter: 2, dividerCount: 2 }));
    expect(built.dividerKey).toBe('unread');
    const types = built.rows.map((r) =>
      r.type === 'message' ? `m${r.message.message_id}` : r.type,
    );
    expect(types).toEqual(['day', 'm1', 'm2', 'm3', 'divider', 'm4', 'm5']);
  });

  it('has no unread bar when everything after the pointer is ours or the pointer is unknown', () => {
    const mine = { id: 900, is_bot: true, first_name: 'Me' };
    const list = [msg({ message_id: 1 }), msg({ message_id: 2, from: mine })];
    expect(buildRows(list, [], ctx({ dividerAfter: 1 })).dividerKey).toBeNull();
    expect(buildRows(list, [], ctx({ dividerAfter: null })).dividerKey).toBeNull();
  });

  it('appends pending messages as outgoing rows keyed by their temp id', () => {
    const real = msg({ message_id: 1 });
    const optimistic = msg({
      message_id: -1,
      from: { id: 900, is_bot: true, first_name: 'Me' },
      date: real.date + 5,
    });
    const pending = {
      tempId: -1,
      message: optimistic,
      status: 'sending',
      error: null,
      body: { text: 'x' },
    } as never;
    const rows = messagesOf(buildRows([real], [pending], ctx()));
    expect(rows[1]).toMatchObject({ key: 'p-1', outgoing: true });
    expect(rows[1]?.pending).not.toBeNull();
  });

  it('labels topics in the whole-chat view when the topic changes', () => {
    const a = msg({ message_id: 1, is_topic_message: true, message_thread_id: 5 });
    const b = msg({ message_id: 2, is_topic_message: true, message_thread_id: 5 });
    const c = msg({ message_id: 3, is_topic_message: true, message_thread_id: 7 });
    const d = msg({ message_id: 4 });
    const { rows } = buildRows([a, b, c, d], [], ctx({ labelTopics: true }));
    const labels = rows
      .filter((r) => r.type === 'topic')
      .map((r) => (r.type === 'topic' ? r.topicId : 0));
    expect(labels).toEqual([5, 7, 1]);
  });
});
