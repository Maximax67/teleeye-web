import { useEffect, useRef, type RefObject } from 'react';

interface Point {
  x: number;
  y: number;
}

/**
 * Long-press (touch) handler props. iOS does not fire `contextmenu` for a long press, Android does:
 * the timer covers both and a second call for the same press is harmless for idempotent handlers.
 * The click some browsers send when the finger is lifted afterwards is swallowed, so that a long
 * press on a link or button does not also activate it.
 */
export function useLongPress(onLongPress: (at: Point) => void, ms = 450) {
  const timer = useRef<number | null>(null);
  const start = useRef<Point | null>(null);
  const fired = useRef(false);
  const handler = useRef(onLongPress);
  useEffect(() => {
    handler.current = onLongPress;
  });
  const cancel = () => {
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  };
  useEffect(() => cancel, []);
  return {
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches[0];
      fired.current = false;
      if (!t || e.touches.length > 1) return cancel();
      start.current = { x: t.clientX, y: t.clientY };
      if (timer.current != null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        const at = start.current;
        cancel();
        if (at) {
          fired.current = true;
          navigator.vibrate?.(8);
          handler.current(at);
        }
      }, ms);
    },
    onTouchMove: (e: React.TouchEvent) => {
      const t = e.touches[0];
      const s = start.current;
      if (t && s && Math.hypot(t.clientX - s.x, t.clientY - s.y) > 10) cancel();
    },
    onTouchEnd: cancel,
    onTouchCancel: cancel,
    onPointerDown: (e: React.PointerEvent) => {
      // a mouse click after a touch long press is a real click
      if (e.pointerType === 'mouse') fired.current = false;
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (!fired.current) return;
      fired.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

/**
 * Swipe a bubble to the left to reply (Telegram style). Native listeners so the vertical scroll of the
 * list is never blocked: only a clearly horizontal drag moves the element.
 */
export function useSwipeToReply(
  ref: RefObject<HTMLElement | null>,
  onReply: () => void,
  enabled: boolean,
  threshold = 56,
) {
  const cb = useRef(onReply);
  useEffect(() => {
    cb.current = onReply;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let sx = 0;
    let sy = 0;
    let dx = 0;
    let mode: 'idle' | 'pending' | 'swipe' | 'scroll' = 'idle';
    const reset = () => {
      mode = 'idle';
      el.style.transition = 'transform 160ms ease-out';
      el.style.transform = '';
      el.removeAttribute('data-swiping');
    };
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || e.touches.length > 1) return;
      sx = t.clientX;
      sy = t.clientY;
      dx = 0;
      mode = 'pending';
      el.style.transition = '';
    };
    const onMove = (e: TouchEvent) => {
      if (mode === 'idle' || mode === 'scroll') return;
      const t = e.touches[0];
      if (!t) return;
      const mx = t.clientX - sx;
      const my = t.clientY - sy;
      if (mode === 'pending') {
        if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) {
          mode = 'scroll';
          return;
        }
        if (mx < -12 && Math.abs(mx) > Math.abs(my) * 1.6) {
          mode = 'swipe';
          el.setAttribute('data-swiping', '');
        } else return;
      }
      dx = Math.max(-84, Math.min(0, mx));
      const damped = dx > -threshold ? dx : -threshold + (dx + threshold) * 0.35;
      el.style.transform = `translateX(${damped}px)`;
      el.toggleAttribute('data-armed', dx <= -threshold);
    };
    const onEnd = () => {
      const fire = mode === 'swipe' && dx <= -threshold;
      el.removeAttribute('data-armed');
      reset();
      if (fire) {
        navigator.vibrate?.(8);
        cb.current();
      }
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      el.style.transform = '';
    };
  }, [ref, enabled, threshold]);
}
