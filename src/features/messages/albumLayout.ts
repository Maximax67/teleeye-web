/** Row sizes (items per row) for 1–10 items; a balanced mosaic that does not need aspect ratios. */
const LAYOUTS: Record<number, number[]> = {
  1: [1],
  2: [2],
  3: [1, 2],
  4: [2, 2],
  5: [2, 3],
  6: [3, 3],
  7: [1, 3, 3],
  8: [2, 3, 3],
  9: [3, 3, 3],
  10: [2, 2, 3, 3],
};

export const ROW_ASPECT: Record<number, string> = { 1: '3 / 2', 2: '2 / 1', 3: '3 / 1' };

export function layoutRows(count: number): number[] {
  if (count <= 0) return [];
  const known = LAYOUTS[count];
  if (known) return known;
  // more than 10 items (Telegram does not send such albums): rows of three
  const rows = Array<number>(Math.floor(count / 3)).fill(3);
  if (count % 3) rows.push(count % 3);
  return rows;
}

/** `[{start, count}]` for each row. */
export function albumRows(count: number): { start: number; count: number }[] {
  const out: { start: number; count: number }[] = [];
  let start = 0;
  for (const n of layoutRows(count)) {
    out.push({ start, count: n });
    start += n;
  }
  return out;
}
