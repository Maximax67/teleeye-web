import { ApiError } from '@/api/errors';
import type { BlobCache } from './idb';

export type MediaSource =
  | { kind: 'file'; uniqueId: string; botId?: number; typeHint?: string }
  | { kind: 'userAvatar'; userId: number }
  | { kind: 'chatAvatar'; chatId: number; botId?: number };

export interface MediaEntry {
  url: string;
  blob: Blob;
  type: string;
}

/** `missing`: the server said the file does not exist (cached briefly). `failed`: anything transient. */
export class MediaError extends Error {
  constructor(
    readonly reason: 'missing' | 'failed' | 'cancelled',
    message: string,
    readonly source?: unknown,
  ) {
    super(message);
    this.name = 'MediaError';
  }
}

export interface MediaLoaderDeps {
  fetch: (src: MediaSource, signal: AbortSignal) => Promise<{ blob: Blob; contentType: string }>;
  cache?: BlobCache | null;
  concurrency?: number;
  maxBytes?: number;
  maxEntries?: number;
  avatarTtlMs?: number;
  missingTtlMs?: number;
  now?: () => number;
  createUrl?: (blob: Blob) => string;
  revokeUrl?: (url: string) => void;
  sleep?: (ms: number) => Promise<void>;
}

interface Entry extends MediaEntry {
  key: string;
  bytes: number;
  refs: number;
  touched: number;
}

interface Waiter {
  released: boolean;
  held: Entry | null;
}

interface Job {
  key: string;
  src: MediaSource;
  waiters: Set<Waiter>;
  started: boolean;
  controller: AbortController;
  promise: Promise<Entry>;
  resolve: (e: Entry) => void;
  reject: (e: unknown) => void;
}

export function mediaKey(src: MediaSource): string {
  switch (src.kind) {
    case 'file':
      return `f:${src.uniqueId}`;
    case 'userAvatar':
      return `u:${src.userId}`;
    case 'chatAvatar':
      return `c:${src.chatId}`;
  }
}

export interface MediaLease {
  promise: Promise<MediaEntry>;
  release: () => void;
}

/**
 * Concurrency-limited, de-duplicating loader with reference-counted object URLs and an LRU.
 *
 *  - at most `concurrency` requests in flight (the API rate-limits and Telegram `getFile` is slow);
 *  - the most recently requested file goes first (it is the one the user is looking at);
 *  - a queued request nobody waits for any more (scrolled away) is dropped before it starts;
 *  - object URLs are revoked only when evicted AND not referenced by a mounted component;
 *  - immutable files persist in IndexedDB by `file_unique_id`; avatars expire after 24 h;
 *  - only a 404/403 is remembered as "missing" (1 h, memory only). A 429, 5xx or network error is
 *    never cached as a result.
 */
export class MediaLoader {
  private readonly entries = new Map<string, Entry>();
  private readonly jobs = new Map<string, Job>();
  private readonly queue: Job[] = [];
  private readonly missing = new Map<string, number>();
  private active = 0;
  private pausedUntil = 0;
  private bytes = 0;
  private wake: ReturnType<typeof setTimeout> | null = null;

  private readonly concurrency: number;
  private readonly maxBytes: number;
  private readonly maxEntries: number;
  private readonly avatarTtl: number;
  private readonly missingTtl: number;
  private readonly now: () => number;
  private readonly createUrl: (b: Blob) => string;
  private readonly revokeUrl: (u: string) => void;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly deps: MediaLoaderDeps) {
    this.concurrency = deps.concurrency ?? 4;
    this.maxBytes = deps.maxBytes ?? 160 * 1024 * 1024;
    this.maxEntries = deps.maxEntries ?? 400;
    this.avatarTtl = deps.avatarTtlMs ?? 24 * 3600_000;
    this.missingTtl = deps.missingTtlMs ?? 3600_000;
    this.now = deps.now ?? (() => Date.now());
    this.createUrl = deps.createUrl ?? ((b) => URL.createObjectURL(b));
    this.revokeUrl = deps.revokeUrl ?? ((u) => URL.revokeObjectURL(u));
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /** Already in memory? (no reference is taken, so do not keep the URL around) */
  peek(src: MediaSource): MediaEntry | null {
    const e = this.entries.get(mediaKey(src));
    if (!e) return null;
    e.touched = this.now();
    return e;
  }

  isMissing(src: MediaSource): boolean {
    const key = mediaKey(src);
    const until = this.missing.get(key);
    if (until === undefined) return false;
    if (until <= this.now()) {
      this.missing.delete(key);
      return false;
    }
    return true;
  }

  acquire(src: MediaSource): MediaLease {
    const key = mediaKey(src);
    const waiter: Waiter = { released: false, held: null };

    const entry = this.entries.get(key);
    if (entry) {
      entry.refs += 1;
      entry.touched = this.now();
      waiter.held = entry;
      return { promise: Promise.resolve(entry), release: () => this.release(waiter, null) };
    }

    if (this.isMissing(src)) {
      return {
        promise: Promise.reject(new MediaError('missing', 'File not found')),
        release: () => undefined,
      };
    }

    const job = this.jobs.get(key) ?? this.enqueue(key, src);
    job.waiters.add(waiter);
    return { promise: job.promise, release: () => this.release(waiter, job) };
  }

  private release(waiter: Waiter, job: Job | null): void {
    if (waiter.released) return;
    waiter.released = true;
    if (waiter.held) {
      this.unref(waiter.held.key);
      return;
    }
    if (job) {
      job.waiters.delete(waiter);
      if (job.waiters.size === 0 && !job.started) this.cancel(job);
    }
  }

  /** Forget everything (logout, bot filter change does not need this: files are user scoped). */
  clear(): void {
    for (const e of this.entries.values()) this.revokeUrl(e.url);
    this.entries.clear();
    this.missing.clear();
    this.bytes = 0;
    for (const job of [...this.queue]) this.cancel(job);
  }

  get stats() {
    return {
      entries: this.entries.size,
      bytes: this.bytes,
      active: this.active,
      queued: this.queue.length,
    };
  }

  // ---- internals -------------------------------------------------------------------------------
  private enqueue(key: string, src: MediaSource): Job {
    let resolve!: (e: Entry) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<Entry>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    promise.catch(() => undefined);
    const job: Job = {
      key,
      src,
      waiters: new Set<Waiter>(),
      started: false,
      controller: new AbortController(),
      promise,
      resolve,
      reject,
    };
    this.jobs.set(key, job);
    this.queue.push(job);
    queueMicrotask(() => this.pump());
    return job;
  }

  private cancel(job: Job): void {
    const i = this.queue.indexOf(job);
    if (i !== -1) this.queue.splice(i, 1);
    this.jobs.delete(job.key);
    job.reject(new MediaError('cancelled', 'Cancelled'));
  }

  private unref(key: string): void {
    const e = this.entries.get(key);
    if (!e) return;
    e.refs = Math.max(0, e.refs - 1);
    this.evict();
  }

  private pump(): void {
    const t = this.now();
    if (t < this.pausedUntil) {
      if (!this.wake) {
        this.wake = setTimeout(
          () => {
            this.wake = null;
            this.pump();
          },
          this.pausedUntil - t + 20,
        );
      }
      return;
    }
    while (this.active < this.concurrency && this.queue.length) {
      const job = this.queue.pop() as Job; // LIFO: what was asked last is on screen now
      if (job.waiters.size === 0) {
        this.cancel(job);
        continue;
      }
      job.started = true;
      this.active += 1;
      void this.run(job).finally(() => {
        this.active -= 1;
        this.pump();
      });
    }
  }

  private isAvatar(src: MediaSource): boolean {
    return src.kind !== 'file';
  }

  private async run(job: Job): Promise<void> {
    const { key, src } = job;
    try {
      const cache = this.deps.cache ?? null;
      let blob: Blob | null = null;
      if (cache) {
        const hit = await cache.get(key);
        if (hit && (!this.isAvatar(src) || this.now() - hit.storedAt < this.avatarTtl))
          blob = hit.blob;
      }
      let fromNetwork = false;
      if (!blob) {
        const res = await this.fetchWithRetry(job);
        blob = res.blob;
        fromNetwork = true;
      }
      const entry = this.store(key, blob, job);
      this.jobs.delete(key);
      job.resolve(entry);
      if (fromNetwork && cache) void cache.put(key, blob);
    } catch (e) {
      this.jobs.delete(key);
      if (e instanceof MediaError) {
        job.reject(e);
      } else if (e instanceof ApiError && (e.status === 404 || e.status === 403)) {
        this.missing.set(key, this.now() + this.missingTtl);
        job.reject(new MediaError('missing', e.detail, e));
      } else if (e instanceof ApiError && e.status === 502 && this.isAvatar(src)) {
        // Telegram could not give us an avatar right now: not a result, not cached.
        job.reject(new MediaError('failed', e.detail, e));
      } else {
        job.reject(new MediaError('failed', e instanceof Error ? e.message : 'Download failed', e));
      }
    }
  }

  private async fetchWithRetry(job: Job): Promise<{ blob: Blob; contentType: string }> {
    let attempt = 0;
    for (;;) {
      try {
        return await this.deps.fetch(job.src, job.controller.signal);
      } catch (e) {
        attempt += 1;
        const transient =
          e instanceof ApiError && (e.isRateLimited || e.status >= 500 || e.isNetwork);
        if (!transient || attempt >= 3) throw e;
        const wait =
          e instanceof ApiError && e.retryAfter != null
            ? Math.min(30_000, e.retryAfter * 1000)
            : 600 * 2 ** (attempt - 1);
        if (e instanceof ApiError && e.isRateLimited) this.pausedUntil = this.now() + wait;
        await this.sleep(wait);
      }
    }
  }

  /** Stores the entry and hands one reference to every lease still waiting for it. */
  private store(key: string, blob: Blob, job: Job): Entry {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = {
        key,
        url: this.createUrl(blob),
        blob,
        type: blob.type,
        bytes: blob.size,
        refs: 0,
        touched: this.now(),
      };
      this.entries.set(key, entry);
      this.bytes += entry.bytes;
    }
    for (const w of job.waiters) {
      w.held = entry;
      entry.refs += 1;
    }
    job.waiters.clear();
    entry.touched = this.now();
    this.evict();
    return entry;
  }

  private evict(): void {
    if (this.bytes <= this.maxBytes && this.entries.size <= this.maxEntries) return;
    const candidates = [...this.entries.values()]
      .filter((e) => e.refs === 0)
      .sort((a, b) => a.touched - b.touched);
    for (const e of candidates) {
      if (this.bytes <= this.maxBytes && this.entries.size <= this.maxEntries) break;
      this.revokeUrl(e.url);
      this.entries.delete(e.key);
      this.bytes -= e.bytes;
    }
  }
}
