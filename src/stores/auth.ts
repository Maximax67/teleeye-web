import { create } from 'zustand';
import { ApiError, errorMessage, getApi, sessionHooks, tokenStore, type User } from '@/api';
import { resetAllData } from '@/lib/reset';
import { storage, STORAGE_KEYS } from '@/lib/storage';
import { useBots } from './bots';
import { useDrafts } from './drafts';

export type AuthStatus = 'booting' | 'anon' | 'authed';

interface AuthState {
  status: AuthStatus;
  user: User | null;
  /** Set while `status === 'booting'` when the server could not be reached (shows Retry). */
  bootError: string | null;
  boot: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<void>;
  register: (email: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  setUser: (user: User) => void;
  refreshUser: () => Promise<void>;
  /** The session ended (refresh token rejected, or logged out in another tab). */
  expire: () => void;
}

function cacheUser(user: User | null): void {
  if (user) storage.setJSON(STORAGE_KEYS.user, user);
  else storage.remove(STORAGE_KEYS.user);
}

function clearSession(): void {
  tokenStore.set(null);
  cacheUser(null);
  useBots.getState().reset();
  useDrafts.getState().clear();
  resetAllData();
}

export const useAuth = create<AuthState>()((set, get) => ({
  status: 'booting',
  user: null,
  bootError: null,

  async boot() {
    if (!tokenStore.reload()) {
      set({ status: 'anon', user: null, bootError: null });
      return;
    }
    const cached = storage.getJSON<User>(STORAGE_KEYS.user);
    if (cached && typeof cached.id === 'number') {
      // Open instantly with the cached profile; `/auth/me` is rate limited, revalidate quietly.
      set({ status: 'authed', user: cached, bootError: null });
      void get().refreshUser();
      return;
    }
    set({ status: 'booting', bootError: null });
    try {
      const user = await getApi().auth.me();
      cacheUser(user);
      set({ status: 'authed', user, bootError: null });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearSession();
        set({ status: 'anon', user: null, bootError: null });
      } else {
        set({ bootError: errorMessage(e, 'Cannot reach the server') });
      }
    }
  },

  async login(identifier, password) {
    const tokens = await getApi().auth.login(identifier.trim(), password);
    tokenStore.set(tokens);
    try {
      const user = await getApi().auth.me();
      cacheUser(user);
      set({ status: 'authed', user, bootError: null });
    } catch (e) {
      tokenStore.set(null);
      throw e;
    }
  },

  async register(email, username, password) {
    const tokens = await getApi().auth.register(email.trim(), username.trim(), password);
    tokenStore.set(tokens);
    try {
      const user = await getApi().auth.me();
      cacheUser(user);
      set({ status: 'authed', user, bootError: null });
    } catch (e) {
      tokenStore.set(null);
      throw e;
    }
  },

  async logout() {
    try {
      await getApi().auth.logout();
    } catch {
      /* the local session is dropped regardless */
    }
    clearSession();
    set({ status: 'anon', user: null });
  },

  async logoutAll() {
    await getApi().auth.logoutAll();
    clearSession();
    set({ status: 'anon', user: null });
  },

  setUser(user) {
    cacheUser(user);
    set({ user });
  },

  async refreshUser() {
    try {
      const user = await getApi().auth.me();
      cacheUser(user);
      if (get().status === 'authed') set({ user });
    } catch {
      /* offline / rate limited: keep the cached profile; a revoked session is handled by the 401 flow */
    }
  },

  expire() {
    if (get().status === 'anon') return;
    cacheUser(null);
    useBots.getState().reset();
    useDrafts.getState().clear();
    resetAllData();
    set({ status: 'anon', user: null, bootError: null });
  },
}));

export function isAdminRole(user: User | null): boolean {
  return user?.role === 'admin' || user?.role === 'god';
}

/** Wire the HTTP layer and other tabs to the auth store (called once from main.tsx). */
export function initAuthSession(): () => void {
  sessionHooks.onExpired = () => useAuth.getState().expire();
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEYS.tokens) return;
    tokenStore.reload();
    const st = useAuth.getState();
    if (e.newValue == null && st.status === 'authed') st.expire();
    else if (e.newValue != null && st.status === 'anon') void st.boot();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    sessionHooks.onExpired = null;
    window.removeEventListener('storage', onStorage);
  };
}
