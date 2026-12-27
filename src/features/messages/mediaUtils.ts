import type { PhotoSize } from '@/botapi';
import type { MediaSource } from '@/lib/media';

/** Telegram's `getFile` refuses files above this size, so the API cannot serve them either. */
export const BOT_API_FILE_LIMIT = 20 * 1024 * 1024;

export const tooLarge = (bytes: number | null | undefined): boolean =>
  bytes != null && bytes > BOT_API_FILE_LIMIT;

export function fileSource(uniqueId: string, typeHint?: string | null): MediaSource {
  return { kind: 'file', uniqueId, typeHint: typeHint ?? undefined };
}

/** Largest first is not guaranteed by the API, so sort by pixel count. */
export function sortSizes(sizes: readonly PhotoSize[]): PhotoSize[] {
  return [...sizes].sort((a, b) => a.width * a.height - b.width * b.height);
}

/** Smallest size that is at least `minWidth` wide (sharp on 2× screens), else the largest. */
export function pickSize(sizes: readonly PhotoSize[], minWidth: number): PhotoSize | null {
  const sorted = sortSizes(sizes);
  return sorted.find((s) => s.width >= minWidth) ?? sorted[sorted.length - 1] ?? null;
}

/** Box (CSS width + aspect-ratio) that reserves the space before the media loads. */
export function frameFor(
  width: number,
  height: number,
  maxW: number,
  maxH: number,
): { width: number; aspectRatio: string } {
  const w = width > 0 ? width : 4;
  const h = height > 0 ? height : 3;
  const ratio = w / h;
  let outW = Math.min(maxW, w < 200 ? 200 : w);
  if (outW / ratio > maxH) outW = maxH * ratio;
  return { width: Math.round(outW), aspectRatio: `${w} / ${h}` };
}

export interface ViewerItem {
  kind: 'photo' | 'video' | 'animation';
  uniqueId: string;
  /** sharper variant for the full-screen viewer */
  fullId?: string;
  width: number;
  height: number;
  mime?: string | null;
  size?: number | null;
  caption?: string | null;
}
