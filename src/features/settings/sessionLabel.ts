import type { Session } from '@/api';
import { formatFullDateTime } from '@/lib/format';

/** The API names a session after its user agent ("PC, Windows 10, Chrome 120"). */
export function sessionLabel(s: Session): string {
  return s.name?.trim() || `Session #${s.id}`;
}

/** Server timestamps come without a zone and mean UTC. */
export function sessionTime(value: string): string {
  const zoned = /(?:z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}Z`;
  const ms = Date.parse(zoned);
  return Number.isNaN(ms) ? 'recently' : formatFullDateTime(Math.floor(ms / 1000));
}
