import { ApiError, errorMessage } from '@/api';

/** A sentence a person can act on. `byStatus` overrides the server's wording for known cases. */
export function settingsError(
  e: unknown,
  fallback: string,
  byStatus: Partial<Record<number, string>> = {},
): string {
  if (e instanceof ApiError) {
    const known = byStatus[e.status];
    if (known) return known;
    if (e.status === 429)
      return `Too many requests. Try again in ${e.retryAfter ? `${Math.ceil(e.retryAfter)} seconds` : 'a minute'}.`;
    if (e.isNetwork) return 'Cannot reach the server. Check your connection.';
  }
  return errorMessage(e, fallback);
}
