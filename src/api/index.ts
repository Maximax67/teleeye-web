import { storage, STORAGE_KEYS } from '@/lib/storage';
import { createApi, type Api } from './endpoints';
import { HttpClient, TokenStore } from './http';

export * from './errors';
export * from './types';
export type { Api, ListChatsQuery } from './endpoints';
export { HttpClient, TokenStore, buildQuery } from './http';

/** API base URL: the user's override, else the build-time default (`/api` unless configured). */
export function getApiUrl(): string {
  const custom = storage.get(STORAGE_KEYS.apiUrl);
  const url = (custom && custom.trim()) || __DEFAULT_API_URL__;
  return url.replace(/\/+$/, '');
}

export function setApiUrl(url: string | null): void {
  const trimmed = url?.trim().replace(/\/+$/, '') ?? '';
  if (trimmed && trimmed !== __DEFAULT_API_URL__.replace(/\/+$/, '')) {
    storage.set(STORAGE_KEYS.apiUrl, trimmed);
  } else {
    storage.remove(STORAGE_KEYS.apiUrl);
  }
}

export const sessionHooks: { onExpired: (() => void) | null } = { onExpired: null };

export const tokenStore = new TokenStore();

export const http = new HttpClient({
  getBaseUrl: getApiUrl,
  tokens: tokenStore,
  onSessionExpired: () => sessionHooks.onExpired?.(),
});

let current: Api = createApi(http);

/** The API used by every store. Tests replace it with a fake. */
export function getApi(): Api {
  return current;
}

export function setApi(api: Api): void {
  current = api;
}

export { createApi };
