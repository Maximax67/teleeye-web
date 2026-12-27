import { describe, expect, it } from 'vitest';
import {
  appendNewer,
  containsId,
  insertAtLiveEdge,
  mergeIds,
  mergeNewest,
  prependOlder,
  trimWindow,
  windowFromPage,
  type IdWindow,
} from './windows';

const win = (ids: number[], hasOlder = false, hasNewer = false): IdWindow => ({
  ids,
  hasOlder,
  hasNewer,
});

describe('mergeIds', () => {
  it('is a sorted union', () => {
    expect(mergeIds([1, 3, 5], [2, 3, 6])).toEqual([1, 2, 3, 5, 6]);
    expect(mergeIds([], [3, 1, 2, 2])).toEqual([1, 2, 3]);
    expect(mergeIds([4], [])).toEqual([4]);
  });
});

describe('windowFromPage', () => {
  it('sorts whatever order the server used and keeps the exact flags', () => {
    expect(windowFromPage([9, 7, 8], true, false)).toEqual(win([7, 8, 9], true, false));
  });
});

describe('prependOlder / appendNewer', () => {
  it('extends the correct end and takes the flag from the server', () => {
    const w = win([10, 11, 12], true, false);
    expect(prependOlder(w, [7, 8, 9], false)).toEqual(win([7, 8, 9, 10, 11, 12], false, false));
    const w2 = win([10, 11, 12], false, true);
    expect(appendNewer(w2, [13, 14], true)).toEqual(win([10, 11, 12, 13, 14], false, true));
    expect(appendNewer(w2, [13, 14], false).hasNewer).toBe(false);
  });

  it('ids are not contiguous numbers, a gap in numbering is not a gap in the window', () => {
    const w = win([100, 205, 9000], false, false);
    expect(appendNewer(w, [9001, 9500], false).ids).toEqual([100, 205, 9000, 9001, 9500]);
  });

  it('trims the end farthest from the viewport and flags it', () => {
    const ids = Array.from({ length: 700 }, (_, i) => i + 1);
    const older = prependOlder(win(ids.slice(200)), ids.slice(0, 200), true);
    expect(older.ids.length).toBe(600);
    expect(older.ids[0]).toBe(1);
    expect(older.hasNewer).toBe(true); // newest end was dropped
    const newer = trimWindow(win(ids, false, false), 'newest');
    expect(newer.ids[0]).toBe(101);
    expect(newer.hasOlder).toBe(true);
  });
});

describe('mergeNewest', () => {
  it('replaces nothing but extends a live window when the page overlaps it', () => {
    const w = win([5, 6, 7, 8], true, false);
    const merged = mergeNewest(w, [7, 8, 9], true);
    expect(merged?.ids).toEqual([5, 6, 7, 8, 9]);
    expect(merged?.hasNewer).toBe(false);
  });

  it('adds late-linked messages that fall inside the window range', () => {
    const w = win([5, 7, 9], false, false);
    expect(mergeNewest(w, [6, 7, 9], false)?.ids).toEqual([5, 6, 7, 9]);
  });

  it('refuses to bridge a gap (page entirely newer than the window)', () => {
    expect(mergeNewest(win([1, 2, 3]), [50, 51], true)).toBeNull();
  });

  it('never touches a window that has a newer part', () => {
    expect(mergeNewest(win([1, 2, 3], false, true), [3, 4], true)).toBeNull();
  });

  it('an empty window takes the page and its flags', () => {
    expect(mergeNewest(win([]), [4, 5], true)).toEqual(win([4, 5], true, false));
    expect(mergeNewest(win([]), [], false)).toEqual(win([]));
  });

  it('reaching back past the window start refreshes hasOlder', () => {
    const w = win([10, 11], true, false);
    expect(mergeNewest(w, [8, 9, 10, 11, 12], false)?.hasOlder).toBe(false);
    expect(mergeNewest(w, [11, 12], true)?.hasOlder).toBe(true);
  });
});

describe('helpers', () => {
  it('containsId uses binary search on sorted ids', () => {
    const w = win([2, 4, 6, 8]);
    expect(containsId(w, 6)).toBe(true);
    expect(containsId(w, 5)).toBe(false);
    expect(containsId(win([]), 1)).toBe(false);
  });

  it('insertAtLiveEdge only touches live-edge windows and is idempotent', () => {
    expect(insertAtLiveEdge(win([1, 2]), 3).ids).toEqual([1, 2, 3]);
    const w = win([1, 2, 3]);
    expect(insertAtLiveEdge(w, 3)).toBe(w);
    const old = win([1, 2], false, true);
    expect(insertAtLiveEdge(old, 9)).toBe(old);
  });
});
