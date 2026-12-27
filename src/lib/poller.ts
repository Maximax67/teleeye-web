import { ApiError } from '@/api/errors';

export interface PollerOptions {
  name: string;
  /** One poll. Throw to signal failure (the poller backs off); abort `signal` is honoured on stop. */
  run: (signal: AbortSignal) => Promise<void>;
  intervalMs: number;
  /** Called after every attempt: `ok=false` only when the server could not be reached / is failing. */
  onOutcome?: (ok: boolean, error?: unknown) => void;
  /** Skip polls while the tab is hidden or the browser is offline (default true). */
  pauseWhenIdle?: boolean;
  /** Poll once as soon as started (default true). */
  runImmediately?: boolean;
  random?: () => number;
}

export interface Poller {
  start(): void;
  stop(): void;
  /** Poll now (or right after the in-flight poll) and restart the interval. */
  kick(): void;
  readonly running: boolean;
}

/** 2 s, 4 s, 8 s … capped at 60 s, ±25 % jitter. */
export function backoffDelay(failures: number, random: () => number = Math.random): number {
  const base = Math.min(60_000, 2_000 * 2 ** Math.max(0, failures - 1));
  return Math.round(base * (0.75 + random() * 0.5));
}

export function isIdle(): boolean {
  return (
    (typeof document !== 'undefined' && document.hidden) ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  );
}

const active = new Set<{ resume: () => void }>();
let listening = false;

function ensureListeners(): void {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  const resume = () => {
    if (isIdle()) return;
    for (const p of active) p.resume();
  };
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  window.addEventListener('focus', resume);
}

export function createPoller(opts: PollerOptions): Poller {
  const random = opts.random ?? Math.random;
  const pauseWhenIdle = opts.pauseWhenIdle !== false;
  let started = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let controller: AbortController | null = null;
  let running = false;
  let waiting = false;
  let failures = 0;
  let kickRequested = false;

  const handle = {
    // back online or back to the tab: poll now, also when we were only sitting out a failure backoff
    resume: () => {
      if (started && !running && (waiting || failures > 0)) {
        waiting = false;
        if (timer) clearTimeout(timer);
        void tick();
      }
    },
  };

  function schedule(ms: number): void {
    if (timer) clearTimeout(timer);
    timer = started ? setTimeout(() => void tick(), ms) : null;
  }

  async function tick(): Promise<void> {
    timer = null;
    if (!started || running) return;
    if (pauseWhenIdle && isIdle()) {
      waiting = true; // resumed by visibility / online events
      return;
    }
    waiting = false;
    running = true;
    controller = new AbortController();
    const mine = controller;
    let delay = opts.intervalMs;
    try {
      await opts.run(mine.signal);
      failures = 0;
      opts.onOutcome?.(true);
    } catch (e) {
      if (mine.signal.aborted || (e instanceof ApiError && e.isAborted)) {
        running = false;
        if (kickRequested && started) {
          kickRequested = false;
          void tick();
        }
        return;
      }
      failures += 1;
      const serverDown = !(e instanceof ApiError) || e.isTransient;
      opts.onOutcome?.(!serverDown, e);
      delay = backoffDelay(failures, random);
      if (e instanceof ApiError && e.retryAfter != null) {
        delay = Math.max(delay, e.retryAfter * 1000);
      }
    } finally {
      running = false;
    }
    if (!started) return;
    if (kickRequested) {
      kickRequested = false;
      void tick();
      return;
    }
    schedule(delay);
  }

  return {
    start() {
      if (started) return;
      started = true;
      failures = 0;
      ensureListeners();
      active.add(handle);
      if (opts.runImmediately === false) schedule(opts.intervalMs);
      else void tick();
    },
    stop() {
      started = false;
      active.delete(handle);
      if (timer) clearTimeout(timer);
      timer = null;
      controller?.abort();
    },
    kick() {
      if (!started) return;
      if (running) {
        kickRequested = true;
        return;
      }
      if (timer) clearTimeout(timer);
      void tick();
    },
    get running() {
      return running;
    },
  };
}
