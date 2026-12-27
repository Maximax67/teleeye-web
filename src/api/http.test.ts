import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '@/lib/storage';
import { ApiError } from './errors';
import { HttpClient, TokenStore, buildQuery } from './http';
import type { Tokens } from './types';

const tokens = (n: number): Tokens => ({
  access_token: `access-${n}`,
  refresh_token: `refresh-${n}`,
  expires_in: 3600,
  refresh_expires_in: 86400,
});

const json = (status: number, body?: unknown, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

function setup(fetchImpl: typeof fetch, initial: Tokens | null = tokens(1)) {
  storage.remove(STORAGE_KEYS.tokens);
  const store = new TokenStore();
  store.set(initial);
  const onSessionExpired = vi.fn();
  const http = new HttpClient({
    getBaseUrl: () => 'https://api.test/',
    tokens: store,
    onSessionExpired,
    fetchImpl,
  });
  return { http, store, onSessionExpired };
}

const authOf = (call: unknown[]) =>
  ((call[1] as RequestInit).headers as Record<string, string>).Authorization;

describe('buildQuery', () => {
  it('joins arrays, skips empty values, keeps booleans and zero', () => {
    expect(
      buildQuery({ a: 1, b: undefined, c: null, d: '', e: [1, 2, 3], f: [], g: true, h: 0 }),
    ).toBe('?a=1&e=1%2C2%2C3&g=true&h=0');
    expect(buildQuery(undefined)).toBe('');
  });
});

describe('HttpClient', () => {
  beforeEach(() => localStorage.clear());

  it('sends the bearer token, builds the URL and parses JSON', async () => {
    const f = vi.fn().mockResolvedValue(json(200, { ok: 1 }));
    const { http } = setup(f);
    await expect(http.json('/x', { query: { bots: [1, 2] } })).resolves.toEqual({ ok: 1 });
    expect(f.mock.calls[0]?.[0]).toBe('https://api.test/x?bots=1%2C2');
    expect(authOf(f.mock.calls[0] as unknown[])).toBe('Bearer access-1');
  });

  it('refreshes once for many parallel 401s, then retries each with the new token', async () => {
    let refreshes = 0;
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string>).Authorization;
      if (url.endsWith('/auth/refresh')) {
        refreshes += 1;
        expect(auth).toBe('Bearer refresh-1');
        await new Promise((r) => setTimeout(r, 5));
        return json(200, tokens(2));
      }
      return auth === 'Bearer access-2' ? json(200, { id: url }) : json(401, { detail: 'expired' });
    });
    const { http, store } = setup(f as unknown as typeof fetch);
    const results = await Promise.all([http.json('/a'), http.json('/b'), http.json('/c')]);
    expect(results.map((r) => (r as { id: string }).id)).toEqual([
      'https://api.test/a',
      'https://api.test/b',
      'https://api.test/c',
    ]);
    expect(refreshes).toBe(1);
    expect(store.get()?.access_token).toBe('access-2');
    expect(storage.getJSON<Tokens>(STORAGE_KEYS.tokens)?.refresh_token).toBe('refresh-2');
  });

  it('signs out only when the refresh token itself is rejected', async () => {
    const f = vi.fn(async (url: string) =>
      url.endsWith('/auth/refresh')
        ? json(401, { detail: 'bad refresh' })
        : json(401, { detail: 'expired' }),
    );
    const { http, store, onSessionExpired } = setup(f as unknown as typeof fetch);
    await expect(http.json('/a')).rejects.toMatchObject({ status: 401 });
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(store.get()).toBeNull();
  });

  it('keeps the session when the refresh endpoint fails for other reasons', async () => {
    for (const refreshResponse of [
      () => json(500, { detail: 'boom' }),
      () => json(429, {}, { 'retry-after': '3' }),
    ]) {
      const f = vi.fn(async (url: string) =>
        url.endsWith('/auth/refresh') ? refreshResponse() : json(401, { detail: 'expired' }),
      );
      const { http, store, onSessionExpired } = setup(f as unknown as typeof fetch);
      await expect(http.json('/a')).rejects.toBeInstanceOf(ApiError);
      expect(onSessionExpired).not.toHaveBeenCalled();
      expect(store.get()?.refresh_token).toBe('refresh-1');
    }
  });

  it('keeps the session when the refresh request cannot reach the server', async () => {
    const f = vi.fn(async (url: string) => {
      if (url.endsWith('/auth/refresh')) throw new TypeError('Failed to fetch');
      return json(401, { detail: 'expired' });
    });
    const { http, store, onSessionExpired } = setup(f as unknown as typeof fetch);
    await expect(http.json('/a')).rejects.toMatchObject({ kind: 'network' });
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(store.get()).not.toBeNull();
  });

  it('adopts tokens rotated by another tab instead of refreshing again', async () => {
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string>).Authorization;
      if (url.endsWith('/auth/refresh')) throw new Error('must not refresh');
      if (auth === 'Bearer access-1') {
        // another tab refreshed while this request was in flight
        storage.setJSON(STORAGE_KEYS.tokens, tokens(2));
        return json(401, { detail: 'expired' });
      }
      return json(200, { ok: auth });
    });
    const { http } = setup(f as unknown as typeof fetch);
    await expect(http.json('/a')).resolves.toEqual({ ok: 'Bearer access-2' });
  });

  it('exposes Retry-After and readable details', async () => {
    const f = vi.fn().mockResolvedValue(json(429, { detail: 'slow down' }, { 'retry-after': '7' }));
    const { http } = setup(f);
    const err = (await http.json('/x').catch((e: unknown) => e)) as ApiError;
    expect(err.status).toBe(429);
    expect(err.retryAfter).toBe(7);
    expect(err.detail).toBe('slow down');
    expect(err.isTransient).toBe(true);

    const f2 = vi.fn().mockResolvedValue(
      json(422, {
        detail: [{ loc: ['body', 'text'], msg: 'String should have at least 1 character' }],
      }),
    );
    const err2 = (await setup(f2)
      .http.json('/x')
      .catch((e: unknown) => e)) as ApiError;
    expect(err2.detail).toBe('text: String should have at least 1 character');
    expect(err2.isTransient).toBe(false);
  });

  it('maps transport failures, cancellation and timeouts', async () => {
    const net = (await setup(vi.fn().mockRejectedValue(new TypeError('x')))
      .http.json('/x')
      .catch((e: unknown) => e)) as ApiError;
    expect(net.kind).toBe('network');
    expect(net.isNetwork).toBe(true);

    const hangs = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_res, rej) => {
          init?.signal?.addEventListener('abort', () =>
            rej(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    const slow = (await setup(hangs as unknown as typeof fetch)
      .http.json('/x', { timeoutMs: 10 })
      .catch((e: unknown) => e)) as ApiError;
    expect(slow.kind).toBe('timeout');

    const ctrl = new AbortController();
    const p = setup(hangs as unknown as typeof fetch)
      .http.json('/x', { signal: ctrl.signal })
      .catch((e: unknown) => e);
    ctrl.abort();
    expect(((await p) as ApiError).kind).toBe('aborted');
  });

  it('types blobs from the hint when the server sends octet-stream', async () => {
    const f = vi.fn().mockResolvedValue(
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'content-type': 'application/octet-stream' },
      }),
    );
    const { blob, contentType } = await setup(f).http.blob('/files/x', { typeHint: 'image/jpeg' });
    expect(contentType).toBe('image/jpeg');
    expect(blob.type).toBe('image/jpeg');
    expect(blob.size).toBe(3);
  });
});
