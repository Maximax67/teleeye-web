import { create } from 'zustand';
import { storage, STORAGE_KEYS } from '@/lib/storage';

export type ThemePref = 'system' | 'light' | 'dark';
export type WallpaperPref = 'doodles' | 'gradient' | 'plain' | 'none';
export type TextSize = 'small' | 'default' | 'large' | 'xlarge';

export const TEXT_SCALE: Record<TextSize, number> = {
  small: 0.9,
  default: 1,
  large: 1.1,
  xlarge: 1.2,
};

export const SIDEBAR_MIN = 280;
export const SIDEBAR_MAX = 480;
export const SIDEBAR_DEFAULT = 360;

export interface Settings {
  theme: ThemePref;
  textSize: TextSize;
  wallpaper: WallpaperPref;
  /** true: Enter sends, Shift+Enter inserts a newline; false: Ctrl/⌘+Enter sends. */
  enterToSend: boolean;
  sidebarWidth: number;
  /** "Safe mode": no message box and no sending, for people who mostly read. Per device. */
  readOnly: boolean;
}

interface SettingsState extends Settings {
  update: (patch: Partial<Settings>) => void;
  reset: () => void;
}

const THEMES: readonly ThemePref[] = ['system', 'light', 'dark'];
const WALLPAPERS: readonly WallpaperPref[] = ['doodles', 'gradient', 'plain', 'none'];
const TEXT_SIZES = Object.keys(TEXT_SCALE) as TextSize[];

function isCoarsePointer(): boolean {
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

export function defaultSettings(): Settings {
  return {
    theme: 'system',
    textSize: 'default',
    wallpaper: 'doodles',
    enterToSend: !isCoarsePointer(),
    sidebarWidth: SIDEBAR_DEFAULT,
    readOnly: false,
  };
}

export function clampSidebar(width: number): number {
  return Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(width)));
}

/** Reads persisted settings defensively: anything unknown falls back to the default. */
export function loadSettings(): Settings {
  const base = defaultSettings();
  const raw = storage.getJSON<Record<string, unknown>>(STORAGE_KEYS.settings);
  const src =
    raw && typeof raw === 'object' && raw.state && typeof raw.state === 'object'
      ? (raw.state as Record<string, unknown>)
      : (raw ?? {});
  const legacyTheme = storage.get('teleeye_theme');
  const theme = (src.theme ?? legacyTheme) as ThemePref;
  return {
    theme: THEMES.includes(theme) ? theme : base.theme,
    textSize: TEXT_SIZES.includes(src.textSize as TextSize)
      ? (src.textSize as TextSize)
      : base.textSize,
    wallpaper: WALLPAPERS.includes(src.wallpaper as WallpaperPref)
      ? (src.wallpaper as WallpaperPref)
      : base.wallpaper,
    enterToSend: typeof src.enterToSend === 'boolean' ? src.enterToSend : base.enterToSend,
    sidebarWidth:
      typeof src.sidebarWidth === 'number' && Number.isFinite(src.sidebarWidth)
        ? clampSidebar(src.sidebarWidth)
        : base.sidebarWidth,
    readOnly: src.readOnly === true,
  };
}

function persisted(s: Settings): Settings {
  return {
    theme: s.theme,
    textSize: s.textSize,
    wallpaper: s.wallpaper,
    enterToSend: s.enterToSend,
    sidebarWidth: s.sidebarWidth,
    readOnly: s.readOnly,
  };
}

export const useSettings = create<SettingsState>()((set) => ({
  ...loadSettings(),
  update: (patch) => {
    const next = { ...patch };
    if (next.sidebarWidth != null) next.sidebarWidth = clampSidebar(next.sidebarWidth);
    set(next);
  },
  // safe mode is a guard, not a looks preference: "reset to defaults" leaves it alone
  reset: () => set((s) => ({ ...defaultSettings(), readOnly: s.readOnly })),
}));

useSettings.subscribe((s) => storage.setJSON(STORAGE_KEYS.settings, persisted(s)));

export function resolveTheme(pref: ThemePref): 'light' | 'dark' {
  if (pref !== 'system') return pref;
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

const THEME_COLOR = { light: '#ffffff', dark: '#0e1014' } as const;

/** Mirrors the settings onto <html> (data attributes + CSS variables). Idempotent. */
export function applySettings(s: Settings = useSettings.getState()): void {
  const root = document.documentElement;
  const theme = resolveTheme(s.theme);
  root.setAttribute('data-theme', theme);
  root.style.colorScheme = theme;
  root.setAttribute('data-wallpaper', s.wallpaper);
  root.style.setProperty('--text-scale', String(TEXT_SCALE[s.textSize]));
  root.style.setProperty('--sidebar-width', `${s.sidebarWidth}px`);

  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  metas.forEach((m, i) => {
    if (i === 0) {
      m.removeAttribute('media');
      m.content = THEME_COLOR[theme];
    } else m.remove();
  });
}

/** Start applying settings to the document and following the OS theme. Returns a disposer. */
export function initSettings(): () => void {
  applySettings();
  const unsub = useSettings.subscribe((s, prev) => {
    if (
      s.theme !== prev.theme ||
      s.textSize !== prev.textSize ||
      s.wallpaper !== prev.wallpaper ||
      s.sidebarWidth !== prev.sidebarWidth
    ) {
      applySettings(s);
    }
  });
  // another tab changed the settings; safe mode in particular has to hold everywhere
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEYS.settings) useSettings.setState(loadSettings());
  };
  window.addEventListener('storage', onStorage);
  let mql: MediaQueryList | null = null;
  const onSystem = () => {
    if (useSettings.getState().theme === 'system') applySettings();
  };
  try {
    mql = window.matchMedia('(prefers-color-scheme: dark)');
    mql.addEventListener('change', onSystem);
  } catch {
    /* no matchMedia */
  }
  return () => {
    window.removeEventListener('storage', onStorage);
    unsub();
    mql?.removeEventListener('change', onSystem);
  };
}
