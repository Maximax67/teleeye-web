import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiError, getApi, type Bot, type WebhookInfo } from '@/api';
import { formatFullDateTime, plural } from '@/lib/format';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Spinner } from '@/ui/Spinner';
import { Switch } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';
import { toast } from '@/ui/toastStore';
import { ConfirmDialog } from './parts';
import { settingsError } from './settingsError';

type State =
  | { status: 'loading' }
  | { status: 'off' }
  | { status: 'on'; info: WebhookInfo }
  | { status: 'error'; message: string };

const SECRET = /^[A-Za-z0-9_-]{1,256}$/;

async function fetchState(botId: number): Promise<State> {
  try {
    return { status: 'on', info: await getApi().bots.getWebhook(botId) };
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return { status: 'off' };
    return { status: 'error', message: settingsError(e, 'Could not read the webhook.') };
  }
}

function WebhookForm({
  bot,
  info,
  onDone,
  onCancel,
}: {
  bot: Bot;
  info: WebhookInfo | null;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const [url, setUrl] = useState(info?.url ?? '');
  const [secret, setSecret] = useState('');
  const [drop, setDrop] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const target = url.trim();
    if (target && !/^https?:\/\/\S+$/i.test(target))
      return setError('The forwarding address must start with http:// or https://.');
    if (secret && !SECRET.test(secret))
      return setError('The secret may only contain letters, digits, "_" and "-".');
    setBusy(true);
    setError(null);
    try {
      await getApi().bots.setWebhook(bot.id, {
        url: target || null,
        secret_token: target && secret ? secret : null,
        // an empty list resets Telegram to its default set, which includes every message type
        allowed_updates: [],
        drop_pending_updates: drop,
      });
      toast.success(info ? 'Saved' : 'TeleEye is now receiving updates');
      onDone();
    } catch (e) {
      setError(
        settingsError(e, 'Could not set up the webhook.', {
          400: 'Telegram refused the request. Check that this server has a public HTTPS address.',
        }),
      );
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <TextField
        label="Forward updates to (optional)"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://your-bot.example.com/webhook"
        inputMode="url"
        autoCapitalize="none"
        spellCheck={false}
        hint="TeleEye logs each update, then passes it on to your own bot code at this address."
      />
      {url.trim() ? (
        <TextField
          label="Secret for the forwarded requests (optional)"
          type="password"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          autoComplete="off"
          hint={
            info?.url
              ? 'Leave empty to send no secret. The saved one is not shown.'
              : 'Sent as X-Telegram-Bot-Api-Secret-Token.'
          }
        />
      ) : null}
      <div className="flex items-center justify-between gap-3 text-sm">
        <span>Discard updates that are waiting at Telegram</span>
        <Switch label="Discard waiting updates" checked={drop} onChange={setDrop} />
      </div>
      {error ? <Banner kind="error">{error}</Banner> : null}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" size="sm" loading={busy}>
          {info ? 'Save' : 'Turn on'}
        </Button>
        {onCancel ? (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** Whether Telegram delivers this bot's updates to TeleEye (and on to the team's own code). */
export function WebhookSection({ bot }: { bot: Bot }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [editing, setEditing] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(() => {
    void fetchState(bot.id).then(setState);
  }, [bot.id]);
  useEffect(reload, [reload]);

  const turnOff = async () => {
    setBusy(true);
    try {
      await getApi().bots.deleteWebhook(bot.id, false);
      setState({ status: 'off' });
      toast.success('Delivery turned off');
    } catch (e) {
      toast.error(settingsError(e, 'Could not turn delivery off.'));
    } finally {
      setBusy(false);
      setConfirmOff(false);
    }
  };

  if (state.status === 'loading') {
    return (
      <div className="flex justify-center py-3">
        <Spinner />
      </div>
    );
  }
  if (state.status === 'error') {
    return (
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
    );
  }
  if (state.status === 'off') {
    return (
      <div className="flex flex-col gap-3">
        <Banner kind="warning">
          TeleEye is not receiving this bot&apos;s updates, so new messages will not show up.
        </Banner>
        <WebhookForm bot={bot} info={null} onDone={reload} />
      </div>
    );
  }

  const { info } = state;
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-ink-muted">Status</dt>
        <dd className="text-success font-medium">Receiving updates</dd>
        <dt className="text-ink-muted">Forwarding</dt>
        <dd className="min-w-0 break-all">{info.url ?? 'Off'}</dd>
        <dt className="text-ink-muted">Waiting</dt>
        <dd>{plural(info.pending_update_count ?? 0, 'update')}</dd>
      </dl>
      {info.last_error_message ? (
        <Banner kind="warning">
          Last delivery error
          {info.last_error_date ? ` (${formatFullDateTime(info.last_error_date)})` : ''}:{' '}
          {info.last_error_message}
        </Banner>
      ) : null}
      {editing ? (
        <WebhookForm
          bot={bot}
          info={info}
          onDone={() => {
            setEditing(false);
            reload();
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setEditing(true)}>
            Change forwarding
          </Button>
          <Button size="sm" variant="ghost" onClick={reload}>
            Check again
          </Button>
          <Button size="sm" variant="danger-ghost" onClick={() => setConfirmOff(true)}>
            Turn off
          </Button>
        </div>
      )}
      {confirmOff ? (
        <ConfirmDialog
          title="Turn off delivery?"
          confirmLabel="Turn off"
          busy={busy}
          onConfirm={() => void turnOff()}
          onClose={() => setConfirmOff(false)}
        >
          TeleEye stops receiving new messages for @{bot.username}
          {info.url ? ' and stops forwarding them to your address' : ''}. Messages already saved
          stay.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
