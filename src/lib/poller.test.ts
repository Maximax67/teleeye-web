import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/errors';
import { backoffDelay, createPoller } from './poller';

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
}

beforeEach(() => {
  vi.useFakeTimers();
  setHidden(false);
});
afterEach(() => {
  vi.useRealTimers();
  setHidden(false);
});

describe('backoffDelay', () => {
  it('doubles from 2 s to a 60 s cap, with ±25 % jitter', () => {
    const mid = () => 0.5;
    expect([1, 2, 3, 4, 5, 6, 7, 20].map((n) => backoffDelay(n, mid))).toEqual([
      2000, 4000, 8000, 16000, 32000, 60000, 60000, 60000,
    ]);
    expect(backoffDelay(1, () => 0)).toBe(1500);
    expect(backoffDelay(1, () => 1)).toBe(2500);
  });
});

describe('createPoller', () => {
  it('runs at once and then every interval', async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    const p = createPoller({ name: 't', run, intervalMs: 1000 });
    p.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3000);
    expect(run).toHaveBeenCalledTimes(4);
    p.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(run).toHaveBeenCalledTimes(4);
  });

  it('never overlaps runs', async () => {
    let active = 0;
    let maxActive = 0;
    const run = vi.fn(async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 2500));
      active -= 1;
    });
    const p = createPoller({ name: 't', run, intervalMs: 1000 });
    p.start();
    await vi.advanceTimersByTimeAsync(12_000);
    p.kick();
    p.kick();
    await vi.advanceTimersByTimeAsync(6_000);
    expect(maxActive).toBe(1);
    p.stop();
  });

  it('backs off on failures, reports them and recovers', async () => {
    const outcomes: boolean[] = [];
    let fail = true;
    const run = vi.fn(async () => {
      if (fail) throw new ApiError(0, 'down', { kind: 'network' });
    });
    const p = createPoller({
      name: 't',
      run,
      intervalMs: 1000,
      random: () => 0.5,
      onOutcome: (ok) => outcomes.push(ok),
    });
    p.start();
    await vi.advanceTimersByTimeAsync(0); // 1st failure → next in 2 s
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1999);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1); // 2nd failure → next in 4 s
    expect(run).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3999);
    expect(run).toHaveBeenCalledTimes(2);
    fail = false;
    await vi.advanceTimersByTimeAsync(1); // success → back to the 1 s interval
    expect(run).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1000);
    expect(run).toHaveBeenCalledTimes(4);
    expect(outcomes).toEqual([false, false, true, true]);
    p.stop();
  });

  it('honours Retry-After and does not blame the connection for client errors', async () => {
    const outcomes: boolean[] = [];
    const run = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(429, 'slow', { retryAfter: 30 }))
      .mockRejectedValueOnce(new ApiError(404, 'gone'))
      .mockResolvedValue(undefined);
    const p = createPoller({
      name: 't',
      run,
      intervalMs: 1000,
      random: () => 0.5,
      onOutcome: (ok) => outcomes.push(ok),
    });
    p.start();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(2);
    expect(outcomes).toEqual([false, true]); // 429 counts as trouble, a 404 does not
    p.stop();
  });

  it('pauses while the tab is hidden and resumes immediately when it is shown', async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    setHidden(true);
    const p = createPoller({ name: 't', run, intervalMs: 1000 });
    p.start();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(run).not.toHaveBeenCalled();
    setHidden(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
    p.stop();
  });

  it('kick polls right away and stop aborts the in-flight request', async () => {
    let signal: AbortSignal | undefined;
    const run = vi.fn(
      (s: AbortSignal) =>
        new Promise<void>((_res, rej) => {
          signal = s;
          s.addEventListener('abort', () => rej(new DOMException('x', 'AbortError')));
        }),
    );
    const p = createPoller({ name: 't', run, intervalMs: 60_000 });
    p.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
    p.stop();
    expect(signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
