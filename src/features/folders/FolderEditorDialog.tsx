import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Search } from 'lucide-react';
import { errorMessage, getApi, type ChatDto, type FolderDto } from '@/api';
import { cn } from '@/lib/cn';
import { useDebounced } from '@/lib/hooks';
import { botsParam } from '@/stores/bots';
import { chatTitle, useChats } from '@/stores/chats';
import { FOLDER_NAME_MAX, useOrganizer } from '@/stores/organizer';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Spinner } from '@/ui/Spinner';
import { TextField } from '@/ui/TextField';

const PAGE_SIZE = 100;

interface Results {
  /** the search these are for; null before the first answer */
  query: string | null;
  ids: number[];
  page: number;
  pages: number;
  error: string | null;
}

const NO_RESULTS: Results = { query: null, ids: [], page: 0, pages: 0, error: null };

function fetchPage(page: number, search: string, signal?: AbortSignal) {
  return getApi().chats.list({
    page,
    size: PAGE_SIZE,
    bots: botsParam(),
    search: search || undefined,
    signal,
  });
}

/** Chats to choose from, paged: all of them, or those matching the search. */
function useCandidates(query: string) {
  const [results, setResults] = useState<Results>(NO_RESULTS);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchPage(1, query, controller.signal)
      .then((res) => {
        useChats.getState().upsert(res.items);
        const ids = res.items.map((c) => c.id);
        setResults({ query, ids, page: 1, pages: res.pages, error: null });
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setResults({ ...NO_RESULTS, query, error: errorMessage(e, 'Could not load chats') });
      });
    return () => controller.abort();
  }, [query]);

  const more = () => {
    setLoadingMore(true);
    fetchPage(results.page + 1, query)
      .then((res) => {
        useChats.getState().upsert(res.items);
        setResults((cur) =>
          cur.query !== query
            ? cur
            : {
                ...cur,
                ids: [...new Set([...cur.ids, ...res.items.map((c) => c.id)])],
                page: res.page,
                pages: res.pages,
              },
        );
      })
      .catch((e: unknown) => {
        setResults((cur) => ({ ...cur, error: errorMessage(e, 'Could not load chats') }));
      })
      .finally(() => setLoadingMore(false));
  };

  const loading = results.query !== query;
  return {
    ids: loading ? [] : results.ids,
    loading,
    loadingMore,
    hasMore: !loading && results.page < results.pages,
    error: loading ? null : results.error,
    more,
  };
}

/** Loads the folder's own chats, so the ticked ones can be listed by name. */
function useMembersLoaded(folder: FolderDto | null): void {
  useEffect(() => {
    if (!folder) return;
    const { byId } = useChats.getState();
    if (folder.chat_ids.every((id) => byId[id])) return;
    const controller = new AbortController();
    void (async () => {
      for (let page = 1, pages = 1; page <= pages; page += 1) {
        const res = await getApi().chats.list({
          page,
          size: PAGE_SIZE,
          bots: botsParam(),
          folderId: folder.id,
          signal: controller.signal,
        });
        useChats.getState().upsert(res.items);
        pages = res.pages;
      }
    })().catch(() => undefined);
    return () => controller.abort();
  }, [folder]);
}

function ChoiceRow({
  chat,
  checked,
  disabled,
  onChange,
}: {
  chat: ChatDto;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const title = chatTitle(chat);
  return (
    <li>
      <label
        className={cn(
          'hover:bg-subtle -mx-2 flex min-h-12 items-center gap-3 rounded-lg px-2',
          disabled && 'opacity-50',
        )}
      >
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          aria-label={title}
          className="accent-accent size-5 shrink-0"
        />
        <Avatar
          name={title}
          colorKey={chat.id}
          size={36}
          source={{ kind: 'chatAvatar', chatId: chat.id }}
        />
        <span className="min-w-0 flex-1 truncate text-[0.9375rem]">{title}</span>
        {chat.is_archived ? <span className="text-ink-subtle text-xs">Archived</span> : null}
      </label>
    </li>
  );
}

/** Create a folder (`folderId` null) or change its name and chats. */
export function FolderEditorDialog({
  folderId,
  onClose,
}: {
  folderId: number | null;
  onClose: () => void;
}) {
  // as it was when the dialog opened: polls must not undo what is being edited
  const [initial] = useState(
    () => useOrganizer.getState().folders.find((f) => f.id === folderId) ?? null,
  );
  const maxChats = useOrganizer((s) => s.maxChats);
  const byId = useChats((s) => s.byId);
  const [name, setName] = useState(initial?.name ?? '');
  const [selected, setSelected] = useState<ReadonlySet<number>>(
    () => new Set(initial?.chat_ids ?? []),
  );
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const search = useDebounced(query.trim(), 300);
  const candidates = useCandidates(search);
  useMembersLoaded(initial);

  // the folder's chats come first and keep their place while chats are ticked and unticked
  const rows = useMemo(() => {
    const members = search ? [] : (initial?.chat_ids ?? []);
    const first = members
      .map((id) => byId[id])
      .filter((c): c is ChatDto => !!c)
      .sort((a, b) => chatTitle(a).localeCompare(chatTitle(b)));
    const top = new Set(members);
    const rest = candidates.ids.filter((id) => !top.has(id)).map((id) => byId[id]);
    return [...first, ...rest.filter((c): c is ChatDto => !!c)];
  }, [search, initial, byId, candidates.ids]);

  const toggle = (id: number, on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const title = name.trim();
    if (!title) return setError('Give the folder a name');
    setBusy(true);
    setError(null);
    try {
      const chatIds = [...selected];
      if (!initial) {
        await useOrganizer.getState().createFolder(title, chatIds);
      } else {
        const chatsChanged =
          chatIds.length !== initial.chat_ids.length ||
          initial.chat_ids.some((id) => !selected.has(id));
        await useOrganizer.getState().updateFolder(initial.id, {
          name: title,
          ...(chatsChanged ? { chat_ids: chatIds } : {}),
        });
      }
      onClose();
    } catch (e) {
      setError(errorMessage(e, 'Could not save the folder'));
      setBusy(false);
    }
  };

  const atLimit = selected.size >= maxChats;
  return (
    <Dialog
      open
      onClose={onClose}
      title={initial ? 'Edit folder' : 'New folder'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="folder-form" loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <form id="folder-form" onSubmit={submit} className="flex flex-col gap-3" noValidate>
        <TextField
          label="Folder name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={FOLDER_NAME_MAX}
          autoComplete="off"
          data-autofocus={initial ? undefined : true}
        />
        {error ? (
          <p role="alert" className="text-danger text-sm">
            {error}
          </p>
        ) : null}
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold">Chats</h3>
          <span className={cn('text-xs', atLimit ? 'text-warning' : 'text-ink-subtle')}>
            {selected.size} of {maxChats}
          </span>
        </div>
      </form>
      <label className="bg-subtle focus-within:ring-accent/50 mt-2 mb-1 flex h-10 items-center gap-2 rounded-full px-3 ring-1 ring-transparent focus-within:ring-2">
        <Search size={16} className="text-ink-subtle shrink-0" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search chats"
          aria-label="Search chats to add"
          autoComplete="off"
          className="placeholder:text-ink-subtle min-w-0 flex-1 bg-transparent text-[0.9375rem] outline-none"
        />
      </label>
      <ul className="m-0 list-none p-0">
        {rows.map((chat) => (
          <ChoiceRow
            key={chat.id}
            chat={chat}
            checked={selected.has(chat.id)}
            disabled={atLimit && !selected.has(chat.id)}
            onChange={(on) => toggle(chat.id, on)}
          />
        ))}
      </ul>
      {candidates.loading ? (
        <div className="grid place-items-center py-4">
          <Spinner size={20} className="text-ink-subtle" />
        </div>
      ) : null}
      {candidates.error ? <p className="text-danger py-2 text-sm">{candidates.error}</p> : null}
      {!candidates.loading && !candidates.error && rows.length === 0 ? (
        <p className="text-ink-muted py-3 text-center text-sm">
          {search ? 'No chat matches.' : 'No chats yet.'}
        </p>
      ) : null}
      {candidates.hasMore ? (
        <Button
          variant="ghost"
          size="sm"
          loading={candidates.loadingMore}
          onClick={candidates.more}
          className="mt-1 w-full"
        >
          Show more chats
        </Button>
      ) : null}
    </Dialog>
  );
}
