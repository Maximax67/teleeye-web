export type ApiErrorKind = 'http' | 'network' | 'timeout' | 'aborted';

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;
  readonly kind: ApiErrorKind;
  /** Seconds, from the `Retry-After` header (429 / 503). */
  readonly retryAfter: number | null;

  constructor(
    status: number,
    detail: string,
    opts: { kind?: ApiErrorKind; retryAfter?: number | null } = {},
  ) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.kind = opts.kind ?? 'http';
    this.retryAfter = opts.retryAfter ?? null;
  }

  /** The server could not be reached (offline, DNS, CORS, timeout). */
  get isNetwork(): boolean {
    return this.kind === 'network' || this.kind === 'timeout';
  }
  get isAborted(): boolean {
    return this.kind === 'aborted';
  }
  get isRateLimited(): boolean {
    return this.status === 429;
  }
  get isNotFound(): boolean {
    return this.status === 404;
  }
  /** Worth retrying later: a failure of the transport or of the server, not of the request. */
  get isTransient(): boolean {
    return this.isNetwork || this.status === 408 || this.status === 429 || this.status >= 500;
  }
}

export function isAbortError(e: unknown): boolean {
  return (
    (e instanceof ApiError && e.isAborted) ||
    (typeof DOMException !== 'undefined' && e instanceof DOMException && e.name === 'AbortError')
  );
}

/** FastAPI sends `detail` as a string or as a list of validation errors. */
export function detailFromBody(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const detail = (body as { detail?: unknown }).detail;
  if (typeof detail === 'string') return detail || null;
  if (Array.isArray(detail)) {
    const parts = detail
      .map((d: unknown) => {
        if (typeof d === 'string') return d;
        if (d && typeof d === 'object') {
          const { msg, loc } = d as { msg?: unknown; loc?: unknown };
          const where = Array.isArray(loc)
            ? loc.filter((p) => p !== 'body' && p !== 'query').join('.')
            : '';
          if (typeof msg === 'string') return where ? `${where}: ${msg}` : msg;
        }
        return null;
      })
      .filter((s): s is string => !!s);
    return parts.length ? parts.join('; ') : null;
  }
  return null;
}

export function errorMessage(e: unknown, fallback = 'Something went wrong'): string {
  if (e instanceof ApiError) return e.detail || fallback;
  if (e instanceof Error && e.message) return e.message;
  return fallback;
}
