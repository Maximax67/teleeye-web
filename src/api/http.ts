import { storage, STORAGE_KEYS } from '@/lib/storage';
import { ApiError, detailFromBody } from './errors';
import type { Tokens } from './types';

export type QueryValue =
  string | number | boolean | null | undefined | readonly (string | number)[];

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: Record<string, QueryValue>;
  body?: unknown;
  signal?: AbortSignal;
  /** Attach the access token (default). `false` for public endpoints. */
  auth?: boolean;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

/** Access/refresh tokens, persisted in localStorage and shared between tabs. */
export class TokenStore {
  private tokens: Tokens | null;

  constructor() {
    this.tokens = storage.getJSON<Tokens>(STORAGE_KEYS.tokens);
  }

  get(): Tokens | null {
    return this.tokens;
  }

  set(tokens: Tokens | null): void {
    this.tokens = tokens;
    if (tokens) storage.setJSON(STORAGE_KEYS.tokens, tokens);
    else storage.remove(STORAGE_KEYS.tokens);
  }

  /** Re-read from storage (another tab may have refreshed or logged out). */
  reload(): Tokens | null {
    this.tokens = storage.getJSON<Tokens>(STORAGE_KEYS.tokens);
    return this.tokens;
  }
}

export interface HttpDeps {
  getBaseUrl: () => string;
  tokens: TokenStore;
  onSessionExpired?: () => void;
  fetchImpl?: typeof fetch;
}

const DEFAULT_TIMEOUT = 30_000;

export function buildQuery(query: Record<string, QueryValue> | undefined): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value == null || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length) params.set(key, value.join(','));
    } else {
      params.set(key, String(value));
    }
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

function parseRetryAfter(res: Response): number | null {
  const raw = res.headers.get('retry-after');
  if (!raw) return null;
  const secs = Number(raw);
  if (Number.isFinite(secs)) return Math.max(0, secs);
  const at = Date.parse(raw);
  return Number.isNaN(at) ? null : Math.max(0, Math.ceil((at - Date.now()) / 1000));
}

export class HttpClient {
  private refreshing: Promise<Tokens> | null = null;

  constructor(private readonly deps: HttpDeps) {}

  get tokens(): TokenStore {
    return this.deps.tokens;
  }

  get baseUrl(): string {
    return this.deps.getBaseUrl().replace(/\/+$/, '');
  }

  /** URL of an API path (used for `<a href>` downloads only; requests go through `request`). */
  url(path: string, query?: Record<string, QueryValue>): string {
    return `${this.baseUrl}${path}${buildQuery(query)}`;
  }

  async json<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    const res = await this.request(path, opts);
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    if (!text) return undefined as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new ApiError(res.status, 'The server sent an unreadable response');
    }
  }

  async blob(
    path: string,
    opts: RequestOptions & { typeHint?: string } = {},
  ): Promise<{ blob: Blob; contentType: string }> {
    const res = await this.request(path, opts);
    let contentType = (res.headers.get('content-type') ?? '').split(';')[0]?.trim() ?? '';
    const bytes = await res.arrayBuffer();
    if ((!contentType || contentType === 'application/octet-stream') && opts.typeHint) {
      contentType = opts.typeHint;
    }
    return { blob: new Blob([bytes], { type: contentType }), contentType };
  }

  async none(path: string, opts: RequestOptions = {}): Promise<void> {
    await this.request(path, opts);
  }

  /** Performs the request (with one transparent token refresh) and returns an OK response. */
  async request(path: string, opts: RequestOptions = {}): Promise<Response> {
    const auth = opts.auth !== false;
    const usedToken = auth ? (this.deps.tokens.get()?.access_token ?? null) : null;
    let res = await this.send(path, opts, usedToken);

    if (res.status === 401 && auth) {
      const fresh = await this.recoverSession(usedToken);
      if (fresh) res = await this.send(path, opts, fresh.access_token);
    }
    if (!res.ok) throw await this.toError(res);
    return res;
  }

  /**
   * 401 handling: another tab may already have rotated the tokens → just retry with them; otherwise
   * refresh once (single flight). Only a rejected *refresh token* ends the session.
   */
  private async recoverSession(usedToken: string | null): Promise<Tokens | null> {
    const current = this.deps.tokens.reload();
    if (!current) {
      this.deps.onSessionExpired?.();
      return null;
    }
    if (usedToken && current.access_token !== usedToken) return current;
    return this.refresh();
  }

  refresh(): Promise<Tokens> {
    if (this.refreshing) return this.refreshing;
    const run = async (): Promise<Tokens> => {
      const refreshToken = this.deps.tokens.get()?.refresh_token;
      if (!refreshToken) {
        this.deps.tokens.set(null);
        this.deps.onSessionExpired?.();
        throw new ApiError(401, 'Your session has expired. Please sign in again.');
      }
      const res = await this.send('/auth/refresh', { method: 'POST', auth: false }, refreshToken);
      if (res.status === 401 || res.status === 403) {
        this.deps.tokens.set(null);
        this.deps.onSessionExpired?.();
        throw new ApiError(401, 'Your session has expired. Please sign in again.');
      }
      if (!res.ok) throw await this.toError(res);
      const tokens = (await res.json()) as Tokens;
      this.deps.tokens.set(tokens);
      return tokens;
    };
    this.refreshing = run().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async send(path: string, opts: RequestOptions, bearer: string | null): Promise<Response> {
    const headers: Record<string, string> = { Accept: 'application/json, */*', ...opts.headers };
    if (bearer) headers.Authorization = `Bearer ${bearer}`;
    let body: string | undefined;
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, opts.timeoutMs ?? DEFAULT_TIMEOUT);
    const onAbort = () => controller.abort();
    if (opts.signal) {
      if (opts.signal.aborted) controller.abort();
      else opts.signal.addEventListener('abort', onAbort, { once: true });
    }

    const doFetch = this.deps.fetchImpl ?? fetch;
    try {
      return await doFetch(`${this.baseUrl}${path}${buildQuery(opts.query)}`, {
        method: opts.method ?? 'GET',
        headers,
        body,
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-store',
      });
    } catch (e) {
      if (timedOut)
        throw new ApiError(0, 'The server took too long to respond', { kind: 'timeout' });
      if (controller.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) {
        throw new ApiError(0, 'Request cancelled', { kind: 'aborted' });
      }
      throw new ApiError(0, 'Cannot reach the server. Check your connection.', { kind: 'network' });
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onAbort);
    }
  }

  private async toError(res: Response): Promise<ApiError> {
    let detail: string | null = null;
    try {
      const text = await res.text();
      try {
        detail = detailFromBody(JSON.parse(text));
      } catch {
        detail = text && text.length < 300 ? text : null;
      }
    } catch {
      /* body unreadable */
    }
    return new ApiError(res.status, detail ?? defaultDetail(res.status), {
      retryAfter: parseRetryAfter(res),
    });
  }
}

function defaultDetail(status: number): string {
  if (status === 401) return 'You are not signed in';
  if (status === 403) return 'You do not have access to this';
  if (status === 404) return 'Not found';
  if (status === 429) return 'Too many requests, slow down for a moment';
  if (status >= 500) return `Server error (${status})`;
  return `Request failed (${status})`;
}
