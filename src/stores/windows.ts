/**
 * Message windows: the pure data structure behind every conversation.
 *
 * A window is the set of message ids the client currently holds for one scope, sorted ascending and
 * *contiguous in the server's ordering*: it contains every visible message of the scope between its
 * first and last id. The two flags come from the server verbatim (`has_more_older/newer`).
 * Ids are never contiguous numbers, so gaps are never inferred from arithmetic.
 */
export const WINDOW_MAX = 600;

export interface IdWindow {
  ids: number[];
  hasOlder: boolean;
  hasNewer: boolean;
}

export function sortedUnique(ids: readonly number[]): number[] {
  const out = [...new Set(ids)];
  out.sort((a, b) => a - b);
  return out;
}

/** Union of two ascending id lists, ascending. */
export function mergeIds(a: readonly number[], b: readonly number[]): number[] {
  if (!b.length) return a as number[];
  if (!a.length) return sortedUnique(b);
  const out: number[] = [];
  const bs = sortedUnique(b);
  let i = 0;
  let j = 0;
  while (i < a.length || j < bs.length) {
    const x = i < a.length ? (a[i] as number) : Infinity;
    const y = j < bs.length ? (bs[j] as number) : Infinity;
    if (x === y) {
      out.push(x);
      i += 1;
      j += 1;
    } else if (x < y) {
      out.push(x);
      i += 1;
    } else {
      out.push(y);
      j += 1;
    }
  }
  return out;
}

export function windowFromPage(
  ids: readonly number[],
  hasOlder: boolean,
  hasNewer: boolean,
): IdWindow {
  return { ids: sortedUnique(ids), hasOlder, hasNewer };
}

/** Drops the end farthest from the viewport. `keep` says which end to keep. */
export function trimWindow(w: IdWindow, keep: 'newest' | 'oldest', max = WINDOW_MAX): IdWindow {
  if (w.ids.length <= max) return w;
  if (keep === 'newest')
    return { ids: w.ids.slice(w.ids.length - max), hasOlder: true, hasNewer: w.hasNewer };
  return { ids: w.ids.slice(0, max), hasOlder: w.hasOlder, hasNewer: true };
}

/** `before_id` page: older messages join the front. */
export function prependOlder(
  w: IdWindow,
  page: readonly number[],
  hasMoreOlder: boolean,
): IdWindow {
  const merged = mergeIds(w.ids, page);
  return trimWindow({ ids: merged, hasOlder: hasMoreOlder, hasNewer: w.hasNewer }, 'oldest');
}

/** `after_id` page: newer messages join the end. */
export function appendNewer(w: IdWindow, page: readonly number[], hasMoreNewer: boolean): IdWindow {
  const merged = mergeIds(w.ids, page);
  return { ids: merged, hasOlder: w.hasOlder, hasNewer: hasMoreNewer };
}

/**
 * Merge of "the newest page of the scope" (refresh loop). It may only extend a window that is at the
 * live edge, and only when the page overlaps or touches the window — otherwise there is an unseen gap
 * between them and the tail poll (`after_id`) has to walk it. Returns null when it must not be merged.
 */
export function mergeNewest(
  w: IdWindow,
  page: readonly number[],
  pageHasOlder: boolean,
): IdWindow | null {
  if (w.hasNewer) return null;
  if (!page.length) return w;
  if (!w.ids.length) return { ids: sortedUnique(page), hasOlder: pageHasOlder, hasNewer: false };
  const pageMin = Math.min(...page);
  const winMax = w.ids[w.ids.length - 1] as number;
  if (pageMin > winMax) return null; // everything in the page is newer than the window: gap
  const merged = mergeIds(w.ids, page);
  // the page reaches back to its own start, so it might also reveal that older history ends here
  const hasOlder = pageMin <= (w.ids[0] as number) ? pageHasOlder : w.hasOlder;
  return { ids: merged, hasOlder, hasNewer: false };
}

export function containsId(w: IdWindow, id: number): boolean {
  const ids = w.ids;
  let lo = 0;
  let hi = ids.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const v = ids[mid] as number;
    if (v === id) return true;
    if (v < id) lo = mid + 1;
    else hi = mid - 1;
  }
  return false;
}

/** Insert one id (a sent message) into a live-edge window; a window with a newer part ignores it. */
export function insertAtLiveEdge(w: IdWindow, id: number): IdWindow {
  if (w.hasNewer || containsId(w, id)) return w;
  return { ...w, ids: mergeIds(w.ids, [id]) };
}
