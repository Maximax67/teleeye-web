import { describe, expect, it } from 'vitest';
import { hostOf, isActiveContentType, mentionHref, safeHref } from './url';

describe('safeHref', () => {
  it('allows http(s), tg, mailto and tel', () => {
    expect(safeHref('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(safeHref('http://example.com')).toBe('http://example.com/');
    expect(safeHref('tg://resolve?domain=durov')).toBe('tg://resolve?domain=durov');
    expect(safeHref('mailto:a@b.co')).toBe('mailto:a@b.co');
    expect(safeHref('tel:+380991234567')).toBe('tel:+380991234567');
  });

  it('adds https to scheme-less hosts', () => {
    expect(safeHref('example.com')).toBe('https://example.com/');
    expect(safeHref('www.example.co.uk/path?x=1')).toBe('https://www.example.co.uk/path?x=1');
    expect(safeHref('example.com:8080/x')).toBe('https://example.com:8080/x');
  });

  it('rejects every other scheme, including obfuscated ones', () => {
    for (const bad of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'java\tscript:alert(1)',
      'java\nscript:alert(1)',
      ' javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      'ftp://example.com',
      'blob:https://example.com/x',
    ]) {
      expect(safeHref(bad), bad).toBeNull();
    }
  });

  it('rejects junk', () => {
    expect(safeHref('')).toBeNull();
    expect(safeHref(null)).toBeNull();
    expect(safeHref('just some words')).toBeNull();
    expect(safeHref('x'.repeat(5000))).toBeNull();
  });
});

describe('helpers', () => {
  it('host and mention links', () => {
    expect(hostOf('https://www.example.com/x')).toBe('example.com');
    expect(hostOf('javascript:1')).toBeNull();
    expect(mentionHref('@durov')).toBe('https://t.me/durov');
    expect(mentionHref('@a')).toBeNull();
  });

  it('flags active content types', () => {
    for (const t of ['text/html', 'image/svg+xml', 'application/xml', 'text/javascript'])
      expect(isActiveContentType(t)).toBe(true);
    for (const t of ['image/png', 'video/mp4', 'application/pdf', '', null])
      expect(isActiveContentType(t)).toBe(false);
  });
});
