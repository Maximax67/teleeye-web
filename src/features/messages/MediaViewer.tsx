import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Download, ChevronLeft, ChevronRight, RotateCw, X, ImageOff, Lock } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatBytes } from '@/lib/format';
import { useMedia } from '@/lib/hooks/useMedia';
import { isActiveContentType } from '@/lib/url';
import { IconButton } from '@/ui/IconButton';
import { setBackgroundInert } from '@/ui/inert';
import { Spinner } from '@/ui/Spinner';
import { fileSource, tooLarge, type ViewerItem } from './mediaUtils';

function extension(item: ViewerItem, type: string | null): string {
  const t = (type ?? item.mime ?? '').toLowerCase();
  if (t.includes('png')) return 'png';
  if (t.includes('webp')) return 'webp';
  if (t.includes('gif')) return 'gif';
  if (t.includes('webm')) return 'webm';
  if (t.includes('quicktime')) return 'mov';
  if (t.includes('video')) return 'mp4';
  return item.kind === 'photo' ? 'jpg' : 'mp4';
}

function Stage({ item }: { item: ViewerItem }) {
  const isPhoto = item.kind === 'photo';
  const base = useMedia(
    fileSource(item.uniqueId, isPhoto ? 'image/jpeg' : (item.mime ?? 'video/mp4')),
    !tooLarge(item.size),
  );
  const full = useMedia(
    item.fullId && item.fullId !== item.uniqueId ? fileSource(item.fullId, 'image/jpeg') : null,
    isPhoto,
  );
  const best = full.status === 'ready' && full.url ? full : base;
  const large = tooLarge(item.size);
  const blocked = best.status === 'ready' && isActiveContentType(best.type);

  if (large) {
    return (
      <div className="flex flex-col items-center gap-2 text-white/80">
        <Lock size={32} />
        <span className="text-sm">Too large for the Bot API ({formatBytes(item.size)})</span>
      </div>
    );
  }
  if (best.status === 'ready' && best.url && !blocked) {
    return isPhoto ? (
      <img
        src={best.url}
        alt={item.caption ?? 'Photo'}
        draggable={false}
        className="max-h-full max-w-full object-contain select-none"
      />
    ) : (
      <video
        key={best.url}
        src={best.url}
        controls
        autoPlay
        loop={item.kind === 'animation'}
        muted={item.kind === 'animation'}
        playsInline
        className="max-h-full max-w-full object-contain"
      />
    );
  }
  if (base.status === 'error' || best.status === 'error') {
    return (
      <div className="flex flex-col items-center gap-2 text-white/80">
        <span className="text-sm">{best.error ?? 'Could not load'}</span>
        <button
          type="button"
          onClick={best.retry}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm font-medium text-white"
        >
          <RotateCw size={14} /> Retry
        </button>
      </div>
    );
  }
  if (base.status === 'missing' || blocked) {
    return (
      <div className="flex flex-col items-center gap-2 text-white/70">
        <ImageOff size={32} />
        <span className="text-sm">Not available</span>
      </div>
    );
  }
  return <Spinner size={32} className="text-white/80" />;
}

/** Preloads the neighbours of the current photo so that flipping through an album feels instant. */
function Preload({ item }: { item: ViewerItem | undefined }) {
  useMedia(
    item && item.kind === 'photo' ? fileSource(item.uniqueId, 'image/jpeg') : null,
    !!item && item.kind === 'photo',
  );
  return null;
}

export function MediaViewer({
  items,
  index,
  onIndex,
  onClose,
}: {
  items: readonly ViewerItem[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const item = items[index];
  const count = items.length;

  const go = useRef((_: number) => {});
  useEffect(() => {
    go.current = (delta: number) => {
      const next = index + delta;
      if (next >= 0 && next < count) onIndex(next);
    };
  });

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const previous = document.activeElement as HTMLElement | null;
    setBackgroundInert(true);
    el.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowLeft') go.current(-1);
      else if (e.key === 'ArrowRight') go.current(1);
    };
    el.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('keydown', onKey);
      setBackgroundInert(false);
      previous?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  // swipe left / right on touch screens
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let sx = 0;
    let sy = 0;
    let active = false;
    const start = (e: TouchEvent) => {
      const t = e.touches[0];
      active = e.touches.length === 1 && !!t;
      if (t) {
        sx = t.clientX;
        sy = t.clientY;
      }
    };
    const end = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (!active || !t) return;
      active = false;
      const dx = t.clientX - sx;
      const dy = t.clientY - sy;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go.current(dx < 0 ? 1 : -1);
      else if (dy > 110 && Math.abs(dy) > Math.abs(dx) * 1.5) onClose();
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchend', end, { passive: true });
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchend', end);
    };
  }, [onClose]);

  if (!item) return null;
  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label="Media viewer"
      tabIndex={-1}
      className="anim-fade fixed inset-0 z-[70] flex flex-col bg-black/95 text-white outline-none"
    >
      <header className="pt-safe flex items-center gap-2 px-2 py-2">
        <IconButton label="Close viewer" onClick={onClose} className="text-white hover:bg-white/15">
          <X size={22} />
        </IconButton>
        <div className="min-w-0 flex-1 px-1 text-sm text-white/80 tabular-nums">
          {count > 1 ? `${index + 1} / ${count}` : ''}
        </div>
        <DownloadButton item={item} />
      </header>
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-2"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <Stage key={`${item.uniqueId}:${item.fullId ?? ''}`} item={item} />
        {index > 0 ? (
          <button
            type="button"
            aria-label="Previous"
            onClick={() => onIndex(index - 1)}
            className="absolute top-1/2 left-2 hidden size-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 hover:bg-white/25 md:grid"
          >
            <ChevronLeft size={26} />
          </button>
        ) : null}
        {index < count - 1 ? (
          <button
            type="button"
            aria-label="Next"
            onClick={() => onIndex(index + 1)}
            className="absolute top-1/2 right-2 hidden size-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 hover:bg-white/25 md:grid"
          >
            <ChevronRight size={26} />
          </button>
        ) : null}
      </div>
      {item.caption ? (
        <p
          className={cn(
            'pb-safe mx-auto max-w-3xl px-4 pt-2 pb-3 text-center text-sm text-white/90',
          )}
        >
          {item.caption}
        </p>
      ) : (
        <div className="pb-safe h-3" />
      )}
      <Preload item={items[index - 1]} />
      <Preload item={items[index + 1]} />
    </div>,
    document.body,
  );
}

function DownloadButton({ item }: { item: ViewerItem }) {
  const media = useMedia(
    fileSource(
      item.fullId ?? item.uniqueId,
      item.kind === 'photo' ? 'image/jpeg' : (item.mime ?? 'video/mp4'),
    ),
    !tooLarge(item.size),
  );
  const ready = media.status === 'ready' && !!media.url && !isActiveContentType(media.type);
  return (
    <a
      aria-label="Download"
      aria-disabled={!ready}
      href={ready ? (media.url ?? undefined) : undefined}
      download={`${item.kind}-${item.uniqueId}.${extension(item, media.type)}`}
      className={cn(
        'grid size-10 place-items-center rounded-full text-white hover:bg-white/15',
        !ready && 'pointer-events-none opacity-40',
      )}
    >
      <Download size={22} />
    </a>
  );
}
