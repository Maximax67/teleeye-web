import type { MessageEntity } from '@/botapi';

/**
 * Message entities → a render tree.
 *
 * Telegram entity offsets/lengths are in UTF-16 code units, which are exactly JavaScript string
 * indices. The algorithm is boundary based, so it is correct for nested, adjacent, overlapping and
 * out-of-range entities (no recursive slicing, no assumption of proper nesting):
 *
 *   1. every entity start/end (clamped to the string) is a boundary;
 *   2. the text between two boundaries is a segment that knows which entities cover it;
 *   3. consecutive segments covered by the same outermost entity are grouped under one node.
 */
export type TextNode =
  { kind: 'text'; text: string } | { kind: 'entity'; entity: MessageEntity; children: TextNode[] };

interface Segment {
  text: string;
  /** Indices into the sorted entity list, outermost first. */
  covers: number[];
}

export function buildTextTree(
  text: string,
  entities: readonly MessageEntity[] | null | undefined,
): TextNode[] {
  if (!text) return [];
  const len = text.length;
  const valid = (entities ?? [])
    .map((e) => ({
      e,
      start: Math.max(0, Math.min(len, e.offset)),
      end: Math.max(0, Math.min(len, e.offset + e.length)),
    }))
    .filter((x) => x.end > x.start);
  if (!valid.length) return [{ kind: 'text', text }];

  // Outer entities first: earlier start, then longer, then original order (stable sort).
  valid.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));

  const bounds = new Set<number>([0, len]);
  for (const v of valid) {
    bounds.add(v.start);
    bounds.add(v.end);
  }
  const points = [...bounds].sort((a, b) => a - b);

  const segments: Segment[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const from = points[i] as number;
    const to = points[i + 1] as number;
    const covers: number[] = [];
    valid.forEach((v, idx) => {
      if (v.start <= from && v.end >= to) covers.push(idx);
    });
    segments.push({ text: text.slice(from, to), covers });
  }

  const group = (segs: Segment[], depth: number): TextNode[] => {
    const nodes: TextNode[] = [];
    let i = 0;
    while (i < segs.length) {
      const seg = segs[i] as Segment;
      const owner = seg.covers[depth];
      if (owner === undefined) {
        const last = nodes[nodes.length - 1];
        if (last && last.kind === 'text') last.text += seg.text;
        else nodes.push({ kind: 'text', text: seg.text });
        i += 1;
        continue;
      }
      let j = i;
      while (j < segs.length && (segs[j] as Segment).covers[depth] === owner) j += 1;
      const entity = (valid[owner] as { e: MessageEntity }).e;
      nodes.push({ kind: 'entity', entity, children: group(segs.slice(i, j), depth + 1) });
      i = j;
    }
    return nodes;
  };

  return group(segments, 0);
}

/** The text an entity covers. */
export function entityText(text: string, entity: MessageEntity): string {
  return text.slice(Math.max(0, entity.offset), Math.max(0, entity.offset + entity.length));
}

const EMOJI_RE =
  /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u{1F3FB}-\u{1F3FF}]|[#*0-9]\uFE0F?\u20E3)/u;

let segmenter: { segment(input: string): Iterable<{ segment: string }> } | null | undefined;

function graphemes(text: string): string[] {
  if (segmenter === undefined) {
    const Seg = (
      Intl as unknown as { Segmenter?: new (l?: string, o?: object) => typeof segmenter }
    ).Segmenter;
    segmenter = Seg ? (new Seg(undefined, { granularity: 'grapheme' }) as typeof segmenter) : null;
  }
  if (segmenter) return [...segmenter.segment(text)].map((s) => s.segment);
  return [...text];
}

/** 1–3 emoji and nothing else (whitespace aside): such messages are rendered large. */
export function bigEmojiCount(
  text: string | null | undefined,
  entities?: readonly MessageEntity[] | null,
  max = 3,
): number {
  const value = (text ?? '').trim();
  if (!value || value.length > 64) return 0;
  // custom emoji entities that cover the whole text count as emoji, other entities disqualify it
  if (entities?.some((e) => e.type !== 'custom_emoji')) return 0;
  const parts = graphemes(value).filter((g) => g.trim() !== '');
  if (!parts.length || parts.length > max) return 0;
  return parts.every((g) => EMOJI_RE.test(g)) ? parts.length : 0;
}

/** First line, collapsed whitespace, trimmed to `max` characters (previews, titles). */
export function oneLine(text: string | null | undefined, max = 140): string {
  const s = (text ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}
