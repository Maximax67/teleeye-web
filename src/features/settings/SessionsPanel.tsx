import { useCallback, useEffect, useState } from 'react';
import { MonitorSmartphone } from 'lucide-react';
import { getApi, type Session } from '@/api';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Spinner } from '@/ui/Spinner';
import { toast } from '@/ui/toastStore';
import { sessionLabel, sessionTime } from './sessionLabel';
import { Card, ConfirmDialog, Tag } from './parts';
import { settingsError } from './settingsError';

type State =
  | { status: 'loading' }
  | { status: 'ready'; sessions: Session[] }
  | { status: 'error'; message: string };

async function fetchSessions(): Promise<State> {
  try {
    const { sessions } = await getApi().auth.sessions();
    // this device first, then the most recently used
    sessions.sort(
      (a, b) =>
        Number(b.is_current) - Number(a.is_current) || b.updated_at.localeCompare(a.updated_at),
    );
    return { status: 'ready', sessions };
  } catch (e) {
    return { status: 'error', message: settingsError(e, 'Could not load your sessions.') };
  }
}

export function SessionsPanel() {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [ending, setEnding] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(() => {
    void fetchSessions().then(setState);
  }, []);
  useEffect(reload, [reload]);

  const end = async () => {
    if (!ending) return;
    setBusy(true);
    try {
      await getApi().auth.revokeSession(ending.id);
      setState((s) =>
        s.status === 'ready'
          ? { status: 'ready', sessions: s.sessions.filter((x) => x.id !== ending.id) }
          : s,
      );
      toast.success('Session ended');
    } catch (e) {
      toast.error(settingsError(e, 'Could not end that session.'));
    } finally {
      setBusy(false);
      setEnding(null);
    }
  };

  return (
    <Card title="Signed-in devices" description="End a session to sign that device out.">
      {state.status === 'loading' ? (
        <div className="flex justify-center py-4">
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
        <ul className="m-0 flex list-none flex-col p-0">
          {state.sessions.map((s) => (
            <li
              key={s.id}
              className="border-line flex items-center gap-3 border-t py-3 first:border-t-0 first:pt-0 last:pb-0"
            >
              <MonitorSmartphone size={20} className="text-ink-muted shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium" title={s.name ?? undefined}>
                  {sessionLabel(s)}
                </div>
                <div className="text-ink-muted text-[0.8125rem]">
                  Last used {sessionTime(s.updated_at)}
                </div>
              </div>
              {s.is_current ? (
                <Tag tone="success">This device</Tag>
              ) : (
                <Button size="sm" variant="danger-ghost" onClick={() => setEnding(s)}>
                  End
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {ending ? (
        <ConfirmDialog
          title="End this session?"
          confirmLabel="End session"
          busy={busy}
          onConfirm={() => void end()}
          onClose={() => setEnding(null)}
        >
          {sessionLabel(ending)} will have to sign in again.
        </ConfirmDialog>
      ) : null}
    </Card>
  );
}
