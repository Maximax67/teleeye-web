import { Bot as BotIcon } from 'lucide-react';
import { useBots } from '@/stores/bots';
import { IconButton } from '@/ui/IconButton';
import { Menu, type MenuEntry } from '@/ui/Menu';
import { useMenu } from '@/ui/useMenu';

/** Restricts the whole app to some of the user's bots. Hidden while there is only one bot. */
export function BotFilter() {
  const bots = useBots((s) => s.bots);
  const selected = useBots((s) => s.selected);
  const menu = useMenu();
  if (bots.length < 2) return null;
  const active = selected.length > 0;
  const entries: MenuEntry[] = [
    { heading: 'Show chats of', key: 'h' },
    {
      key: 'all',
      label: 'All bots',
      checked: !active,
      onSelect: () => useBots.getState().setSelected([]),
    },
    { separator: true, key: 's' },
    ...bots.map<MenuEntry>((b) => ({
      key: String(b.id),
      label: `${b.first_name} (@${b.username})`,
      icon: <BotIcon size={16} />,
      checked: selected.includes(b.id),
      keepOpen: true,
      onSelect: () => useBots.getState().toggle(b.id),
    })),
  ];
  return (
    <>
      <IconButton
        label={active ? `Bot filter: ${selected.length} of ${bots.length} bots` : 'Bot filter'}
        onClick={menu.openFrom}
        active={active}
      >
        <BotIcon size={20} />
      </IconButton>
      <Menu anchor={menu.anchor} entries={entries} onClose={menu.close} label="Bot filter" />
    </>
  );
}
