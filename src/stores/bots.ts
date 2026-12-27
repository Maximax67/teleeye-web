import { create } from 'zustand';
import { errorMessage, getApi, type Bot } from '@/api';
import { resetAllData } from '@/lib/reset';
import { storage, STORAGE_KEYS } from '@/lib/storage';

interface BotsState {
  bots: Bot[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  /** Bot filter (docs/API_CONTRACT.md `bots` param). Empty = every bot the user may see. */
  selected: number[];
  load: (force?: boolean) => Promise<void>;
  setSelected: (ids: number[]) => void;
  toggle: (id: number) => void;
  add: (token: string) => Promise<Bot>;
  remove: (id: number) => Promise<void>;
  reset: () => void;
}

function loadSelected(): number[] {
  const raw = storage.getJSON<unknown>(STORAGE_KEYS.botFilter);
  return Array.isArray(raw) ? raw.filter((x): x is number => typeof x === 'number') : [];
}

let inflight: Promise<void> | null = null;

export const useBots = create<BotsState>()((set, get) => ({
  bots: [],
  status: 'idle',
  error: null,
  selected: loadSelected(),

  load(force = false) {
    if (inflight) return inflight;
    if (!force && get().status === 'ready') return Promise.resolve();
    if (get().status !== 'ready') set({ status: 'loading', error: null });
    inflight = (async () => {
      try {
        const { bots } = await getApi().bots.list();
        const ids = new Set(bots.map((b) => b.id));
        const selected = get().selected.filter((id) => ids.has(id));
        const filterChanged = selected.length !== get().selected.length;
        set({ bots, status: 'ready', error: null, ...(filterChanged ? { selected } : {}) });
        if (filterChanged) {
          storage.setJSON(STORAGE_KEYS.botFilter, selected);
          resetAllData();
        }
      } catch (e) {
        set({ status: get().bots.length ? 'ready' : 'error', error: errorMessage(e) });
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  },

  setSelected(ids) {
    const next = [...new Set(ids)].sort((a, b) => a - b);
    const prev = get().selected;
    if (next.length === prev.length && next.every((v, i) => v === prev[i])) return;
    set({ selected: next });
    storage.setJSON(STORAGE_KEYS.botFilter, next);
    // visibility depends on the filter: chats, threads and messages must be re-fetched
    resetAllData();
  },

  toggle(id) {
    const { selected, bots } = get();
    const all = bots.map((b) => b.id);
    const current = selected.length ? selected : all;
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    // selecting everything (or nothing) means "no filter"
    get().setSelected(next.length === all.length || next.length === 0 ? [] : next);
  },

  async add(token) {
    const bot = await getApi().bots.add(token.trim());
    set((s) => ({ bots: [...s.bots.filter((b) => b.id !== bot.id), bot] }));
    resetAllData();
    return bot;
  },

  async remove(id) {
    await getApi().bots.remove(id);
    const selected = get().selected.filter((x) => x !== id);
    set((s) => ({ bots: s.bots.filter((b) => b.id !== id), selected }));
    storage.setJSON(STORAGE_KEYS.botFilter, selected);
    resetAllData();
  },

  reset: () => set({ bots: [], status: 'idle', error: null }),
}));

/** Bot ids for the `bots` query parameter (undefined = no filter). */
export function botsParam(): number[] | undefined {
  const { selected } = useBots.getState();
  return selected.length ? selected : undefined;
}

export function knownBotIds(): Set<number> {
  return new Set(useBots.getState().bots.map((b) => b.id));
}
