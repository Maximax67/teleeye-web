import { useEffect } from 'react';
import { chatHref, navigate } from '@/lib/router';
import { useChats } from '@/stores/chats';
import { chatsInView, listView, useOrganizer } from '@/stores/organizer';

function inTextField(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return (
    el.isContentEditable ||
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT'
  );
}

/** Desktop keyboard shortcuts: ⌘/Ctrl+K search, Alt+↑/↓ previous/next chat, Esc leaves the open chat. */
export function useShortcuts(opts: {
  chatId: number | null;
  panelOpen: boolean;
  closePanel: () => void;
  leave: () => void;
}): void {
  const { chatId, panelOpen, closePanel, leave } = opts;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        const input = document.getElementById('chat-search') as HTMLInputElement | null;
        if (input) {
          e.preventDefault();
          input.focus();
          input.select();
        }
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        // step through what the chat column shows: a folder, the archive or all chats
        const { byId, ids: all, horizon, views } = useChats.getState();
        const { screen, folders, folderId } = useOrganizer.getState();
        const view = listView(screen, folders, folderId);
        const read = view === 'all' ? horizon : views[view]?.horizon;
        const ids = chatsInView(all, byId, view, folders, read).map((c) => c.id);
        if (!ids.length) return;
        const at = chatId == null ? -1 : ids.indexOf(chatId);
        const next = e.key === 'ArrowDown' ? Math.min(ids.length - 1, at + 1) : Math.max(0, at - 1);
        const id = ids[next];
        if (id != null && id !== chatId) {
          e.preventDefault();
          navigate(chatHref(id));
        }
        return;
      }
      if (e.key === 'Escape' && !e.defaultPrevented && !inTextField(e.target)) {
        if (panelOpen) closePanel();
        else if (chatId != null) leave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chatId, panelOpen, closePanel, leave]);
}
