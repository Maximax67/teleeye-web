export interface ScrollState {
  /** within a few pixels of the live end of the content */
  atBottom: boolean;
  nearTop: boolean;
  nearBottom: boolean;
  /** px between the viewport bottom and the end of the content */
  distance: number;
}

export interface ScrollEngineOptions {
  onState: (s: ScrollState) => void;
  /** px from an edge at which more messages are requested */
  edge?: number;
}

type Align = 'start' | 'center';

/**
 * Manual scroll management for a chat list (normal flow, oldest message first).
 *
 *  - keeps the first visible row where it is when rows appear above it or change height
 *    (older pages, edits, images) – native `overflow-anchor` is off because Safari has none;
 *  - follows the live end while the reader is at the bottom (new messages, mobile keyboard);
 *  - positions the list for a "view plan": bottom, unread bar, or a message.
 *
 * Rows are the direct children of `content` carrying `data-row` and `data-key`; `content` is
 * `position: relative` so `offsetTop` is measured from the start of the content.
 */
export class ScrollEngine {
  /** the reader is at the live end and wants to stay there */
  stick = true;
  /** false while the window does not reach the newest message (see `setLive`) */
  private live = true;

  private scroller: HTMLElement | null = null;
  private content: HTMLElement | null = null;
  private rows: HTMLElement[] = [];
  private byKey = new Map<string, HTMLElement>();
  private anchor: { key: string; offset: number } | null = null;
  private ro: ResizeObserver | null = null;
  private raf = 0;
  private lastState: ScrollState | null = null;
  private readonly edge: number;

  constructor(private readonly opts: ScrollEngineOptions) {
    this.edge = opts.edge ?? 900;
  }

  setLive(live: boolean): void {
    this.live = live;
    if (!live) this.stick = false;
  }

  attach(scroller: HTMLElement, content: HTMLElement): () => void {
    this.scroller = scroller;
    this.content = content;
    const onScroll = () => {
      if (this.raf) return;
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        this.handleScroll();
      });
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    this.ro = new ResizeObserver(() => this.handleResize());
    this.ro.observe(content);
    this.ro.observe(scroller);
    this.refresh();
    this.handleScroll();
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.ro?.disconnect();
      this.ro = null;
      this.scroller = null;
      this.content = null;
      this.rows = [];
      this.byKey.clear();
    };
  }

  /** Re-reads the row elements. Call from a layout effect after every render that changed rows. */
  refresh(): void {
    const content = this.content;
    if (!content) return;
    const rows: HTMLElement[] = [];
    this.byKey.clear();
    for (const el of Array.from(content.children)) {
      if (el instanceof HTMLElement && el.dataset.row !== undefined) {
        rows.push(el);
        const key = el.dataset.key;
        if (key) this.byKey.set(key, el);
      }
    }
    this.rows = rows;
  }

  /** Applies the anchor / stick rules after the rows changed (layout effect, before paint). */
  afterRender(): void {
    this.refresh();
    this.fix();
    this.emit();
  }

  elementFor(key: string): HTMLElement | null {
    return this.byKey.get(key) ?? null;
  }

  scrollToBottom(): void {
    const s = this.scroller;
    if (!s) return;
    this.stick = true;
    s.scrollTop = s.scrollHeight;
    this.captureAnchor();
  }

  /** Brings a row into view: `start` puts it near the top, `center` in the middle. Returns false when unknown. */
  scrollToKey(key: string, align: Align, smooth = false): boolean {
    const s = this.scroller;
    const el = this.byKey.get(key);
    if (!s || !el) return false;
    this.stick = false;
    const room = s.clientHeight - el.offsetHeight;
    const target =
      align === 'center'
        ? el.offsetTop - Math.max(0, room) / 2
        : el.offsetTop - Math.min(s.clientHeight * 0.22, 160);
    const top = Math.max(0, Math.min(target, s.scrollHeight - s.clientHeight));
    const far = Math.abs(top - s.scrollTop) > s.clientHeight * 2.5;
    if (smooth && !far && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      s.scrollTo({ top, behavior: 'smooth' });
    else s.scrollTop = top;
    this.captureAnchor();
    return true;
  }

  /** Tints the row for a moment ("you jumped here"). Imperative on purpose: no render needed. */
  flash(key: string): void {
    const el = this.byKey.get(key);
    if (!el) return;
    el.classList.remove('flash-target');
    void el.offsetWidth; // restart the animation when the same row is flashed twice
    el.classList.add('flash-target');
    el.addEventListener('animationend', () => el.classList.remove('flash-target'), { once: true });
  }

  isVisible(key: string): boolean {
    const s = this.scroller;
    const el = this.byKey.get(key);
    if (!s || !el) return false;
    const top = el.offsetTop - s.scrollTop;
    return top >= 0 && top + el.offsetHeight <= s.clientHeight;
  }

  state(): ScrollState | null {
    const s = this.scroller;
    if (!s) return null;
    const distance = Math.max(0, s.scrollHeight - s.scrollTop - s.clientHeight);
    return {
      atBottom: distance <= 32,
      nearTop: s.scrollTop <= this.edge,
      nearBottom: distance <= this.edge,
      distance,
    };
  }

  /** Re-evaluates the edges (also after content changed without a scroll). */
  emit(): void {
    const st = this.state();
    if (!st) return;
    const last = this.lastState;
    this.lastState = st;
    // nearTop / nearBottom are re-reported every time: a freshly loaded page may still be inside the edge
    if (
      !last ||
      st.nearTop ||
      st.nearBottom ||
      last.atBottom !== st.atBottom ||
      Math.abs(last.distance - st.distance) > 1
    )
      this.opts.onState(st);
  }

  private handleScroll(): void {
    const st = this.state();
    if (!st) return;
    this.stick = st.atBottom && this.live;
    this.captureAnchor();
    this.emit();
  }

  private handleResize(): void {
    this.refresh();
    this.fix();
    this.emit();
  }

  private fix(): void {
    const s = this.scroller;
    if (!s) return;
    if (this.stick && this.live) {
      const max = s.scrollHeight - s.clientHeight;
      if (Math.abs(s.scrollTop - max) > 0.5) s.scrollTop = max;
      return;
    }
    const a = this.anchor;
    if (!a) return;
    const el = this.byKey.get(a.key);
    if (!el) return;
    const delta = el.offsetTop - s.scrollTop - a.offset;
    if (Math.abs(delta) >= 1) s.scrollTop += delta;
  }

  /** Remembers which row is first in the viewport and how far from the top edge it sits. */
  captureAnchor(): void {
    const s = this.scroller;
    const rows = this.rows;
    if (!s || !rows.length) {
      this.anchor = null;
      return;
    }
    const top = s.scrollTop;
    let lo = 0;
    let hi = rows.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const r = rows[mid] as HTMLElement;
      if (r.offsetTop + r.offsetHeight > top) hi = mid;
      else lo = mid + 1;
    }
    const el = rows[lo] as HTMLElement;
    const key = el.dataset.key;
    this.anchor = key ? { key, offset: el.offsetTop - top } : null;
  }
}
