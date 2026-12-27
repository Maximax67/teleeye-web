import { useRef } from 'react';
import { cn } from '@/lib/cn';
import { SIDEBAR_MAX, SIDEBAR_MIN } from '@/stores/settings';

/** Draggable (and keyboard operable) divider between the sidebar and the rest. */
export function Resizer({ width, onChange }: { width: number; onChange: (w: number) => void }) {
  const drag = useRef<{ startX: number; startW: number } | null>(null);
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize chat list"
      aria-valuemin={SIDEBAR_MIN}
      aria-valuemax={SIDEBAR_MAX}
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { startX: e.clientX, startW: width };
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d) onChange(d.startW + (e.clientX - d.startX));
      }}
      onPointerUp={(e) => {
        drag.current = null;
        e.currentTarget.releasePointerCapture(e.pointerId);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') onChange(width - 16);
        else if (e.key === 'ArrowRight') onChange(width + 16);
        else return;
        e.preventDefault();
      }}
      className={cn('group relative z-10 -mx-1 w-2 shrink-0 cursor-col-resize outline-none')}
    >
      <span className="group-hover:bg-accent/40 group-focus-visible:bg-accent/60 group-active:bg-accent/60 absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 transition-colors" />
    </div>
  );
}
