/**
 * Safe wrapper around localStorage: Safari private mode, blocked storage and quota errors must never
 * crash the app. Falls back to an in-memory map for the lifetime of the page.
 */
const memory = new Map<string, string>();
let backend: Storage | null | undefined;

function ls(): Storage | null {
  if (backend !== undefined) return backend;
  try {
    const s = window.localStorage;
    const probe = '__teleeye_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    backend = s;
  } catch {
    backend = null;
  }
  return backend;
}

export const storage = {
  get(key: string): string | null {
    try {
      const s = ls();
      return s ? s.getItem(key) : (memory.get(key) ?? null);
    } catch {
      return memory.get(key) ?? null;
    }
  },
  set(key: string, value: string): void {
    memory.set(key, value);
    try {
      ls()?.setItem(key, value);
    } catch {
      /* quota exceeded / blocked: keep the in-memory copy */
    }
  },
  remove(key: string): void {
    memory.delete(key);
    try {
      ls()?.removeItem(key);
    } catch {
      /* ignore */
    }
  },
  getJSON<T>(key: string): T | null {
    const raw = storage.get(key);
    if (raw == null) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  },
  setJSON(key: string, value: unknown): void {
    try {
      storage.set(key, JSON.stringify(value));
    } catch {
      /* unserialisable: ignore */
    }
  },
};

export const STORAGE_KEYS = {
  tokens: 'teleeye_tokens',
  user: 'teleeye_user',
  settings: 'teleeye_settings',
  botFilter: 'teleeye_bot_filter',
  apiUrl: 'teleeye_api_url',
  returnTo: 'teleeye_return_to',
  drafts: 'teleeye_drafts',
} as const;
