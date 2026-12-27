import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { UserMinus } from 'lucide-react';
import { getApi, type Bot, type BotMember, type UserBotRole } from '@/api';
import { emailError, isEmailLike, usernameError } from '@/lib/validation';
import { useAuth } from '@/stores/auth';
import { Avatar } from '@/ui/Avatar';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { Segmented } from '@/ui/Segmented';
import { Spinner } from '@/ui/Spinner';
import { TextField } from '@/ui/TextField';
import { toast } from '@/ui/toastStore';
import { ConfirmDialog, Tag } from './parts';
import { settingsError } from './settingsError';

type State =
  | { status: 'loading' }
  | { status: 'ready'; members: BotMember[] }
  | { status: 'error'; message: string };

const ROLES = [
  { value: 'viewer', label: 'Viewer' },
  { value: 'owner', label: 'Owner' },
] as const;

async function fetchMembers(botId: number): Promise<State> {
  try {
    const { users } = await getApi().bots.members(botId);
    return { status: 'ready', members: users };
  } catch (e) {
    return { status: 'error', message: settingsError(e, 'Could not load who has access.') };
  }
}

/** Who else in the team sees the chats of this bot. */
export function TeamSection({ bot }: { bot: Bot }) {
  const me = useAuth((s) => s.user?.id);
  const [state, setState] = useState<State>({ status: 'loading' });
  const [who, setWho] = useState('');
  const [role, setRole] = useState<UserBotRole>('viewer');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<BotMember | null>(null);

  const reload = useCallback(() => {
    void fetchMembers(bot.id).then(setState);
  }, [bot.id]);
  useEffect(reload, [reload]);

  const share = async (event: FormEvent) => {
    event.preventDefault();
    const value = who.trim();
    const invalid = isEmailLike(value) ? emailError(value) : usernameError(value);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    try {
      await getApi().bots.setMember(
        bot.id,
        isEmailLike(value) ? { email: value } : { username: value },
        role,
      );
      setWho('');
      toast.success(role === 'owner' ? 'Ownership transferred' : 'Shared');
      // handing over ownership changes our own role
      if (role === 'owner')
        void import('@/stores/bots').then((m) => m.useBots.getState().load(true));
      reload();
    } catch (e) {
      setError(
        settingsError(e, 'Could not share the bot.', {
          404: 'No account with that email or username.',
          409: 'That person already has this role.',
          400: 'You cannot change your own role.',
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    try {
      await getApi().bots.removeMember(bot.id, removing.id);
      reload();
    } catch (e) {
      toast.error(settingsError(e, 'Could not remove access.'));
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {state.status === 'loading' ? (
        <div className="flex justify-center py-3">
          <Spinner />
        </div>
      ) : null}
      {state.status === 'error' ? (
        <Banner
          kind="error"
          action={
            <Button size="sm" onClick={reload}>
              Retry
            </Button>
          }
        >
          {state.message}
        </Banner>
      ) : null}
      {state.status === 'ready' ? (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {state.members.map((m) => (
            <li key={m.id} className="flex min-h-10 items-center gap-2.5">
              <Avatar name={m.username} colorKey={m.id} size={32} />
              <span className="min-w-0 flex-1 truncate text-sm">
                {m.username}
                {m.id === me ? <span className="text-ink-muted"> (you)</span> : null}
              </span>
              <Tag tone={m.bot_role === 'owner' ? 'accent' : 'neutral'}>
                {m.bot_role === 'owner' ? 'Owner' : 'Viewer'}
              </Tag>
              {m.bot_role !== 'owner' ? (
                <IconButton label={`Remove ${m.username}`} size="sm" onClick={() => setRemoving(m)}>
                  <UserMinus size={16} />
                </IconButton>
              ) : (
                <span className="size-8 shrink-0" />
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <form onSubmit={share} className="border-line flex flex-col gap-3 border-t pt-3" noValidate>
        <TextField
          label="Add a teammate"
          value={who}
          onChange={(e) => setWho(e.target.value)}
          placeholder="Email or username"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label="Role" value={role} onChange={setRole} options={ROLES} />
          <Button type="submit" size="sm" variant="primary" loading={busy} disabled={!who.trim()}>
            Share
          </Button>
        </div>
        <p className="text-ink-muted text-[0.8125rem]">
          {role === 'viewer'
            ? 'Viewers can read the chats of this bot.'
            : 'This makes them the owner. You keep access as a viewer.'}
        </p>
        {error ? <Banner kind="error">{error}</Banner> : null}
      </form>
      {removing ? (
        <ConfirmDialog
          title="Remove access?"
          confirmLabel="Remove"
          busy={busy}
          onConfirm={() => void remove()}
          onClose={() => setRemoving(null)}
        >
          {removing.username} will no longer see the chats of @{bot.username}.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
