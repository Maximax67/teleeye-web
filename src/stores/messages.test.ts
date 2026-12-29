import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ApiModule from '@/api';
import {
  ApiError,
  type ChatDto,
  type MessagesPage,
  type MessagesQuery,
  type SendMessageBody,
} from '@/api';
import type { Message } from '@/botapi';
import { resetAllData } from '@/lib/reset';
import { scopeKey, type Scope } from '@/lib/scope';
import { useChats } from './chats';
import { useMessages } from './messages';
import { markRead } from './read';
import { useSettings } from './settings';

const CHAT = -100500;
const scope: Scope = { chatId: CHAT, thread: null };
const key = scopeKey(scope);

/** A tiny in-memory server with the paging rules of `GET /chats/{id}/messages`. */
const server = {
  messages: [] as Message[],
  sendError: null as Error | null,
  read: [] as number[],
};

const msg = (id: number, text = `m${id}`): Message => ({
  message_id: id,
  date: 1_700_000_000 + id,
  text,
});

function page(q: MessagesQuery): MessagesPage {
  const limit = q.limit ?? 50;
  const all = server.messages;
  let items: Message[];
  if (q.after_id != null)
    items = all.filter((m) => m.message_id > (q.after_id as number)).slice(0, limit);
  else if (q.before_id != null)
    items = all.filter((m) => m.message_id < (q.before_id as number)).slice(-limit);
  else items = all.slice(-limit);
  const first = items[0]?.message_id ?? 0;
  const last = items[items.length - 1]?.message_id ?? 0;
  return {
    items,
    has_more_older: all.some((m) => m.message_id < first),
    has_more_newer: all.some((m) => m.message_id > last),
  };
}

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof ApiModule>()),
  getApi: () => ({
    chats: {
      messages: (_chat: number, q: MessagesQuery) => Promise.resolve(page(q)),
      send: (_chat: number, body: SendMessageBody) => {
        if (server.sendError) return Promise.reject(server.sendError);
        const real = msg((server.messages.at(-1)?.message_id ?? 0) + 1, body.text);
        server.messages.push(real);
        return Promise.resolve(real);
      },
      markRead: (_chat: number, body: { message_id: number; message_thread_id: number }) => {
        server.read.push(body.message_id);
        return Promise.resolve({
          message_thread_id: body.message_thread_id,
          last_read_message_id: body.message_id,
          unread_count: 0,
          thread_unread_count: 0,
        });
      },
    },
  }),
}));

const ids = () => useMessages.getState().windows[key]?.ids;
const pending = () => useMessages.getState().pending[key] ?? [];

beforeEach(() => {
  resetAllData();
  server.messages = Array.from({ length: 120 }, (_, i) => msg(i + 1));
  server.sendError = null;
  server.read = [];
  const chat: ChatDto = {
    id: CHAT,
    type: 'supergroup',
    title: 'T',
    can_send: true,
    send_bot_ids: [7],
  };
  useChats.setState({ byId: { [CHAT]: chat } });
});

describe('message store', () => {
  it('opens on the newest page and loads older ones without gaps or duplicates', async () => {
    await useMessages.getState().open(scope);
    expect(ids()?.[0]).toBe(71);
    expect(ids()?.at(-1)).toBe(120);
    expect(useMessages.getState().windows[key]).toMatchObject({
      status: 'ready',
      hasOlder: true,
      hasNewer: false,
    });

    await useMessages.getState().loadOlder(scope);
    expect(ids()?.[0]).toBe(21);
    expect(new Set(ids()).size).toBe(ids()?.length);
  });

  it('catches up with everything that arrived, even more than one page', async () => {
    await useMessages.getState().open(scope);
    for (let id = 121; id <= 420; id += 1) server.messages.push(msg(id));
    await useMessages.getState().pollTail(scope);
    expect(ids()?.at(-1)).toBe(420);
    expect(useMessages.getState().windows[key]?.hasNewer).toBe(false);
    const list = ids() as number[];
    expect(list.every((id, i) => i === 0 || id === (list[i - 1] as number) + 1)).toBe(true);
  });

  it('fetches one page for a reader who scrolled up and leaves the rest to scrolling', async () => {
    await useMessages.getState().open(scope);
    useMessages.getState().setAtBottom(scope, false);
    for (let id = 121; id <= 420; id += 1) server.messages.push(msg(id));
    await useMessages.getState().pollTail(scope);
    expect(ids()?.at(-1)).toBe(320);
    expect(useMessages.getState().windows[key]?.hasNewer).toBe(true);
    await useMessages.getState().loadNewer(scope);
    expect(ids()?.at(-1)).toBeGreaterThan(320);
  });

  it('replaces the optimistic bubble with the sent message exactly once', async () => {
    await useMessages.getState().open(scope);
    const sending = useMessages.getState().send(scope, { text: 'hello' });
    expect(pending()).toMatchObject([{ status: 'sending', message: { text: 'hello' } }]);
    await sending;
    // the poll delivers the same message again
    await useMessages.getState().pollTail(scope);
    expect(pending()).toEqual([]);
    expect(ids()?.filter((id) => id === 121)).toHaveLength(1);
  });

  it('keeps a failed message with the reason until it is retried or discarded', async () => {
    await useMessages.getState().open(scope);
    server.sendError = new ApiError(403, 'The bot was kicked from the group');
    await useMessages.getState().send(scope, { text: 'first' });
    await useMessages.getState().send(scope, { text: 'second' });
    expect(pending().map((p) => p.status)).toEqual(['failed', 'failed']);
    expect(pending()[0]?.error).toContain('kicked');

    useMessages.getState().discardPending(scope, pending()[1]?.tempId as number);
    server.sendError = null;
    await useMessages.getState().retrySend(scope, pending()[0]?.tempId as number);
    expect(pending()).toEqual([]);
    expect(server.messages.at(-1)?.text).toBe('first');
  });

  it('does not send blank messages', async () => {
    await useMessages.getState().open(scope);
    await useMessages.getState().send(scope, { text: '   \n ' });
    expect(pending()).toEqual([]);
    expect(server.messages).toHaveLength(120);
  });

  it('sends nothing in safe mode, not even a retry', async () => {
    await useMessages.getState().open(scope);
    server.sendError = new ApiError(500, 'down');
    await useMessages.getState().send(scope, { text: 'typed before' });
    server.sendError = null;
    useSettings.setState({ readOnly: true });
    await useMessages.getState().retrySend(scope, pending()[0]?.tempId as number);
    await useMessages.getState().send(scope, { text: 'by accident' });
    expect(server.messages).toHaveLength(120);
    expect(pending().map((p) => p.status)).toEqual(['failed']);
    useSettings.setState({ readOnly: false });
  });
});

describe('read pointer', () => {
  it('only ever moves forward and ignores unsent messages', async () => {
    await markRead(scope, 100);
    await markRead(scope, 90);
    await markRead(scope, 100);
    await markRead(scope, -1);
    await markRead(scope, 110);
    expect(server.read).toEqual([100, 110]);
  });
});
