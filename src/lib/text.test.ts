import { describe, expect, it } from 'vitest';
import type { MessageEntity } from '@/botapi';
import { bigEmojiCount, buildTextTree, type TextNode } from './text';

const ent = (
  type: string,
  offset: number,
  length: number,
  extra: Partial<MessageEntity> = {},
): MessageEntity => ({
  type,
  offset,
  length,
  ...extra,
});

/** Compact notation for assertions: text, or `type[children…]`. */
function show(nodes: TextNode[]): string {
  return nodes
    .map((n) =>
      n.kind === 'text' ? JSON.stringify(n.text) : `${n.entity.type}[${show(n.children)}]`,
    )
    .join(' ');
}

describe('buildTextTree', () => {
  it('returns one text node without entities', () => {
    expect(show(buildTextTree('hello', null))).toBe('"hello"');
    expect(show(buildTextTree('hello', []))).toBe('"hello"');
    expect(buildTextTree('', [ent('bold', 0, 3)])).toEqual([]);
  });

  it('splits text around a single entity', () => {
    expect(show(buildTextTree('say hello now', [ent('bold', 4, 5)]))).toBe(
      '"say " bold["hello"] " now"',
    );
  });

  it('nests properly nested entities, outer first regardless of input order', () => {
    const text = 'hello world';
    const entities = [ent('bold', 0, 5), ent('italic', 0, 11)];
    expect(show(buildTextTree(text, entities))).toBe('italic[bold["hello"] " world"]');
    expect(show(buildTextTree(text, [...entities].reverse()))).toBe(
      'italic[bold["hello"] " world"]',
    );
  });

  it('keeps adjacent entities separate', () => {
    expect(show(buildTextTree('abcd', [ent('bold', 0, 2), ent('italic', 2, 2)]))).toBe(
      'bold["ab"] italic["cd"]',
    );
  });

  it('handles partially overlapping entities by splitting the later one', () => {
    // A covers [0,5), B covers [3,8)
    const tree = buildTextTree('0123456789', [ent('bold', 0, 5), ent('italic', 3, 5)]);
    expect(show(tree)).toBe('bold["012" italic["34"]] italic["567"] "89"');
  });

  it('keeps one link wrapper across bold and plain parts', () => {
    const tree = buildTextTree('see this page', [
      ent('text_link', 4, 9, { url: 'https://example.com' }),
      ent('bold', 4, 4),
    ]);
    expect(show(tree)).toBe('"see " text_link[bold["this"] " page"]');
  });

  it('uses UTF-16 offsets (emoji are two code units)', () => {
    const text = '😀 hi';
    expect(text.length).toBe(5);
    expect(show(buildTextTree(text, [ent('bold', 3, 2)]))).toBe('"😀 " bold["hi"]');
    expect(show(buildTextTree(text, [ent('custom_emoji', 0, 2, { custom_emoji_id: '1' })]))).toBe(
      'custom_emoji["😀"] " hi"',
    );
  });

  it('clamps out of range entities and drops empty ones', () => {
    expect(show(buildTextTree('abc', [ent('bold', 1, 50)]))).toBe('"a" bold["bc"]');
    expect(
      show(buildTextTree('abc', [ent('bold', 5, 2), ent('italic', 1, 0), ent('code', -1, 3)])),
    ).toBe('code["ab"] "c"');
  });

  it('concatenates every character exactly once', () => {
    const text = 'a😀b\ncode\nquote c';
    const entities = [
      ent('pre', 5, 4),
      ent('blockquote', 10, 7),
      ent('bold', 0, 3),
      ent('spoiler', 1, 8),
    ];
    const flat = (nodes: TextNode[]): string =>
      nodes.map((n) => (n.kind === 'text' ? n.text : flat(n.children))).join('');
    // overlapping entities may duplicate text in different wrappers only if they split; the
    // concatenation in document order of leaf text must still equal the input
    expect(flat(buildTextTree(text, entities))).toBe(text);
  });
});

describe('bigEmojiCount', () => {
  it('counts 1–3 emoji only', () => {
    expect(bigEmojiCount('😀')).toBe(1);
    expect(bigEmojiCount('😀 😀')).toBe(2);
    expect(bigEmojiCount('😀😀😀')).toBe(3);
    expect(bigEmojiCount('😀😀😀😀')).toBe(0);
    expect(bigEmojiCount('hi 😀')).toBe(0);
    expect(bigEmojiCount('')).toBe(0);
    expect(bigEmojiCount(null)).toBe(0);
  });

  it('treats skin tones, ZWJ sequences and flags as one emoji', () => {
    expect(bigEmojiCount('👍🏽')).toBe(1);
    expect(bigEmojiCount('👨‍👩‍👧')).toBe(1);
    expect(bigEmojiCount('🇺🇦')).toBe(1);
    expect(bigEmojiCount('❤️')).toBe(1);
  });

  it('is disabled by formatting entities', () => {
    expect(bigEmojiCount('😀', [ent('bold', 0, 2)])).toBe(0);
    expect(bigEmojiCount('😀', [ent('custom_emoji', 0, 2)])).toBe(1);
  });
});
