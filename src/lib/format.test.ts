import { describe, expect, it } from 'vitest';
import { fromNano } from './format';

describe('fromNano', () => {
  it('shifts nine places without float rounding', () => {
    expect(fromNano('1500000000')).toBe('1.5');
    expect(fromNano('1')).toBe('0.000000001');
    expect(fromNano('-2000000000')).toBe('-2');
    expect(fromNano('9007199254740993000000001')).toBe('9007199254740993.000000001');
  });

  it('returns null for anything that is not a whole number', () => {
    for (const bad of ['', 'abc', '1.5', null, undefined]) expect(fromNano(bad)).toBeNull();
  });
});
