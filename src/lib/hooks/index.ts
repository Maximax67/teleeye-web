import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefCallback,
} from 'react';

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (cb: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', cb);
      return () => mql.removeEventListener('change', cb);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export type LayoutMode = 'phone' | 'tablet' | 'desktop';

/** <768 phone · 768–1099 tablet · ≥1100 desktop (docs/ARCHITECTURE.md §7). */
export function useLayoutMode(): LayoutMode {
  const tablet = useMediaQuery('(min-width: 768px)');
  const desktop = useMediaQuery('(min-width: 1100px)');
  return desktop ? 'desktop' : tablet ? 'tablet' : 'phone';
}

export function useIsTouch(): boolean {
  return useMediaQuery('(pointer: coarse)');
}

export function useDocumentVisible(): boolean {
  return useSyncExternalStore(
    (cb) => {
      document.addEventListener('visibilitychange', cb);
      return () => document.removeEventListener('visibilitychange', cb);
    },
    () => !document.hidden,
    () => true,
  );
}

/** A stable function that always calls the latest closure (no stale callbacks in effects). */
export function useEvent<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  useLayoutEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: A) => ref.current(...args), []);
}

export function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/** Tracks whether an element is within `rootMargin` of the viewport (or of `root`). */
export function useInView<T extends Element>(
  opts: { rootMargin?: string; once?: boolean; root?: Element | null } = {},
): [RefCallback<T>, boolean] {
  const [node, setNode] = useState<T | null>(null);
  const [seen, setSeen] = useState(false);
  const { rootMargin = '300px', once = true, root = null } = opts;
  useEffect(() => {
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      const t = setTimeout(() => setSeen(true), 0);
      return () => clearTimeout(t);
    }
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.some((e) => e.isIntersecting);
        if (hit) {
          setSeen(true);
          if (once) io.disconnect();
        } else if (!once) setSeen(false);
      },
      { rootMargin, root },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [node, rootMargin, once, root]);
  return [setNode, seen];
}

/**
 * `--vvh`: the visual viewport height. iOS Safari does not shrink the layout viewport when the
 * keyboard opens (Chrome does, via `interactive-widget=resizes-content`), so the app root follows it.
 */
export function useViewportVars(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let raf = 0;
    const apply = () => {
      raf = 0;
      root.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
      // iOS scrolls the page to reveal the focused input; the app has its own scrollers.
      if (vv.offsetTop > 0) window.scrollTo(0, 0);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    apply();
    vv.addEventListener('resize', schedule);
    vv.addEventListener('scroll', schedule);
    return () => {
      vv.removeEventListener('resize', schedule);
      vv.removeEventListener('scroll', schedule);
      if (raf) cancelAnimationFrame(raf);
      root.style.removeProperty('--vvh');
    };
  }, []);
}

export function useKey(
  key: string,
  handler: (e: KeyboardEvent) => void,
  opts: { enabled?: boolean; mod?: boolean; alt?: boolean } = {},
): void {
  const { enabled = true, mod = false, alt = false } = opts;
  const run = useEvent(handler);
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== key) return;
      if (mod !== (e.ctrlKey || e.metaKey)) return;
      if (alt !== e.altKey) return;
      run(e);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [key, enabled, mod, alt, run]);
}

/** Calls `onOutside` for pointer presses outside every element returned by `getNodes`. */
export function useOutsidePress(
  getNodes: () => (Element | null)[],
  onOutside: () => void,
  enabled: boolean,
): void {
  const nodes = useEvent(getNodes);
  const run = useEvent(onOutside);
  useEffect(() => {
    if (!enabled) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (nodes().some((n) => n?.contains(target))) return;
      run();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [enabled, nodes, run]);
}

/** Re-renders every `ms` (relative timestamps, countdowns). */
export function useTick(ms: number, enabled = true): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => setN((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms, enabled]);
  return n;
}
