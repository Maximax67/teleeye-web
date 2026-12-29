import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Folder, FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { errorMessage, type FolderDto } from '@/api';
import { plural } from '@/lib/format';
import { useOrganizer } from '@/stores/organizer';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { Spinner } from '@/ui/Spinner';
import { toast } from '@/ui/toastStore';
import { FolderEditorDialog } from '../folders/FolderEditorDialog';
import { Card, ConfirmDialog } from './parts';

export function FoldersPanel() {
  const supported = useOrganizer((s) => s.supported);
  const status = useOrganizer((s) => s.status);
  const folders = useOrganizer((s) => s.folders);
  const maxFolders = useOrganizer((s) => s.maxFolders);
  const maxChats = useOrganizer((s) => s.maxChats);
  const [editing, setEditing] = useState<{ folderId: number | null } | null>(null);
  const [deleting, setDeleting] = useState<FolderDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    useOrganizer
      .getState()
      .loadFolders()
      .catch((e: unknown) => setLoadError(errorMessage(e, 'Could not load folders')));
  }, []);

  const move = (id: number, delta: number) => {
    useOrganizer
      .getState()
      .moveFolder(id, delta)
      .catch((e: unknown) => toast.error(errorMessage(e, 'Could not move the folder')));
  };

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await useOrganizer.getState().removeFolder(deleting.id);
      setDeleting(null);
    } catch (e) {
      toast.error(errorMessage(e, 'Could not delete the folder'));
    } finally {
      setBusy(false);
    }
  };

  if (!supported) {
    return (
      <Card
        title="Folders are not available"
        description="This server does not support folders yet. Update the API to use them."
      />
    );
  }

  const full = folders.length >= maxFolders;
  return (
    <>
      <Card
        title="Chat folders"
        description={`Folders appear as tabs above the chat list and follow your account to every device. Up to ${maxFolders} folders with ${maxChats} chats each.`}
      >
        {status === 'idle' && !loadError ? (
          <div className="grid place-items-center py-4">
            <Spinner size={20} className="text-ink-subtle" />
          </div>
        ) : null}
        {loadError && folders.length === 0 ? (
          <p role="alert" className="text-danger text-sm">
            {loadError}
          </p>
        ) : null}
        {status === 'ready' && folders.length === 0 ? (
          <p className="text-ink-muted text-sm">No folders yet.</p>
        ) : null}
        <ul className="m-0 list-none p-0">
          {folders.map((folder, index) => (
            <li
              key={folder.id}
              className="border-line flex items-center gap-2 border-t py-1.5 first:border-t-0"
            >
              <Folder size={20} className="text-ink-subtle shrink-0" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{folder.name}</div>
                <div className="text-ink-muted text-[0.8125rem]">
                  {plural(folder.chat_ids.length, 'chat')}
                </div>
              </div>
              <IconButton
                label={`Move ${folder.name} up`}
                disabled={index === 0}
                onClick={() => move(folder.id, -1)}
              >
                <ChevronUp size={18} />
              </IconButton>
              <IconButton
                label={`Move ${folder.name} down`}
                disabled={index === folders.length - 1}
                onClick={() => move(folder.id, 1)}
              >
                <ChevronDown size={18} />
              </IconButton>
              <IconButton
                label={`Edit ${folder.name}`}
                onClick={() => setEditing({ folderId: folder.id })}
              >
                <Pencil size={17} />
              </IconButton>
              <IconButton label={`Delete ${folder.name}`} onClick={() => setDeleting(folder)}>
                <Trash2 size={17} />
              </IconButton>
            </li>
          ))}
        </ul>
      </Card>
      <Button
        variant="primary"
        icon={<FolderPlus size={18} />}
        disabled={full || status !== 'ready'}
        onClick={() => setEditing({ folderId: null })}
        className="self-start"
      >
        New folder
      </Button>
      {full ? (
        <p className="text-ink-subtle text-sm">
          You have the most folders allowed ({maxFolders}). Delete one to add another.
        </p>
      ) : null}
      {editing ? (
        <FolderEditorDialog folderId={editing.folderId} onClose={() => setEditing(null)} />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title="Delete folder?"
          confirmLabel="Delete"
          busy={busy}
          onConfirm={() => void remove()}
          onClose={() => setDeleting(null)}
        >
          “{deleting.name}” goes away. Its chats stay in your list.
        </ConfirmDialog>
      ) : null}
    </>
  );
}
