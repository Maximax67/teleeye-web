import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/errors';
import type { BlobCache } from './idb';
import { MediaError, MediaLoader, type MediaSource } from './media';

const file = (id: string): MediaSource => ({ kind: 'file', uniqueId: id });
const tick = () => new Promise((r) => setTimeout(r, 0));

interface Deferred {
  src: MediaSource;
  resolve: (bytes?: number) => void;
  reject: (e: unknown) => void;
}

function harness(opts: Partial<ConstructorParameters<typeof MediaLoader>[0]> = {}) {
  const pending: Deferred[] = [];
  const revoked: string[] = [];
  let urls = 0;
  const fetch = vi.fn(
    (src: MediaSource) =>
      new Promise<{ blob: Blob; contentType: string }>((resolve, reject) => {
        pending.push({
          src,
          resolve: (bytes = 10) =>
            resolve({
              blob: new Blob([new Uint8Array(bytes)], { type: 'image/png' }),
              contentType: 'image/png',
            }),
          reject,
        });
      }),
  );
  const loader = new MediaLoader({
    fetch,
    createUrl: () => `blob:${++urls}`,
    revokeUrl: (u) => revoked.push(u),
    sleep: async () => undefined,
    ...opts,
  });
  return { loader, fetch, pending, revoked };
}

describe('MediaLoader', () => {
  it('limits concurrency and starts the newest request first', async () => {
    const { loader, fetch, pending } = harness({ concurrency: 2 });
    const leases = ['a', 'b', 'c', 'd'].map((id) => loader.acquire(file(id)));
    await tick();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(pending.map((p) => (p.src as { uniqueId: string }).uniqueId)).toEqual(['d', 'c']);
    pending[0]?.resolve();
    await tick();
    expect(fetch).toHaveBeenCalledTimes(3);
    leases.forEach((l) => l.release());
  });

  it('de-duplicates identical requests', async () => {
    const { loader, fetch, pending } = harness();
    const a = loader.acquire(file('x'));
    const b = loader.acquire(file('x'));
    await tick();
    expect(fetch).toHaveBeenCalledTimes(1);
    pending[0]?.resolve();
    const [ea, eb] = await Promise.all([a.promise, b.promise]);
    expect(ea).toBe(eb);
    // after loading, further acquires are served from memory
    const c = loader.acquire(file('x'));
    expect((await c.promise).url).toBe(ea.url);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('drops queued requests nobody waits for any more (scrolled away)', async () => {
    const { loader, fetch, pending } = harness({ concurrency: 1 });
    const first = loader.acquire(file('a'));
    const second = loader.acquire(file('b'));
    const third = loader.acquire(file('c'));
    await tick();
    expect(pending.map((p) => (p.src as { uniqueId: string }).uniqueId)).toEqual(['c']);
    second.release();
    await expect(second.promise).rejects.toBeInstanceOf(MediaError);
    pending[0]?.resolve();
    await tick();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect((pending[1]?.src as { uniqueId: string }).uniqueId).toBe('a');
    first.release();
    third.release();
  });

  it('revokes object URLs only for evicted entries that nobody is using', async () => {
    const { loader, pending, revoked } = harness({ maxEntries: 2, concurrency: 8 });
    const held = loader.acquire(file('held'));
    const l1 = loader.acquire(file('one'));
    const l2 = loader.acquire(file('two'));
    await tick();
    pending.forEach((p) => p.resolve());
    const [eHeld, e1] = await Promise.all([held.promise, l1.promise, l2.promise]);
    l1.release();
    l2.release();
    // 3 entries > 2: the least recently used unreferenced one goes, the held one stays
    expect(revoked).toEqual([e1.url]);
    expect(loader.peek(file('held'))?.url).toBe(eHeld.url);
    expect(loader.peek(file('one'))).toBeNull();
    held.release();
  });

  it('remembers 404 as missing (once) but never caches 429 / 5xx / network errors', async () => {
    const { loader, fetch, pending } = harness();
    const a = loader.acquire(file('gone'));
    await tick();
    pending[0]?.reject(new ApiError(404, 'File not found'));
    await expect(a.promise).rejects.toMatchObject({ reason: 'missing' });
    await expect(loader.acquire(file('gone')).promise).rejects.toMatchObject({ reason: 'missing' });
    expect(fetch).toHaveBeenCalledTimes(1);

    const b = loader.acquire(file('flaky'));
    await tick();
    for (let i = 0; i < 3; i += 1) {
      pending[pending.length - 1]?.reject(new ApiError(503, 'unavailable'));
      await tick();
    }
    await expect(b.promise).rejects.toMatchObject({ reason: 'failed' });
    expect(loader.isMissing(file('flaky'))).toBe(false);
    const callsAfterFailure = fetch.mock.calls.length;
    const again = loader.acquire(file('flaky'));
    await tick();
    expect(fetch.mock.calls.length).toBe(callsAfterFailure + 1); // retried, nothing was cached
    pending[pending.length - 1]?.resolve();
    await expect(again.promise).resolves.toBeTruthy();
  });

  it('retries a rate-limited download after Retry-After', async () => {
    const { loader, fetch, pending } = harness();
    const a = loader.acquire(file('busy'));
    await tick();
    pending[0]?.reject(new ApiError(429, 'slow down', { retryAfter: 1 }));
    await tick();
    await tick();
    expect(fetch).toHaveBeenCalledTimes(2);
    pending[1]?.resolve();
    await expect(a.promise).resolves.toBeTruthy();
  });

  it('serves persisted files from the IndexedDB cache and expires stale avatars', async () => {
    const stored = new Map<string, { blob: Blob; storedAt: number }>();
    const cache: BlobCache = {
      get: async (k) => stored.get(k) ?? null,
      put: async (k, blob) => void stored.set(k, { blob, storedAt: Date.now() }),
      delete: async (k) => void stored.delete(k),
      clear: async () => stored.clear(),
    };
    const day = 24 * 3600_000;
    stored.set('f:cached', {
      blob: new Blob(['x'], { type: 'image/png' }),
      storedAt: Date.now() - 400 * day,
    });
    stored.set('u:7', {
      blob: new Blob(['x'], { type: 'image/png' }),
      storedAt: Date.now() - 2 * day,
    });
    const { loader, fetch, pending } = harness({ cache });

    // immutable files never expire
    await loader.acquire(file('cached')).promise;
    expect(fetch).not.toHaveBeenCalled();

    // avatars do (24 h TTL)
    const avatar = loader.acquire({ kind: 'userAvatar', userId: 7 });
    await tick();
    expect(fetch).toHaveBeenCalledTimes(1);
    pending[0]?.resolve();
    await avatar.promise;
    await tick();
    expect(stored.get('u:7')?.storedAt).toBeGreaterThan(Date.now() - day);
  });
});
