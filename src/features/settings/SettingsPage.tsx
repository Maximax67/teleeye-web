import {
  ArrowLeft,
  Bot,
  ChevronRight,
  Folder,
  Info,
  LogOut,
  MonitorSmartphone,
  Palette,
  ShieldCheck,
  User,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useLayoutMode } from '@/lib/hooks';
import { goBack, useRoute, type SettingsTab } from '@/lib/router';
import { useAuth } from '@/stores/auth';
import { useSettings } from '@/stores/settings';
import { Avatar } from '@/ui/Avatar';
import { IconButton } from '@/ui/IconButton';
import { Link } from '@/ui/Link';
import { Switch } from '@/ui/Switch';
import { AboutPanel } from './AboutPanel';
import { AppearancePanel } from './AppearancePanel';
import { BotsPanel } from './BotsPanel';
import { FoldersPanel } from './FoldersPanel';
import { ProfilePanel } from './ProfilePanel';
import { SessionsPanel } from './SessionsPanel';

const TABS: readonly { id: SettingsTab; label: string; icon: ReactNode }[] = [
  { id: 'bots', label: 'Bots', icon: <Bot size={20} /> },
  { id: 'folders', label: 'Folders', icon: <Folder size={20} /> },
  { id: 'profile', label: 'Profile', icon: <User size={20} /> },
  { id: 'sessions', label: 'Devices', icon: <MonitorSmartphone size={20} /> },
  { id: 'appearance', label: 'Appearance', icon: <Palette size={20} /> },
  { id: 'about', label: 'About', icon: <Info size={20} /> },
];

const PANELS: Record<SettingsTab, () => ReactNode> = {
  bots: BotsPanel,
  folders: FoldersPanel,
  profile: ProfilePanel,
  sessions: SessionsPanel,
  appearance: AppearancePanel,
  about: AboutPanel,
};

function Header({
  title,
  onBack,
  backLabel,
}: {
  title: string;
  onBack?: () => void;
  backLabel?: string;
}) {
  return (
    <header className="pt-safe border-line flex min-h-14 shrink-0 items-center gap-1 border-b px-1.5">
      {onBack ? (
        <IconButton label={backLabel ?? 'Back'} onClick={onBack}>
          <ArrowLeft size={22} />
        </IconButton>
      ) : null}
      <h1 className="px-2 text-lg font-semibold">{title}</h1>
    </header>
  );
}

/** Read-only switch, kept one tap away: nothing can be sent by accident while it is on. */
function SafeMode() {
  const readOnly = useSettings((s) => s.readOnly);
  return (
    <div className="border-line mt-1 flex min-h-14 items-center gap-3 border-y px-4 py-2">
      <ShieldCheck size={20} className={readOnly ? 'text-accent' : 'text-ink-muted'} />
      <div className="min-w-0 flex-1">
        <div className="text-[0.9375rem] font-medium">Safe mode</div>
        <div className="text-ink-muted text-[0.8125rem]">
          {readOnly ? 'On: you can read, not send' : 'Hides the message box'}
        </div>
      </div>
      <Switch
        label="Safe mode"
        checked={readOnly}
        onChange={(v) => useSettings.getState().update({ readOnly: v })}
      />
    </div>
  );
}

function Menu({ active }: { active: SettingsTab | null }) {
  const user = useAuth((s) => s.user);
  return (
    <nav aria-label="Settings" className="scroll-y flex min-h-0 flex-1 flex-col py-1">
      {user ? (
        <div className="flex items-center gap-3 px-4 py-3">
          <Avatar name={user.username} colorKey={user.id} size={48} />
          <div className="min-w-0">
            <div className="truncate font-semibold">{user.username}</div>
            <div className="text-ink-muted truncate text-sm">{user.email}</div>
          </div>
        </div>
      ) : null}
      {TABS.map((t) => (
        <Link
          key={t.id}
          to={{ name: 'settings', tab: t.id }}
          replace={active != null}
          aria-current={active === t.id ? 'page' : undefined}
          className={cn(
            'tap flex min-h-12 items-center gap-3 px-4 transition-colors',
            active === t.id ? 'bg-accent-soft' : 'hover:bg-subtle active:bg-subtle',
          )}
        >
          <span className={active === t.id ? 'text-accent' : 'text-ink-muted'}>{t.icon}</span>
          <span className="flex-1 text-[0.9375rem] font-medium">{t.label}</span>
          {active == null ? <ChevronRight size={18} className="text-ink-subtle" /> : null}
        </Link>
      ))}
      <SafeMode />
      <button
        type="button"
        onClick={() => void useAuth.getState().logout()}
        className="hover:bg-subtle text-danger tap flex min-h-12 items-center gap-3 px-4 text-left text-[0.9375rem] font-medium"
      >
        <LogOut size={20} />
        Sign out
      </button>
    </nav>
  );
}

export function SettingsPage() {
  const route = useRoute();
  const phone = useLayoutMode() === 'phone';
  const chosen = route.name === 'settings' ? route.tab : null;
  const active = chosen ?? (phone ? null : 'bots');

  if (!active) {
    return (
      <div className="bg-canvas flex h-full min-h-0 flex-col">
        <Header title="Settings" onBack={() => goBack('#/')} backLabel="Back to chats" />
        <Menu active={null} />
      </div>
    );
  }

  const Panel = PANELS[active];
  return (
    <div className="bg-canvas flex h-full min-h-0">
      {phone ? null : (
        <div className="border-line flex w-72 shrink-0 flex-col border-r">
          <Header title="Settings" onBack={() => goBack('#/')} backLabel="Back to chats" />
          <Menu active={active} />
        </div>
      )}
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Header
          title={TABS.find((t) => t.id === active)?.label ?? 'Settings'}
          onBack={phone ? () => goBack('#/settings') : undefined}
          backLabel="Back to settings"
        />
        <div className="scroll-y bg-subtle min-h-0 flex-1">
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 p-3 pb-10 sm:p-4">
            <Panel key={active} />
          </div>
        </div>
      </main>
    </div>
  );
}
