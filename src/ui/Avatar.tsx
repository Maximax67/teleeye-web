import { useState } from 'react';
import { cn } from '@/lib/cn';
import { colorSlot, initials } from '@/lib/format';
import { useInView } from '@/lib/hooks';
import { useMedia } from '@/lib/hooks/useMedia';
import type { MediaSource } from '@/lib/media';

export interface AvatarProps {
  name: string;
  /** Stable key (user / chat id) for the colour; falls back to the name. */
  colorKey?: number | string;
  source?: MediaSource | null;
  size?: number;
  className?: string;
}

/** Round avatar: the photo once it is near the viewport and loaded, otherwise tinted initials. */
export function Avatar({ name, colorKey, source = null, size = 40, className }: AvatarProps) {
  const [ref, near] = useInView<HTMLDivElement>({ rootMargin: '200px' });
  const media = useMedia(source, near && !!source);
  const [broken, setBroken] = useState<string | null>(null);
  const slot = colorSlot(colorKey ?? name);
  const showImage = media.status === 'ready' && media.url && broken !== media.url;
  return (
    <div
      ref={ref}
      aria-hidden
      className={cn(
        'relative grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold select-none',
        className,
      )}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(11, Math.round(size * 0.38)),
        color: `var(--sender-${slot})`,
        background: `color-mix(in srgb, var(--sender-${slot}) 18%, var(--elevated))`,
      }}
    >
      {showImage ? (
        <img
          src={media.url ?? undefined}
          alt=""
          draggable={false}
          className="size-full object-cover"
          onError={() => setBroken(media.url)}
        />
      ) : (
        initials(name)
      )}
    </div>
  );
}
