import { create } from 'zustand';
import { storage, STORAGE_KEYS } from '@/lib/storage';

const MAX_DRAFTS = 40;
const SAVE_DELAY_MS = 400;

interface Persisted {
  texts: Record<string, string>;
  bots: Record<string, number>;
}

interface DraftsState extends Persisted {
  setText: (scopeKey: string, text: string) => void;
  setBot: (chatId: number, botId: number) => void;
  clear: () => void;
}

function load(): Persisted {
  const raw = storage.getJSON<Partial<Persisted>>(STORAGE_KEYS.drafts);
  const texts: Record<string, string> = {};
  const bots: Record<string, number> = {};
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw.texts ?? {}))
      if (typeof v === 'string' && v) texts[k] = v;
    for (const [k, v] of Object.entries(raw.bots ?? {})) if (typeof v === 'number') bots[k] = v;
  }
  return { texts, bots };
}

let timer: ReturnType<typeof setTimeout> | null = null;

/** Unsent text per conversation and the bot last used per chat; survives reloads, dies with the session. */
export const useDrafts = create<DraftsState>()((set, get) => {
  const save = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      const { texts, bots } = get();
      storage.setJSON(STORAGE_KEYS.drafts, { texts, bots });
    }, SAVE_DELAY_MS);
  };
  return {
    ...load(),
    setText(scopeKey, text) {
      const texts = { ...get().texts };
      delete texts[scopeKey];
      if (text) {
        texts[scopeKey] = text; // re-inserted last = most recent
        const keys = Object.keys(texts);
        for (const k of keys.slice(0, Math.max(0, keys.length - MAX_DRAFTS))) delete texts[k];
      }
      set({ texts });
      save();
    },
    setBot(chatId, botId) {
      if (get().bots[chatId] === botId) return;
      set({ bots: { ...get().bots, [chatId]: botId } });
      save();
    },
    clear() {
      if (timer) clearTimeout(timer);
      storage.remove(STORAGE_KEYS.drafts);
      set({ texts: {}, bots: {} });
    },
  };
});
