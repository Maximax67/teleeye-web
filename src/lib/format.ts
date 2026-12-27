/** Date, number and name formatting shared by the whole UI (all locale-aware through Intl). */

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const weekdayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long' });
const weekdayShortFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const monthDayFmt = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric' });
const monthDayShortFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const fullDateFmt = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});
const shortDateFmt = new Intl.DateTimeFormat(undefined, {
  year: '2-digit',
  month: '2-digit',
  day: '2-digit',
});
const fullDateTimeFmt = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** Unix seconds (as the API sends them, possibly fractional) → Date. */
export function toDate(unixSeconds: number): Date {
  return new Date(unixSeconds * 1000);
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Whole calendar days between `d` and `now` (0 = same day), DST safe. */
export function daysAgo(d: Date, now: Date = new Date()): number {
  return Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
}

export function dayKey(unixSeconds: number): string {
  const d = toDate(unixSeconds);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function formatTime(unixSeconds: number): string {
  return timeFmt.format(toDate(unixSeconds));
}

/** "Today", "Yesterday", "Monday", "March 5", "March 5, 2024" – day separators in the conversation. */
export function formatDayLabel(unixSeconds: number, now: Date = new Date()): string {
  const d = toDate(unixSeconds);
  const diff = daysAgo(d, now);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff > 1 && diff < 7) return weekdayFmt.format(d);
  return d.getFullYear() === now.getFullYear() ? monthDayFmt.format(d) : fullDateFmt.format(d);
}

/** Right-hand timestamp of a chat list row: time today, weekday this week, else a short date. */
export function formatListTime(unixSeconds: number, now: Date = new Date()): string {
  const d = toDate(unixSeconds);
  const diff = daysAgo(d, now);
  if (diff <= 0) return timeFmt.format(d);
  if (diff < 7) return weekdayShortFmt.format(d);
  return d.getFullYear() === now.getFullYear()
    ? monthDayShortFmt.format(d)
    : shortDateFmt.format(d);
}

export function formatFullDateTime(unixSeconds: number): string {
  return fullDateTimeFmt.format(toDate(unixSeconds));
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value >= 100 || Number.isInteger(value) ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
}

/** 75 → "1:15", 3725 → "1:02:05". */
export function formatDuration(totalSeconds: number | null | undefined): string {
  const s = Math.max(0, Math.round(totalSeconds ?? 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** Unread badge text; the API caps counts at 1000. */
export function formatBadge(count: number): string {
  return count >= 1000 ? '999+' : String(count);
}

export function formatCount(n: number): string {
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(
    n,
  );
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Two-letter avatar fallback: "Ada Lovelace" → "AL", "ops" → "O". */
export function initials(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const first = [...(words[0] ?? '')][0] ?? '';
  const second = words.length > 1 ? ([...(words[words.length - 1] ?? '')][0] ?? '') : '';
  return (first + second).toUpperCase() || '?';
}

/** Stable colour slot (0–7) for a user / chat id, see `--sender-N` in the stylesheet. */
export function colorSlot(id: number | string): number {
  if (typeof id === 'number') return Math.abs(Math.trunc(id)) % 8;
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h) % 8;
}

/** Telegram topic icon colours (the 6 values the Bot API allows) as CSS colours. */
export function topicColor(iconColor: number | null | undefined): string | null {
  if (iconColor == null) return null;
  return `#${(iconColor & 0xffffff).toString(16).padStart(6, '0')}`;
}

/** Amount in the smallest currency unit (Bot API payments) → "12.50 USD" formatted for the locale. */
export function formatMoney(minorUnits: number, currency: string): string {
  if (currency === 'XTR') return `${minorUnits} ★`;
  if (currency === 'TON') return `${minorUnits / 1e9} TON`;
  try {
    const fmt = new Intl.NumberFormat(undefined, { style: 'currency', currency });
    const digits = fmt.resolvedOptions().maximumFractionDigits ?? 2;
    return fmt.format(minorUnits / 10 ** digits);
  } catch {
    return `${minorUnits / 100} ${currency}`;
  }
}

/** Nano-units as a decimal string ("1500000000") to whole units ("1.5"), without float rounding. */
export function fromNano(amount: string | null | undefined): string | null {
  const m = /^(-?)(\d+)$/.exec(amount ?? '');
  if (!m) return null;
  const digits = (m[2] as string).padStart(10, '0');
  const whole = digits.slice(0, -9).replace(/^0+(?=\d)/, '');
  const fraction = digits.slice(-9).replace(/0+$/, '');
  return `${m[1]}${whole}${fraction ? `.${fraction}` : ''}`;
}

/** "1 day", "1 week", "30 seconds" for the auto-delete timer. */
export function formatTimerSeconds(seconds: number): string {
  const units: [number, string][] = [
    [31_536_000, 'year'],
    [2_592_000, 'month'],
    [604_800, 'week'],
    [86_400, 'day'],
    [3_600, 'hour'],
    [60, 'minute'],
  ];
  for (const [size, name] of units) {
    if (seconds >= size && seconds % size === 0) return plural(seconds / size, name);
  }
  return plural(seconds, 'second');
}

/** Telegram `date_time` entity format: r relative · w weekday · d/D short/long date · t/T short/long time. */
export function formatEntityDate(unix: number, format: string | null | undefined): string {
  const date = new Date(unix * 1000);
  const f = format ?? '';
  if (f.includes('r')) {
    const diff = (unix * 1000 - Date.now()) / 1000;
    const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
    const abs = Math.abs(diff);
    if (abs < 60) return rtf.format(Math.round(diff), 'second');
    if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
    if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
    return rtf.format(Math.round(diff / 86400), 'day');
  }
  const opts: Intl.DateTimeFormatOptions = {};
  if (f.includes('w')) opts.weekday = 'long';
  if (f.includes('D')) Object.assign(opts, { day: 'numeric', month: 'long', year: 'numeric' });
  else if (f.includes('d'))
    Object.assign(opts, { day: 'numeric', month: 'short', year: 'numeric' });
  if (f.includes('T'))
    Object.assign(opts, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  else if (f.includes('t')) Object.assign(opts, { hour: '2-digit', minute: '2-digit' });
  if (!Object.keys(opts).length) {
    Object.assign(opts, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return new Intl.DateTimeFormat(undefined, opts).format(date);
}
