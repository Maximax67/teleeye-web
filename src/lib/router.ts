import { useMemo, useSyncExternalStore } from 'react';

export type SettingsTab = 'profile' | 'bots' | 'folders' | 'sessions' | 'appearance' | 'about';
export const SETTINGS_TABS: readonly SettingsTab[] = [
  'profile',
  'bots',
  'folders',
  'sessions',
  'appearance',
  'about',
];

export type ThreadRef =
  { kind: 'topic'; id: number } | { kind: 'reply'; id: number } | { kind: 'all' };

export type Route =
  | { name: 'home' }
  | { name: 'archive' }
  | { name: 'chat'; chatId: number; thread: ThreadRef | null; focus: number | null }
  | { name: 'settings'; tab: SettingsTab | null }
  | { name: 'login' }
  | { name: 'signup' }
  | { name: 'reset'; email: string | null }
  | { name: 'notfound' };

const INT = /^-?\d+$/;

export function parseHash(hash: string): Route {
  let raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!raw || raw === '/') return { name: 'home' };
  if (!raw.startsWith('/')) raw = `/${raw}`;
  const q = raw.indexOf('?');
  const path = q === -1 ? raw : raw.slice(0, q);
  const params = new URLSearchParams(q === -1 ? '' : raw.slice(q + 1));
  const parts = path.split('/').filter(Boolean);
  const head = parts[0];

  if (head === 'c' && parts[1] !== undefined && INT.test(parts[1])) {
    const chatId = Number(parts[1]);
    const focusRaw = params.get('m');
    const focus = focusRaw && INT.test(focusRaw) ? Number(focusRaw) : null;
    const kind = parts[2];
    const id = parts[3];
    let thread: ThreadRef | null = null;
    if (kind === 't' && id === 'all') thread = { kind: 'all' };
    else if (kind === 't' && id !== undefined && INT.test(id))
      thread = { kind: 'topic', id: Number(id) };
    else if (kind === 'r' && id !== undefined && INT.test(id))
      thread = { kind: 'reply', id: Number(id) };
    else if (kind !== undefined) return { name: 'notfound' };
    return { name: 'chat', chatId, thread, focus };
  }
  if (head === 'archive' && parts.length === 1) return { name: 'archive' };
  if (head === 'settings') {
    const tab = parts[1] as SettingsTab | undefined;
    return { name: 'settings', tab: tab && SETTINGS_TABS.includes(tab) ? tab : null };
  }
  if (head === 'login') return { name: 'login' };
  if (head === 'signup') return { name: 'signup' };
  if (head === 'reset-password') return { name: 'reset', email: params.get('email') };
  return { name: 'notfound' };
}

export function routeToHash(route: Route): string {
  switch (route.name) {
    case 'home':
      return '#/';
    case 'archive':
      return '#/archive';
    case 'chat': {
      let s = `#/c/${route.chatId}`;
      const t = route.thread;
      if (t) s += t.kind === 'all' ? '/t/all' : `/${t.kind === 'topic' ? 't' : 'r'}/${t.id}`;
      if (route.focus != null) s += `?m=${route.focus}`;
      return s;
    }
    case 'settings':
      return route.tab ? `#/settings/${route.tab}` : '#/settings';
    case 'login':
      return '#/login';
    case 'signup':
      return '#/signup';
    case 'reset':
      return route.email
        ? `#/reset-password?email=${encodeURIComponent(route.email)}`
        : '#/reset-password';
    default:
      return '#/';
  }
}

export function chatHref(chatId: number, thread?: ThreadRef | null, focus?: number | null): string {
  return routeToHash({ name: 'chat', chatId, thread: thread ?? null, focus: focus ?? null });
}

// ---- navigation state -------------------------------------------------------------------------
const listeners = new Set<() => void>();

function readIndex(): number {
  const s = history.state as { idx?: unknown } | null;
  return s && typeof s.idx === 'number' ? s.idx : 0;
}

if (typeof window !== 'undefined') {
  if (!(history.state && typeof (history.state as { idx?: unknown }).idx === 'number')) {
    history.replaceState({ ...(history.state as object | null), idx: 0 }, '');
  }
  const emit = () => listeners.forEach((l) => l());
  window.addEventListener('popstate', emit);
  window.addEventListener('hashchange', emit);
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

const getHash = () => (typeof location === 'undefined' ? '' : location.hash);

export function navigate(to: string | Route, opts: { replace?: boolean } = {}): void {
  const raw = typeof to === 'string' ? to : routeToHash(to);
  const next = raw.startsWith('#') ? raw : `#${raw}`;
  if (next === location.hash) return;
  const idx = readIndex() + (opts.replace ? 0 : 1);
  if (opts.replace) history.replaceState({ idx }, '', next);
  else history.pushState({ idx }, '', next);
  listeners.forEach((l) => l());
}

/** True when going "back" stays inside the app. */
export function canGoBack(): boolean {
  return readIndex() > 0;
}

/** Back arrow: real history when the previous entry is ours, otherwise the parent route (replace). */
export function goBack(fallback: string | Route = { name: 'home' }): void {
  if (canGoBack()) history.back();
  else navigate(fallback, { replace: true });
}

export function useHash(): string {
  return useSyncExternalStore(subscribe, getHash, () => '');
}

export function useRoute(): Route {
  const hash = useHash();
  return useMemo(() => parseHash(hash), [hash]);
}

/** Old Next.js links (`/?chatId=123`) → `#/c/123`. Returns true when it redirected. */
export function applyLegacyRedirect(): boolean {
  const params = new URLSearchParams(location.search);
  const chatId = params.get('chatId');
  if (chatId && INT.test(chatId) && (!location.hash || location.hash === '#/')) {
    const msg = params.get('messageId');
    history.replaceState(
      { idx: 0 },
      '',
      `${location.pathname}${chatHref(Number(chatId), null, msg && INT.test(msg) ? Number(msg) : null)}`,
    );
    return true;
  }
  return false;
}

export function routeKey(route: Route): string {
  return routeToHash(route);
}
