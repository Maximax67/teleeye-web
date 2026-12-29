import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ApiModule from '@/api';
import {
  ApiError,
  type ChatDto,
  type ChatPreferencesBody,
  type ChatsPage,
  type FolderDto,
  type ListChatsQuery,
} from '@/api';
import { resetAllData } from '@/lib/reset';
import { aboveHorizon, compareChats, useChats } from './chats';
import { chatsInView, listView, unreadBadges, unreadChatIds, useOrganizer } from './organizer';

const chat = (id: number, date: number, extra: Partial<ChatDto> = {}): ChatDto => ({
  id,
  type: 'group',
  title: `Chat ${id}`,
  last_message: { message_id: date, date, text: 'hi' },
  read_messages: [{ message_thread_id: 1, message_id: date }],
  unread_count: 0,
  pinned_at: null,
  is_archived: false,
  ...extra,
});

/** A small stand-in for the organizer routes of the API. */
const server = {
  chats: new Map<number, ChatDto>(),
  folders: [] as FolderDto[],
  fail: null as ApiError | null,
  /** when set, preference requests wait for it */
  gate: null as Promise<void> | null,
  markRead: [] as number[][],
  prefs: [] as [number, ChatPreferencesBody][],
};

function listPage(q: ListChatsQuery): ChatsPage {
  let items = [...server.chats.values()];
  if (q.archived !== undefined) items = items.filter((c) => !!c.is_archived === q.archived);
  if (q.folderId !== undefined) {
    const members = server.folders.find((f) => f.id === q.folderId)?.chat_ids ?? [];
    items = items.filter((c) => members.includes(c.id));
  }
  items.sort(compareChats);
  const size = q.size ?? 50;
  const page = q.page ?? 1;
  return {
    items: items.slice((page - 1) * size, page * size).map((c) => ({ ...c })),
    total: items.length,
    page,
    size,
    pages: Math.max(1, Math.ceil(items.length / size)),
  };
}

const failing = <T>(value: () => T): Promise<T> =>
  server.fail ? Promise.reject(server.fail) : Promise.resolve(value());

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof ApiModule>()),
  getApi: () => ({
    chats: {
      list: (q: ListChatsQuery) => Promise.resolve(listPage(q)),
      async setPreferences(id: number, body: ChatPreferencesBody) {
        server.prefs.push([id, body]);
        await server.gate;
        return failing(() => {
          const current = server.chats.get(id) as ChatDto;
          const next = { ...current };
          if (body.archived !== undefined) {
            next.is_archived = body.archived;
            if (body.archived && body.pinned === undefined) next.pinned_at = null;
          }
          if (body.pinned !== undefined) next.pinned_at = body.pinned ? 5000 : null;
          server.chats.set(id, next);
          return { ...next };
        });
      },
      markManyRead(ids: number[]) {
        server.markRead.push([...ids]);
        return failing(() => ({
          items: ids.map((id) => {
            const next = { ...(server.chats.get(id) as ChatDto), unread_count: 0 };
            server.chats.set(id, next);
            return next;
          }),
        }));
      },
      summary: () =>
        failing(() => ({
          unread: [...server.chats.values()]
            .filter((c) => (c.unread_count ?? 0) > 0)
            .map((c) => ({
              chat_id: c.id,
              unread_count: c.unread_count as number,
              is_archived: !!c.is_archived,
            })),
          archived_count: [...server.chats.values()].filter((c) => c.is_archived).length,
        })),
    },
    folders: {
      list: () =>
        failing(() => ({
          folders: server.folders.map((f) => ({ ...f })),
          max_folders: 20,
          max_chats: 200,
        })),
      addChat: (id: number, chatId: number) =>
        failing(() => {
          const folder = server.folders.find((f) => f.id === id) as FolderDto;
          folder.chat_ids = [...folder.chat_ids, chatId];
          return { ...folder };
        }),
      removeChat: (id: number, chatId: number) =>
        failing(() => {
          const folder = server.folders.find((f) => f.id === id) as FolderDto;
          folder.chat_ids = folder.chat_ids.filter((c) => c !== chatId);
          return { ...folder };
        }),
      reorder: (ids: number[]) =>
        failing(() => {
          server.folders = ids.map((id) => server.folders.find((f) => f.id === id) as FolderDto);
          return { folders: server.folders, max_folders: 20, max_chats: 200 };
        }),
    },
  }),
}));

const byId = () => useChats.getState().byId;
const visible = (view: Parameters<typeof chatsInView>[2] = 'all') => {
  const s = useChats.getState();
  const horizon = view === 'all' ? s.horizon : s.views[view]?.horizon;
  return chatsInView(s.ids, s.byId, view, useOrganizer.getState().folders, horizon).map(
    (c) => c.id,
  );
};

beforeEach(async () => {
  resetAllData();
  useOrganizer.setState({ screen: 'main', folderId: null });
  server.fail = null;
  server.gate = null;
  server.markRead = [];
  server.prefs = [];
  server.chats = new Map(
    [
      chat(1, 100),
      chat(2, 200, { unread_count: 3 }),
      chat(3, 300),
      chat(4, 50, { is_archived: true, unread_count: 1 }),
    ].map((c) => [c.id, c]),
  );
  server.folders = [
    { id: 7, name: 'Work', chat_ids: [1, 2] },
    { id: 8, name: 'Later', chat_ids: [] },
  ];
  await useChats.getState().loadFirst();
  await useOrganizer.getState().loadFolders();
  await useOrganizer.getState().loadSummary();
});

describe('order', () => {
  it('puts pinned chats first, the latest pin on top, then by activity', () => {
    const list = [
      chat(1, 900),
      chat(2, 100, { pinned_at: 10 }),
      chat(3, 50, { pinned_at: 20 }),
      chat(4, 1000),
    ];
    expect(list.sort(compareChats).map((c) => c.id)).toEqual([3, 2, 4, 1]);
  });
});

describe('pin and archive', () => {
  it('moves a pinned chat to the top at once and keeps it there', async () => {
    expect(visible()).toEqual([3, 2, 1]);
    const done = useOrganizer.getState().setPinned(1, true);
    expect(visible()).toEqual([1, 3, 2]);
    await done;
    expect(byId()[1]?.pinned_at).toBe(5000);
  });

  it('puts the chat back when the server refuses', async () => {
    server.fail = new ApiError(500, 'boom');
    await expect(useOrganizer.getState().setPinned(1, true)).rejects.toThrow('boom');
    expect(byId()[1]?.pinned_at).toBeNull();
    expect(visible()).toEqual([3, 2, 1]);
  });

  it('is not undone by an answer that was requested before the change', async () => {
    let release = () => {};
    server.gate = new Promise<void>((resolve) => (release = resolve));
    const done = useOrganizer.getState().setPinned(1, true);
    // the list is read again while the request is still on its way: the server does not know yet
    await useChats.getState().refresh();
    expect(byId()[1]?.pinned_at).not.toBeNull();
    release();
    await done;
    expect(byId()[1]?.pinned_at).toBe(5000);
  });

  it('sends quick toggles one after the other and ends in the last state', async () => {
    let release = () => {};
    server.gate = new Promise<void>((resolve) => (release = resolve));
    const first = useOrganizer.getState().setPinned(1, true);
    const second = useOrganizer.getState().setPinned(1, false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    // the second request waits for the first
    expect(server.prefs).toHaveLength(1);
    release();
    await Promise.all([first, second]);
    expect(server.prefs.map(([, body]) => body)).toEqual([{ pinned: true }, { pinned: false }]);
    expect(byId()[1]?.pinned_at).toBeNull();
  });

  it('archives: leaves the list, shows in the archive, unpins and counts', async () => {
    await useOrganizer.getState().setPinned(2, true);
    await useOrganizer.getState().setArchived(2, true);
    expect(visible()).toEqual([3, 1]);
    expect(byId()[2]?.pinned_at).toBeNull();
    expect(useOrganizer.getState().archivedCount).toBe(2);
    expect(useChats.getState().shifted).toBe(true);
    await useChats.getState().loadView('archive');
    expect(visible('archive')).toEqual([2, 4]);
    await useOrganizer.getState().setArchived(2, false);
    expect(useOrganizer.getState().archivedCount).toBe(1);
    expect(visible()).toEqual([3, 2, 1]);
  });
});

describe('unread', () => {
  it('counts unread chats per list and folder, including chats not loaded', () => {
    const badges = unreadBadges(byId(), useOrganizer.getState().unread, server.folders);
    // chat 4 is archived and was never loaded: the summary knows about it
    expect(byId()[4]).toBeUndefined();
    expect(badges.all).toBe(1);
    expect(badges.archive).toBe(1);
    expect(badges.folders.get(7)).toBe(1);
    expect(badges.folders.get(8)).toBe(0);
    expect(unreadChatIds('archive', byId(), useOrganizer.getState().unread)).toEqual([4]);
  });

  it('lists never opened chats as something to mark read', () => {
    useChats.getState().patch([[1, { read_messages: [] }]]);
    expect(unreadChatIds('all', byId(), useOrganizer.getState().unread).sort()).toEqual([1, 2]);
  });

  it('marks chats read at once and in batches', async () => {
    const many = Array.from({ length: 450 }, (_, i) => 1000 + i);
    for (const id of many) server.chats.set(id, chat(id, id));
    const done = useOrganizer.getState().markChatsRead([2, 4, ...many]);
    expect(byId()[2]?.unread_count).toBe(0);
    expect(useOrganizer.getState().unread).toEqual({});
    await done;
    expect(server.markRead.map((batch) => batch.length)).toEqual([200, 200, 52]);
  });

  it('restores the counters when it fails', async () => {
    server.fail = new ApiError(500, 'boom');
    await expect(useOrganizer.getState().markChatsRead([2, 4])).rejects.toThrow('boom');
    expect(byId()[2]?.unread_count).toBe(3);
    expect(Object.keys(useOrganizer.getState().unread).sort()).toEqual(['2', '4']);
  });
});

describe('folders', () => {
  it('shows the chats of the selected folder', async () => {
    useOrganizer.getState().selectFolder(7);
    const { screen, folders, folderId } = useOrganizer.getState();
    const view = listView(screen, folders, folderId);
    expect(view).toBe('folder:7');
    await useChats.getState().loadView('folder:7');
    expect(visible(view)).toEqual([2, 1]);
  });

  it('falls back to "All" when the folder is gone', async () => {
    useOrganizer.getState().selectFolder(8);
    server.folders = server.folders.filter((f) => f.id !== 8);
    await useOrganizer.getState().loadFolders();
    expect(useOrganizer.getState().folderId).toBeNull();
  });

  it('adds and removes chats, and takes a change back when refused', async () => {
    const members = () => useOrganizer.getState().folders.find((f) => f.id === 7)?.chat_ids;
    await useOrganizer.getState().setInFolder(7, 3, true);
    expect(members()).toEqual([1, 2, 3]);
    server.fail = new ApiError(409, 'A folder can hold at most 200 chats');
    const refused = useOrganizer.getState().setInFolder(7, 4, true);
    expect(members()).toEqual([1, 2, 3, 4]);
    await expect(refused).rejects.toThrow('at most 200');
    expect(members()).toEqual([1, 2, 3]);
    await expect(useOrganizer.getState().setInFolder(7, 1, false)).rejects.toThrow();
    expect(members()?.sort()).toEqual([1, 2, 3]);
  });

  it('reorders', async () => {
    await useOrganizer.getState().moveFolder(8, -1);
    expect(useOrganizer.getState().folders.map((f) => f.id)).toEqual([8, 7]);
    server.fail = new ApiError(400, 'no');
    await expect(useOrganizer.getState().moveFolder(8, 1)).rejects.toThrow('no');
    expect(useOrganizer.getState().folders.map((f) => f.id)).toEqual([8, 7]);
  });

  it('hides everything when the server has no folders', async () => {
    resetAllData();
    server.fail = new ApiError(404, 'Not Found');
    await useOrganizer.getState().loadFolders();
    expect(useOrganizer.getState().supported).toBe(false);
  });
});

describe('paging', () => {
  it('lists only as far as pages were read, so that the list has no holes', async () => {
    resetAllData();
    server.chats = new Map();
    for (let id = 1; id <= 120; id += 1) server.chats.set(id, chat(id, 1000 + id));
    await useChats.getState().loadFirst();
    expect(visible()).toHaveLength(50);
    // an old chat turns up through search or a folder: known, but not listed out of place
    useChats.getState().upsert([chat(3, 1003)]);
    expect(visible()).toHaveLength(50);
    expect(aboveHorizon(byId()[3] as ChatDto, useChats.getState().horizon)).toBe(false);
    await useChats.getState().loadMore();
    await useChats.getState().loadMore();
    expect(useChats.getState().horizon).toBeNull();
    expect(visible()).toHaveLength(120);
  });

  it('reads the last page again after chats left the list', async () => {
    resetAllData();
    server.chats = new Map();
    for (let id = 1; id <= 120; id += 1) server.chats.set(id, chat(id, 1000 + id));
    await useChats.getState().loadFirst();
    await useOrganizer.getState().setArchived(120, true);
    await useOrganizer.getState().setArchived(119, true);
    await useChats.getState().loadMore();
    await useChats.getState().loadMore();
    expect(visible()).toHaveLength(118);
  });
});
