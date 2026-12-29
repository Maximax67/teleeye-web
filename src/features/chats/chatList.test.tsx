import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ApiModule from '@/api';
import type { ChatDto, ChatPreferencesBody, FolderDto, ListChatsQuery } from '@/api';
import { resetAllData } from '@/lib/reset';
import { useChats } from '@/stores/chats';
import { useOrganizer } from '@/stores/organizer';
import { useSettings } from '@/stores/settings';
import { ChatList } from './ChatList';

const chat = (id: number, title: string, extra: Partial<ChatDto> = {}): ChatDto => ({
  id,
  type: 'group',
  title,
  last_message: { message_id: id, date: 1000 + id, text: 'hi' },
  read_messages: [{ message_thread_id: 1, message_id: id }],
  unread_count: 0,
  pinned_at: null,
  is_archived: false,
  ...extra,
});

const server = {
  chats: [] as ChatDto[],
  folders: [] as FolderDto[],
  prefs: [] as [number, ChatPreferencesBody][],
};

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof ApiModule>()),
  getApi: () => ({
    chats: {
      list: (q: ListChatsQuery) => {
        let items = server.chats;
        if (q.search)
          items = items.filter((c) => c.title?.toLowerCase().includes(q.search!.toLowerCase()));
        if (q.archived !== undefined) items = items.filter((c) => !!c.is_archived === q.archived);
        if (q.folderId !== undefined) {
          const ids = server.folders.find((f) => f.id === q.folderId)?.chat_ids;
          items = items.filter((c) => ids?.includes(c.id));
        }
        return Promise.resolve({ items, total: items.length, page: 1, size: 50, pages: 1 });
      },
      setPreferences: (id: number, body: ChatPreferencesBody) => {
        server.prefs.push([id, body]);
        server.chats = server.chats.map((c) =>
          c.id === id
            ? {
                ...c,
                ...(body.pinned !== undefined ? { pinned_at: body.pinned ? 5000 : null } : {}),
                ...(body.archived !== undefined ? { is_archived: body.archived } : {}),
              }
            : c,
        );
        return Promise.resolve(server.chats.find((c) => c.id === id));
      },
    },
    folders: {
      list: () => Promise.resolve({ folders: server.folders, max_folders: 20, max_chats: 200 }),
    },
  }),
}));

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});

const rows = () =>
  within(screen.getByTestId('chat-list'))
    .queryAllByRole('link')
    .map((a) => a.getAttribute('href'));

beforeEach(async () => {
  resetAllData();
  useOrganizer.setState({ screen: 'main', folderId: null });
  useSettings.setState({ readOnly: false });
  server.prefs = [];
  server.chats = [
    chat(3, 'Gamma'),
    chat(2, 'Beta'),
    chat(1, 'Alpha'),
    chat(4, 'Old stuff', { is_archived: true }),
  ];
  server.folders = [{ id: 7, name: 'Work', chat_ids: [1] }];
  await useChats.getState().loadFirst();
  await useOrganizer.getState().loadFolders();
  useOrganizer.setState({ archivedCount: 1 });
});

describe('chat list', () => {
  it('pins from the right-click menu', async () => {
    render(<ChatList selectedChatId={null} />);
    expect(rows()).toEqual(['#/c/3', '#/c/2', '#/c/1']);
    fireEvent.contextMenu(screen.getByRole('link', { name: /Alpha/ }), {
      clientX: 20,
      clientY: 30,
    });
    const menu = screen.getByRole('menu', { name: 'Actions for Alpha' });
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((b) => b.textContent),
    ).toEqual(['Pin', 'Add to folder…', 'Archive']);
    await act(async () => {
      fireEvent.click(within(menu).getByRole('menuitem', { name: 'Pin' }));
    });
    expect(server.prefs).toEqual([[1, { pinned: true }]]);
    expect(rows()).toEqual(['#/c/1', '#/c/3', '#/c/2']);
    expect(screen.getByLabelText('Pinned')).toBeInTheDocument();
  });

  it('opens the menu on a long press and does not open the chat', () => {
    vi.useFakeTimers();
    try {
      render(<ChatList selectedChatId={null} />);
      const row = screen.getByRole('link', { name: /Beta/ });
      const before = location.hash;
      fireEvent.touchStart(row, { touches: [{ clientX: 40, clientY: 50 }] });
      act(() => vi.advanceTimersByTime(600));
      expect(screen.getByRole('menu', { name: 'Actions for Beta' })).toBeInTheDocument();
      fireEvent.touchEnd(row);
      // some browsers still send a click when the finger is lifted
      fireEvent.click(row);
      expect(location.hash).toBe(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows one folder per tab', async () => {
    render(<ChatList selectedChatId={null} />);
    const tabs = screen.getByRole('tablist', { name: 'Chat folders' });
    await act(async () => {
      fireEvent.click(within(tabs).getByRole('tab', { name: /Work/ }));
    });
    expect(rows()).toEqual(['#/c/1']);
    // the archive row belongs to "All" only
    expect(screen.queryByText('Archived chats')).not.toBeInTheDocument();
  });

  it('keeps archived chats in their own list', async () => {
    render(<ChatList selectedChatId={null} />);
    expect(screen.queryByRole('link', { name: /Old stuff/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Archived chats/ }));
    // no media query matches here, so this is a phone: the archive is a route of its own
    expect(location.hash).toBe('#/archive');
    // the shell turns the route into the screen
    await act(async () => useOrganizer.getState().setScreen('archive'));
    expect(rows()).toEqual(['#/c/4']);
    expect(screen.getByRole('heading', { name: 'Archived chats' })).toBeInTheDocument();
  });
});
