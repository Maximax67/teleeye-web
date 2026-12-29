/**
 * How the user organises the chat list: pins, archive, folders and unread badges. Everything is
 * stored on the server per user, so it follows them across devices.
 */
import { create } from 'zustand';
import {
  ApiError,
  getApi,
  type ChatDto,
  type ChatPreferencesBody,
  type FolderDto,
  type UnreadChat,
} from '@/api';
import { registerReset } from '@/lib/reset';
import { botsParam } from './bots';
import {
  aboveHorizon,
  prefGuard,
  readGuard,
  stamp,
  unreadOf,
  useChats,
  type Horizon,
  type ViewKey,
} from './chats';
import { useThreads } from './threads';

/** Largest number of chats one "mark as read" request takes. */
export const MARK_READ_BATCH = 200;
export const FOLDER_NAME_MAX = 32;

export type ListScreen = 'main' | 'archive';
/** What the chat column shows: everything that is not archived, the archive, or one folder. */
export type ListView = 'all' | ViewKey;

interface OrganizerState {
  /** false when the server has no pins, archive or folders (an older API) */
  supported: boolean;
  status: 'idle' | 'ready' | 'error';
  folders: FolderDto[];
  maxFolders: number;
  maxChats: number;
  /** unread chats as the server counted them, including chats no list has loaded yet */
  unread: Record<number, UnreadChat>;
  archivedCount: number;
  screen: ListScreen;
  /** selected folder tab; null is "All" */
  folderId: number | null;

  loadFolders: (signal?: AbortSignal) => Promise<void>;
  loadSummary: (signal?: AbortSignal) => Promise<void>;
  setScreen: (screen: ListScreen) => void;
  selectFolder: (folderId: number | null) => void;
  setPinned: (chatId: number, pinned: boolean) => Promise<void>;
  setArchived: (chatId: number, archived: boolean) => Promise<void>;
  markChatsRead: (chatIds: readonly number[]) => Promise<void>;
  createFolder: (name: string, chatIds: readonly number[]) => Promise<FolderDto>;
  updateFolder: (id: number, body: { name?: string; chat_ids?: number[] }) => Promise<void>;
  removeFolder: (id: number) => Promise<void>;
  setInFolder: (folderId: number, chatId: number, member: boolean) => Promise<void>;
  /** Moves a folder `delta` places (-1: left / up). */
  moveFolder: (id: number, delta: number) => Promise<void>;
  reset: () => void;
}

let generation = 0;
// bumped by every local change, so that a poll started before it cannot overwrite the result
let foldersVersion = 0;
let summaryVersion = 0;
const prefQueue = new Map<number, Promise<unknown>>();
const folderPending = new Map<number, number>();

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export const useOrganizer = create<OrganizerState>()((set, get) => {
  const replaceFolder = (folder: FolderDto) =>
    set({ folders: get().folders.map((f) => (f.id === folder.id ? folder : f)) });

  /** Applies a pin / archive change and keeps the archive counter, badges and paging in step. */
  function applyPrefs(chatId: number, change: Partial<ChatDto>) {
    const chat = useChats.getState().byId[chatId];
    if (!chat) return;
    useChats.getState().patch([[chatId, change]]);
    const archived = change.is_archived ?? chat.is_archived ?? false;
    if (archived === !!chat.is_archived) {
      // an unpinned chat drops down the list, which moves the page borders
      if (chat.pinned_at != null && change.pinned_at === null) useChats.getState().markShifted();
      return;
    }
    summaryVersion += 1;
    const entry = get().unread[chatId];
    set({
      archivedCount: Math.max(0, get().archivedCount + (archived ? 1 : -1)),
      ...(entry
        ? { unread: { ...get().unread, [chatId]: { ...entry, is_archived: archived } } }
        : {}),
    });
    useChats.getState().markShifted();
  }

  async function changePrefs(chatId: number, body: ChatPreferencesBody, local: Partial<ChatDto>) {
    const chat = useChats.getState().byId[chatId];
    if (!chat) return;
    const before: Partial<ChatDto> = {
      pinned_at: chat.pinned_at ?? null,
      is_archived: !!chat.is_archived,
    };
    const gen = generation;
    const release = prefGuard.hold(chatId);
    applyPrefs(chatId, local);
    // one request at a time per chat, so that quick toggles reach the server in order
    const request = (prefQueue.get(chatId) ?? Promise.resolve())
      .catch(() => undefined)
      .then(() => getApi().chats.setPreferences(chatId, body, botsParam()));
    prefQueue.set(chatId, request);
    try {
      const saved = await request;
      release();
      if (gen === generation && useChats.getState().byId[chatId]) {
        useChats.getState().upsert([saved]);
      }
    } catch (e) {
      release();
      if (gen === generation && !prefGuard.pending(chatId)) applyPrefs(chatId, before);
      throw e;
    } finally {
      if (prefQueue.get(chatId) === request) prefQueue.delete(chatId);
    }
  }

  return {
    supported: true,
    status: 'idle',
    folders: [],
    maxFolders: 20,
    maxChats: 200,
    unread: {},
    archivedCount: 0,
    screen: 'main',
    folderId: null,

    async loadFolders(signal) {
      const gen = generation;
      const version = foldersVersion;
      try {
        const res = await getApi().folders.list(signal);
        if (gen !== generation || version !== foldersVersion) return;
        const folders = same(get().folders, res.folders) ? get().folders : res.folders;
        const selected = get().folderId;
        set({
          supported: true,
          status: 'ready',
          folders,
          maxFolders: res.max_folders,
          maxChats: res.max_chats,
          folderId: folders.some((f) => f.id === selected) ? selected : null,
        });
      } catch (e) {
        if (gen !== generation) return;
        if (e instanceof ApiError && e.status === 404) {
          set({ supported: false, status: 'ready', folders: [], folderId: null, screen: 'main' });
          return;
        }
        if (get().status === 'idle') set({ status: 'error' });
        throw e;
      }
    },

    async loadSummary(signal) {
      if (!get().supported) return;
      const gen = generation;
      const version = summaryVersion;
      const startedAt = stamp();
      try {
        const res = await getApi().chats.summary(botsParam(), signal);
        if (gen !== generation || version !== summaryVersion) return;
        const unread: Record<number, UnreadChat> = {};
        for (const u of res.unread) {
          if (!readGuard.blocks(u.chat_id, startedAt)) unread[u.chat_id] = u;
        }
        if (same(unread, get().unread) && res.archived_count === get().archivedCount) return;
        set({ unread, archivedCount: res.archived_count });
      } catch (e) {
        // an API without the route reads "summary" as a chat id
        if (e instanceof ApiError && (e.status === 404 || e.status === 422)) return;
        throw e;
      }
    },

    setScreen(screen) {
      if (get().screen !== screen) set({ screen });
    },

    selectFolder(folderId) {
      set({ folderId, screen: 'main' });
    },

    async setPinned(chatId, pinned) {
      const chat = useChats.getState().byId[chatId];
      await changePrefs(
        chatId,
        { pinned },
        { pinned_at: pinned ? (chat?.pinned_at ?? Date.now() / 1000) : null },
      );
    },

    async setArchived(chatId, archived) {
      // archiving also unpins, like Telegram
      await changePrefs(
        chatId,
        { archived },
        archived ? { is_archived: true, pinned_at: null } : { is_archived: false },
      );
    },

    async markChatsRead(chatIds) {
      const ids = [...new Set(chatIds)];
      if (!ids.length) return;
      const gen = generation;
      const releases = new Map(ids.map((id) => [id, readGuard.hold(id)]));
      const byId = useChats.getState().byId;
      const counts = ids
        .filter((id) => unreadOf(byId[id]) > 0)
        .map((id) => [id, unreadOf(byId[id])] as const);
      const unreadBefore = get().unread;
      const unread = { ...unreadBefore };
      for (const id of ids) delete unread[id];
      summaryVersion += 1;
      useChats.getState().patch(counts.map(([id]) => [id, { unread_count: 0 }]));
      set({ unread });

      const done = new Set<number>();
      try {
        for (let i = 0; i < ids.length; i += MARK_READ_BATCH) {
          const batch = ids.slice(i, i + MARK_READ_BATCH);
          const res = await getApi().chats.markManyRead(batch, botsParam());
          if (gen !== generation) return;
          for (const id of batch) {
            releases.get(id)?.();
            done.add(id);
            useThreads.getState().markAllRead(id);
          }
          const known = useChats.getState().byId;
          useChats.getState().upsert(res.items.filter((c) => known[c.id]));
        }
      } catch (e) {
        if (gen === generation) {
          useChats
            .getState()
            .patch(
              counts
                .filter(([id]) => !done.has(id))
                .map(([id, count]) => [id, { unread_count: count }]),
            );
          const restored = { ...get().unread };
          for (const id of ids) {
            const entry = unreadBefore[id];
            if (entry && !done.has(id)) restored[id] = entry;
          }
          set({ unread: restored });
        }
        throw e;
      } finally {
        for (const release of releases.values()) release();
        summaryVersion += 1;
      }
    },

    async createFolder(name, chatIds) {
      const gen = generation;
      const folder = await getApi().folders.create(name, chatIds);
      if (gen === generation) {
        foldersVersion += 1;
        set({ folders: [...get().folders.filter((f) => f.id !== folder.id), folder] });
      }
      return folder;
    },

    async updateFolder(id, body) {
      const gen = generation;
      const folder = await getApi().folders.update(id, body);
      if (gen !== generation) return;
      foldersVersion += 1;
      replaceFolder(folder);
    },

    async removeFolder(id) {
      const gen = generation;
      try {
        await getApi().folders.remove(id);
      } catch (e) {
        // already gone (deleted on another device): that is what was asked for
        if (!(e instanceof ApiError && e.status === 404)) throw e;
      }
      if (gen !== generation) return;
      foldersVersion += 1;
      set({
        folders: get().folders.filter((f) => f.id !== id),
        folderId: get().folderId === id ? null : get().folderId,
      });
      useChats.getState().dropView(`folder:${id}`);
    },

    async setInFolder(folderId, chatId, member) {
      const folder = get().folders.find((f) => f.id === folderId);
      if (!folder || folder.chat_ids.includes(chatId) === member) return;
      const gen = generation;
      const toggled = (ids: number[], add: boolean) => {
        const rest = ids.filter((x) => x !== chatId);
        return add ? [...rest, chatId] : rest;
      };
      folderPending.set(folderId, (folderPending.get(folderId) ?? 0) + 1);
      foldersVersion += 1;
      replaceFolder({ ...folder, chat_ids: toggled(folder.chat_ids, member) });
      const settle = () => {
        const left = (folderPending.get(folderId) ?? 1) - 1;
        if (left > 0) folderPending.set(folderId, left);
        else folderPending.delete(folderId);
        foldersVersion += 1;
        return left <= 0;
      };
      try {
        const api = getApi().folders;
        const saved = member
          ? await api.addChat(folderId, chatId)
          : await api.removeChat(folderId, chatId);
        if (settle() && gen === generation) replaceFolder(saved);
        if (!member) useChats.getState().markShifted();
      } catch (e) {
        settle();
        const current = get().folders.find((f) => f.id === folderId);
        if (current && gen === generation) {
          replaceFolder({ ...current, chat_ids: toggled(current.chat_ids, !member) });
        }
        throw e;
      }
    },

    async moveFolder(id, delta) {
      const before = get().folders;
      const from = before.findIndex((f) => f.id === id);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= before.length) return;
      const next = [...before];
      next.splice(to, 0, ...next.splice(from, 1));
      const gen = generation;
      foldersVersion += 1;
      set({ folders: next });
      try {
        const res = await getApi().folders.reorder(next.map((f) => f.id));
        if (gen !== generation) return;
        foldersVersion += 1;
        set({ folders: res.folders });
      } catch (e) {
        if (gen === generation) {
          foldersVersion += 1;
          set({ folders: before });
          void get()
            .loadFolders()
            .catch(() => undefined);
        }
        throw e;
      }
    },

    reset() {
      generation += 1;
      foldersVersion += 1;
      summaryVersion += 1;
      prefQueue.clear();
      folderPending.clear();
      // `screen` and `folderId` stay: they are where the user is, not data
      set({ supported: true, status: 'idle', folders: [], unread: {}, archivedCount: 0 });
    },
  };
});

registerReset(() => useOrganizer.getState().reset());

// ---- derived --------------------------------------------------------------------------------------

export function listView(
  screen: ListScreen,
  folders: readonly FolderDto[],
  folderId: number | null,
): ListView {
  if (screen === 'archive') return 'archive';
  return folders.some((f) => f.id === folderId) ? `folder:${folderId as number}` : 'all';
}

/**
 * The chats to list for a view, keeping the order of `ids`: those belonging to it, as far as its
 * pages have been read.
 */
export function chatsInView(
  ids: readonly number[],
  byId: Record<number, ChatDto>,
  view: ListView,
  folders: readonly FolderDto[],
  horizon?: Horizon,
): ChatDto[] {
  let members: Set<number> | null = null;
  if (view !== 'all' && view !== 'archive') {
    members = new Set(folders.find((f) => `folder:${f.id}` === view)?.chat_ids);
  }
  const out: ChatDto[] = [];
  for (const id of ids) {
    const chat = byId[id];
    if (!chat || !aboveHorizon(chat, horizon)) continue;
    if (members ? members.has(id) : !!chat.is_archived === (view === 'archive')) out.push(chat);
  }
  return out;
}

/** Unread messages of a chat, from the loaded chat when there is one. */
export function unreadCountOf(
  id: number,
  byId: Record<number, ChatDto>,
  unread: Record<number, UnreadChat>,
): number {
  const chat = byId[id];
  return chat ? unreadOf(chat) : (unread[id]?.unread_count ?? 0);
}

export interface Badges {
  /** unread chats outside the archive / inside it, and per folder id */
  all: number;
  archive: number;
  folders: Map<number, number>;
}

/** Numbers of unread chats for the folder tabs and the archive row. */
export function unreadBadges(
  byId: Record<number, ChatDto>,
  unread: Record<number, UnreadChat>,
  folders: readonly FolderDto[],
): Badges {
  const out: Badges = { all: 0, archive: 0, folders: new Map() };
  const ids = new Set([...Object.keys(byId), ...Object.keys(unread)].map(Number));
  for (const id of ids) {
    if (unreadCountOf(id, byId, unread) <= 0) continue;
    const chat = byId[id];
    if (chat ? chat.is_archived : unread[id]?.is_archived) out.archive += 1;
    else out.all += 1;
  }
  for (const folder of folders) {
    out.folders.set(
      folder.id,
      folder.chat_ids.filter((id) => unreadCountOf(id, byId, unread) > 0).length,
    );
  }
  return out;
}

/** Unread and never opened chats of the main list or the archive ("mark all as read"). */
export function unreadChatIds(
  scope: 'all' | 'archive',
  byId: Record<number, ChatDto>,
  unread: Record<number, UnreadChat>,
): number[] {
  const ids = new Set([...Object.keys(byId), ...Object.keys(unread)].map(Number));
  return [...ids].filter((id) => {
    const chat = byId[id];
    const archived = chat ? !!chat.is_archived : !!unread[id]?.is_archived;
    if (archived !== (scope === 'archive')) return false;
    if (chat && chat.last_message && !chat.read_messages?.length) return true;
    return unreadCountOf(id, byId, unread) > 0;
  });
}
