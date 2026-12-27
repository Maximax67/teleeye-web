import { cn } from '@/lib/cn';
import { useSettings, type TextSize, type ThemePref, type WallpaperPref } from '@/stores/settings';
import { Button } from '@/ui/Button';
import { Segmented } from '@/ui/Segmented';
import { Switch } from '@/ui/Switch';
import { Card, SettingRow } from './parts';

const THEMES: readonly { value: ThemePref; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];
const SIZES: readonly { value: TextSize; label: string }[] = [
  { value: 'small', label: 'S' },
  { value: 'default', label: 'M' },
  { value: 'large', label: 'L' },
  { value: 'xlarge', label: 'XL' },
];
const WALLPAPERS: readonly { value: WallpaperPref; label: string }[] = [
  { value: 'doodles', label: 'Doodles' },
  { value: 'gradient', label: 'Gradient' },
  { value: 'plain', label: 'Plain' },
];

function Preview() {
  const bubble = 'shadow-soft max-w-[80%] rounded-2xl px-3 py-1.5';
  return (
    <div
      className="wallpaper rounded-card border-line flex flex-col gap-1.5 border p-3"
      aria-hidden
    >
      <div className={cn(bubble, 'bg-bubble-in text-bubble-in-ink self-start')}>
        Can someone check the invoice?
      </div>
      <div className={cn(bubble, 'bg-bubble-out text-bubble-out-ink self-end')}>On it.</div>
    </div>
  );
}

export function AppearancePanel() {
  const { theme, textSize, wallpaper, enterToSend, update, reset } = useSettings();
  return (
    <>
      <Preview />
      <Card>
        <SettingRow label="Theme">
          <Segmented
            label="Theme"
            value={theme}
            onChange={(v) => update({ theme: v })}
            options={THEMES}
          />
        </SettingRow>
        <SettingRow label="Text size">
          <Segmented
            label="Text size"
            value={textSize}
            onChange={(v) => update({ textSize: v })}
            options={SIZES}
          />
        </SettingRow>
        <SettingRow label="Chat background">
          <Segmented
            label="Chat background"
            value={wallpaper}
            onChange={(v) => update({ wallpaper: v })}
            options={WALLPAPERS}
          />
        </SettingRow>
        <SettingRow
          label="Send with Enter"
          hint={
            enterToSend
              ? 'Shift+Enter starts a new line.'
              : 'Enter starts a new line. Ctrl/⌘+Enter sends.'
          }
        >
          <Switch
            label="Send with Enter"
            checked={enterToSend}
            onChange={(v) => update({ enterToSend: v })}
          />
        </SettingRow>
      </Card>
      <Button variant="ghost" size="sm" onClick={reset} className="self-start">
        Reset to defaults
      </Button>
    </>
  );
}
