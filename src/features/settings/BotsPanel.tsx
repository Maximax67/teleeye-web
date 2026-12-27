import { useEffect, useState, type FormEvent } from 'react';
import { Bot as BotIcon, ChevronDown, Radio, Users } from 'lucide-react';
import { getApi, type Bot } from '@/api';
import { cn } from '@/lib/cn';
import { botTokenError } from '@/lib/validation';
import { isAdminRole, useAuth } from '@/stores/auth';
import { useBots } from '@/stores/bots';
import { Avatar } from '@/ui/Avatar';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { Spinner } from '@/ui/Spinner';
import { TextField } from '@/ui/TextField';
import { toast } from '@/ui/toastStore';
import { Card, ConfirmDialog, Tag } from './parts';
import { settingsError } from './settingsError';
import { TeamSection } from './TeamSection';
import { WebhookSection } from './WebhookSection';

function AddBot() {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const invalid = botTokenError(token);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    try {
      const bot = await useBots.getState().add(token);
      setToken('');
      toast.success(`@${bot.username} connected. Turn on delivery below so its messages show up.`);
    } catch (e) {
      setError(
        settingsError(e, 'Could not connect the bot.', {
          400: 'Telegram did not accept this token.',
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Connect a bot"
      description="Create one with @BotFather in Telegram and paste its token here."
    >
      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        <TextField
          label="Bot token"
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="123456789:AA…"
          autoComplete="off"
          spellCheck={false}
          hint="If a teammate already connected this bot, you become its owner and they stay a viewer."
        />
        {error ? <Banner kind="error">{error}</Banner> : null}
        <Button
          type="submit"
          variant="primary"
          loading={busy}
          disabled={!token.trim()}
          className="self-start"
        >
          Connect
        </Button>
      </form>
    </Card>
  );
}

type Open = 'delivery' | 'team' | null;

function Disclosure({
  icon,
  label,
  open,
  onToggle,
}: {
  icon: React.ReactNode;
  label: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="hover:bg-subtle border-line flex min-h-11 w-full items-center gap-2.5 border-t px-4 text-left text-sm font-medium"
    >
      <span className="text-ink-muted">{icon}</span>
      <span className="flex-1">{label}</span>
      <ChevronDown
        size={16}
        className={cn('text-ink-subtle transition-transform', open && 'rotate-180')}
      />
    </button>
  );
}

function BotCard({ bot, canManage }: { bot: Bot; canManage: boolean }) {
  const me = useAuth((s) => s.user?.id);
  const [open, setOpen] = useState<Open>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const name = [bot.first_name, bot.last_name].filter(Boolean).join(' ');
  const toggle = (which: Exclude<Open, null>) => setOpen((cur) => (cur === which ? null : which));

  const remove = async () => {
    setBusy(true);
    try {
      if (canManage) {
        // stop Telegram from retrying against a bot we are about to forget; removing works either way
        await getApi()
          .bots.deleteWebhook(bot.id, false)
          .catch(() => undefined);
        await useBots.getState().remove(bot.id);
        toast.success(`@${bot.username} removed`);
      } else if (me != null) {
        await getApi().bots.removeMember(bot.id, me);
        await useBots.getState().load(true);
        toast.success(`You left @${bot.username}`);
      }
    } catch (e) {
      toast.error(
        settingsError(e, canManage ? 'Could not remove the bot.' : 'Could not leave the bot.'),
      );
      setBusy(false);
      setConfirm(false);
    }
  };

  return (
    <section
      className="bg-elevated border-line rounded-card overflow-hidden border"
      aria-label={name}
    >
      <div className="flex items-start gap-3 p-4">
        <Avatar
          name={name}
          colorKey={bot.id}
          size={44}
          source={{ kind: 'userAvatar', userId: bot.id }}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate font-semibold">{name}</span>
            {bot.role ? (
              <Tag tone={bot.role === 'owner' ? 'accent' : 'neutral'}>
                {bot.role === 'owner' ? 'Owner' : 'Viewer'}
              </Tag>
            ) : null}
          </div>
          <div className="text-ink-muted truncate text-sm">@{bot.username}</div>
          {bot.can_read_all_group_messages === false ? (
            <p className="text-warning mt-2 text-[0.8125rem]">
              Privacy mode is on: in groups this bot only receives commands, replies to it and
              mentions. To log everything, turn it off with /setprivacy in @BotFather, then add the
              bot to the group again.
            </p>
          ) : bot.can_read_all_group_messages ? (
            <p className="text-ink-muted mt-2 text-[0.8125rem]">
              Receives all messages in its groups.
            </p>
          ) : null}
          {bot.can_join_groups === false ? (
            <p className="text-ink-muted mt-1 text-[0.8125rem]">Cannot be added to groups.</p>
          ) : null}
        </div>
      </div>

      {canManage ? (
        <>
          <Disclosure
            icon={<Radio size={16} />}
            label="Message delivery"
            open={open === 'delivery'}
            onToggle={() => toggle('delivery')}
          />
          {open === 'delivery' ? (
            <div className="px-4 pt-3 pb-4">
              <WebhookSection bot={bot} />
            </div>
          ) : null}
          <Disclosure
            icon={<Users size={16} />}
            label="Team access"
            open={open === 'team'}
            onToggle={() => toggle('team')}
          />
          {open === 'team' ? (
            <div className="px-4 pt-3 pb-4">
              <TeamSection bot={bot} />
            </div>
          ) : null}
        </>
      ) : null}
      <div className="border-line border-t px-2 py-1.5">
        <Button size="sm" variant="danger-ghost" onClick={() => setConfirm(true)}>
          {canManage ? 'Remove bot' : 'Leave'}
        </Button>
      </div>

      {confirm ? (
        <ConfirmDialog
          title={canManage ? `Remove @${bot.username}?` : `Leave @${bot.username}?`}
          confirmLabel={canManage ? 'Remove bot' : 'Leave'}
          busy={busy}
          onConfirm={() => void remove()}
          onClose={() => setConfirm(false)}
        >
          {canManage
            ? 'Message delivery is turned off and everyone this bot is shared with loses access to its chats.'
            : 'You will no longer see the chats of this bot.'}
        </ConfirmDialog>
      ) : null}
    </section>
  );
}

export function BotsPanel() {
  const bots = useBots((s) => s.bots);
  const status = useBots((s) => s.status);
  const error = useBots((s) => s.error);
  const user = useAuth((s) => s.user);
  const admin = isAdminRole(user);

  useEffect(() => {
    void useBots.getState().load(true);
  }, []);

  return (
    <>
      <AddBot />
      {status === 'loading' && bots.length === 0 ? (
        <div className="flex justify-center py-6">
          <Spinner size={24} />
        </div>
      ) : null}
      {status === 'error' && bots.length === 0 ? (
        <Banner
          kind="error"
          action={
            <Button size="sm" onClick={() => void useBots.getState().load(true)}>
              Retry
            </Button>
          }
        >
          {error}
        </Banner>
      ) : null}
      {status === 'ready' && bots.length === 0 ? (
        <EmptyState icon={<BotIcon size={26} />} title="No bots yet">
          Connect a bot, turn on delivery, then add it to a group or send it a message.
        </EmptyState>
      ) : null}
      {bots.map((bot) => (
        <BotCard key={bot.id} bot={bot} canManage={admin || bot.role === 'owner'} />
      ))}
    </>
  );
}
