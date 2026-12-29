import {
  Archive,
  ArchiveRestore,
  CheckCheck,
  FolderMinus,
  FolderPlus,
  Pin,
  PinOff,
} from 'lucide-react';
import { errorMessage, type ChatDto, type FolderDto } from '@/api';
import { unreadOf } from '@/stores/chats';
import { useOrganizer } from '@/stores/organizer';
import type { MenuEntry } from '@/ui/Menu';
import { toast, useToasts } from '@/ui/toastStore';

const fail = (fallback: string) => (e: unknown) => {
  toast.error(errorMessage(e, fallback));
};

export function pinChat(chatId: number, pinned: boolean): void {
  void useOrganizer
    .getState()
    .setPinned(chatId, pinned)
    .catch(fail(pinned ? 'Could not pin the chat' : 'Could not unpin the chat'));
}

export function archiveChat(chat: ChatDto, archived: boolean): void {
  const wasPinned = chat.pinned_at != null;
  const undo = () =>
    void useOrganizer
      .getState()
      .setArchived(chat.id, false)
      .then(() => (wasPinned ? useOrganizer.getState().setPinned(chat.id, true) : undefined))
      .catch(fail('Could not unarchive the chat'));
  void useOrganizer
    .getState()
    .setArchived(chat.id, archived)
    .then(
      () => {
        if (archived) {
          useToasts.getState().push('Chat archived', { action: { label: 'Undo', run: undo } });
        }
      },
      fail(archived ? 'Could not archive the chat' : 'Could not unarchive the chat'),
    );
}

export function markAsRead(chatIds: readonly number[]): void {
  void useOrganizer.getState().markChatsRead(chatIds).catch(fail('Could not mark as read'));
}

export function removeFromFolder(folderId: number, chatId: number): void {
  void useOrganizer
    .getState()
    .setInFolder(folderId, chatId, false)
    .catch(fail('Could not remove the chat from the folder'));
}

/** The context menu of a chat row. */
export function chatMenuEntries(
  chat: ChatDto,
  opts: {
    /** the folder on screen, if any */
    folder: FolderDto | null;
    onAddToFolder: (chatId: number) => void;
  },
): MenuEntry[] {
  const pinned = chat.pinned_at != null;
  const archived = !!chat.is_archived;
  const { folder } = opts;
  const unread = unreadOf(chat) > 0 || (!!chat.last_message && !chat.read_messages?.length);
  const entries: MenuEntry[] = [
    {
      key: 'pin',
      label: pinned ? 'Unpin' : 'Pin',
      icon: pinned ? <PinOff size={16} /> : <Pin size={16} />,
      onSelect: () => pinChat(chat.id, !pinned),
    },
  ];
  if (unread) {
    entries.push({
      key: 'read',
      label: 'Mark as read',
      icon: <CheckCheck size={16} />,
      onSelect: () => markAsRead([chat.id]),
    });
  }
  entries.push({
    key: 'folders',
    label: 'Add to folder…',
    icon: <FolderPlus size={16} />,
    onSelect: () => opts.onAddToFolder(chat.id),
  });
  if (folder?.chat_ids.includes(chat.id)) {
    entries.push({
      key: 'unfolder',
      label: `Remove from “${folder.name}”`,
      icon: <FolderMinus size={16} />,
      onSelect: () => removeFromFolder(folder.id, chat.id),
    });
  }
  entries.push({
    key: 'archive',
    label: archived ? 'Unarchive' : 'Archive',
    icon: archived ? <ArchiveRestore size={16} /> : <Archive size={16} />,
    onSelect: () => archiveChat(chat, !archived),
  });
  return entries;
}
