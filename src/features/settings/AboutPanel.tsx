import { getApiUrl } from '@/api';
import { Card, SettingRow } from './parts';

const LIMITS = [
  'A bot only sees what Telegram sends it: history from before it joined, and messages hidden by privacy mode, never arrive.',
  'Telegram does not tell bots when a message is deleted. Reactions are not shown.',
  'Poll counts are those at the moment the message arrived.',
  'Files over 20 MB cannot be downloaded through a bot.',
  'Custom emoji and animated stickers show as a plain emoji or a still picture.',
  'Buttons under bot messages only work when they open a link or copy text.',
];

export function AboutPanel() {
  return (
    <>
      <Card title="TeleEye" description="Read and answer the chats of your team's Telegram bots.">
        <SettingRow label="Server" hint="Change it on the sign-in screen.">
          <code className="text-ink-muted max-w-48 truncate text-xs">{getApiUrl()}</code>
        </SettingRow>
        <SettingRow label="Telegram Bot API">
          <span className="text-ink-muted text-sm">10.5</span>
        </SettingRow>
      </Card>
      <Card title="Good to know">
        <ul className="text-ink-muted m-0 flex list-disc flex-col gap-1.5 pl-5 text-sm">
          {LIMITS.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </Card>
    </>
  );
}
