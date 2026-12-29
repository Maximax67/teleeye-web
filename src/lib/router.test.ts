import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyLegacyRedirect,
  canGoBack,
  chatHref,
  navigate,
  parseHash,
  routeToHash,
  type Route,
} from './router';

describe('parseHash / routeToHash', () => {
  const cases: [string, Route][] = [
    ['#/', { name: 'home' }],
    ['', { name: 'home' }],
    ['#/c/123', { name: 'chat', chatId: 123, thread: null, focus: null }],
    ['#/c/-1001000000003', { name: 'chat', chatId: -1001000000003, thread: null, focus: null }],
    ['#/c/5/t/13', { name: 'chat', chatId: 5, thread: { kind: 'topic', id: 13 }, focus: null }],
    ['#/c/5/t/all', { name: 'chat', chatId: 5, thread: { kind: 'all' }, focus: null }],
    ['#/c/5/r/77?m=90', { name: 'chat', chatId: 5, thread: { kind: 'reply', id: 77 }, focus: 90 }],
    ['#/settings', { name: 'settings', tab: null }],
    ['#/settings/bots', { name: 'settings', tab: 'bots' }],
    ['#/settings/folders', { name: 'settings', tab: 'folders' }],
    ['#/archive', { name: 'archive' }],
    ['#/login', { name: 'login' }],
    ['#/signup', { name: 'signup' }],
    ['#/reset-password?email=a%40b.co', { name: 'reset', email: 'a@b.co' }],
  ];
  it.each(cases)('%s', (hash, route) => {
    expect(parseHash(hash)).toEqual(route);
    if (hash) expect(parseHash(routeToHash(route))).toEqual(route);
  });

  it('unknown routes are notfound', () => {
    expect(parseHash('#/nope')).toEqual({ name: 'notfound' });
    expect(parseHash('#/c/abc')).toEqual({ name: 'notfound' });
    expect(parseHash('#/c/1/x/2')).toEqual({ name: 'notfound' });
    expect(parseHash('#/settings/unknown')).toEqual({ name: 'settings', tab: null });
  });

  it('builds chat links', () => {
    expect(chatHref(7)).toBe('#/c/7');
    expect(chatHref(7, { kind: 'topic', id: 1 })).toBe('#/c/7/t/1');
    expect(chatHref(7, { kind: 'reply', id: 4 }, 9)).toBe('#/c/7/r/4?m=9');
  });
});

describe('navigation', () => {
  beforeEach(() => {
    history.replaceState({ idx: 0 }, '', '/#/');
  });

  it('push increments the in-app history index, replace does not', () => {
    expect(canGoBack()).toBe(false);
    navigate('#/c/1');
    expect(location.hash).toBe('#/c/1');
    expect(canGoBack()).toBe(true);
    navigate('#/c/1/t/2', { replace: true });
    expect(location.hash).toBe('#/c/1/t/2');
    expect((history.state as { idx: number }).idx).toBe(1);
  });

  it('ignores navigation to the current hash', () => {
    navigate('#/c/1');
    const idx = (history.state as { idx: number }).idx;
    navigate('#/c/1');
    expect((history.state as { idx: number }).idx).toBe(idx);
  });

  it('maps legacy ?chatId= links', () => {
    history.replaceState({ idx: 0 }, '', '/?chatId=-42&messageId=9');
    expect(applyLegacyRedirect()).toBe(true);
    expect(location.hash).toBe('#/c/-42?m=9');
  });
});
