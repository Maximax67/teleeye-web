import { useState, type FormEvent } from 'react';
import { FolderPlus } from 'lucide-react';
import { errorMessage, type FolderDto } from '@/api';
import { chatTitle, useChats } from '@/stores/chats';
import { FOLDER_NAME_MAX, useOrganizer } from '@/stores/organizer';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { TextField } from '@/ui/TextField';

/** Tick the folders one chat belongs to; changes are saved right away. */
export function FolderPickerDialog({ chatId, onClose }: { chatId: number; onClose: () => void }) {
  const chat = useChats((s) => s.byId[chatId]);
  const folders = useOrganizer((s) => s.folders);
  const maxFolders = useOrganizer((s) => s.maxFolders);
  const maxChats = useOrganizer((s) => s.maxChats);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (folder: FolderDto, member: boolean) => {
    setError(null);
    useOrganizer
      .getState()
      .setInFolder(folder.id, chatId, member)
      .catch((e: unknown) => setError(errorMessage(e, 'Could not change the folder')));
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return setError('Give the folder a name');
    setBusy(true);
    setError(null);
    try {
      await useOrganizer.getState().createFolder(name.trim(), [chatId]);
      setName('');
      setCreating(false);
    } catch (e) {
      setError(errorMessage(e, 'Could not create the folder'));
    } finally {
      setBusy(false);
    }
  };

  const full = folders.length >= maxFolders;
  return (
    <Dialog
      open
      onClose={onClose}
      title="Add to folder"
      size="sm"
      footer={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      {chat ? <p className="text-ink-muted mb-2 truncate text-sm">{chatTitle(chat)}</p> : null}
      {folders.length === 0 && !creating ? (
        <p className="text-ink-muted mb-2 text-sm">You have no folders yet.</p>
      ) : null}
      <ul className="m-0 list-none p-0">
        {folders.map((folder) => {
          const member = folder.chat_ids.includes(chatId);
          const blocked = !member && folder.chat_ids.length >= maxChats;
          return (
            <li key={folder.id}>
              <label className="hover:bg-subtle -mx-2 flex min-h-11 items-center gap-3 rounded-lg px-2">
                <input
                  type="checkbox"
                  checked={member}
                  disabled={blocked}
                  onChange={(e) => toggle(folder, e.target.checked)}
                  className="accent-accent size-5 shrink-0"
                />
                <span className="min-w-0 flex-1 truncate text-[0.9375rem]">{folder.name}</span>
                <span className="text-ink-subtle shrink-0 text-xs">
                  {blocked ? 'Full' : `${folder.chat_ids.length} of ${maxChats}`}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {creating ? (
        <form onSubmit={create} className="mt-3 flex items-end gap-2" noValidate>
          <TextField
            label="Folder name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={FOLDER_NAME_MAX}
            autoFocus
            autoComplete="off"
            className="min-w-0 flex-1"
          />
          <Button type="submit" variant="primary" loading={busy}>
            Create
          </Button>
        </form>
      ) : (
        <Button
          variant="ghost"
          icon={<FolderPlus size={18} />}
          disabled={full}
          onClick={() => setCreating(true)}
          className="-mx-2 mt-2"
        >
          New folder
        </Button>
      )}
      {full ? (
        <p className="text-ink-subtle mt-1 text-xs">
          You have the most folders allowed ({maxFolders}).
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-danger mt-2 text-sm">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}
