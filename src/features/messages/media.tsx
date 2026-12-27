import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  AlertCircle,
  Download,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Film,
  ImageOff,
  Lock,
  Music,
  Pause,
  Play,
  RotateCw,
} from 'lucide-react';
import type {
  Animation,
  Audio,
  Document,
  PhotoSize,
  Sticker,
  Video,
  VideoNote,
  Voice,
} from '@/botapi';
import { cn } from '@/lib/cn';
import { formatBytes, formatDuration } from '@/lib/format';
import { useInView } from '@/lib/hooks';
import { useMedia, type MediaState } from '@/lib/hooks/useMedia';
import { isActiveContentType } from '@/lib/url';
import { Spinner } from '@/ui/Spinner';
import { fileSource, frameFor, pickSize, tooLarge, type ViewerItem } from './mediaUtils';

export function MediaPlaceholder({
  state,
  icon,
  label,
}: {
  state: Pick<MediaState, 'status' | 'error' | 'retry'>;
  icon?: ReactNode;
  label?: string;
}) {
  if (state.status === 'error') {
    return (
      <div className="bg-subtle text-ink-muted absolute inset-0 flex flex-col items-center justify-center gap-1.5 p-2 text-center text-xs">
        <AlertCircle size={22} className="text-danger" />
        <span className="line-clamp-2">{state.error ?? 'Could not load'}</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            state.retry();
          }}
          className="text-accent inline-flex items-center gap-1 font-medium"
        >
          <RotateCw size={13} /> Retry
        </button>
      </div>
    );
  }
  if (state.status === 'missing') {
    return (
      <div className="bg-subtle text-ink-subtle absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-xs">
        <ImageOff size={24} />
        <span>{label ?? 'Not available'}</span>
      </div>
    );
  }
  return (
    <div className="skeleton text-ink-subtle absolute inset-0 grid place-items-center">
      {icon ?? null}
    </div>
  );
}

// ---- photo ---------------------------------------------------------------------------------------
export type { ViewerItem };

export function PhotoView({
  sizes,
  spoiler = false,
  badge,
  onOpen,
  maxW = 420,
  maxH = 460,
  fill = false,
}: {
  sizes: readonly PhotoSize[];
  spoiler?: boolean;
  badge?: string;
  onOpen?: () => void;
  maxW?: number;
  maxH?: number;
  /** fill the parent (album cells) instead of reserving an aspect-ratio box */
  fill?: boolean;
}) {
  const display = pickSize(sizes, 640);
  const largest = pickSize(sizes, Number.MAX_SAFE_INTEGER);
  const [ref, near] = useInView<HTMLDivElement>({ rootMargin: '700px' });
  const media = useMedia(
    display ? fileSource(display.file_unique_id, 'image/jpeg') : null,
    near && !!display,
  );
  const [revealed, setRevealed] = useState(!spoiler);
  const frame = frameFor(largest?.width ?? 0, largest?.height ?? 0, maxW, maxH);
  return (
    <div
      ref={ref}
      className={cn('bg-subtle relative block overflow-hidden', fill ? 'size-full' : 'rounded-xl')}
      style={
        fill ? undefined : { width: frame.width, aspectRatio: frame.aspectRatio, maxWidth: '100%' }
      }
    >
      {media.status === 'ready' && media.url ? (
        <img
          src={media.url}
          alt="Photo"
          draggable={false}
          className={cn(
            'size-full object-cover transition-[filter]',
            !revealed && 'scale-110 blur-2xl',
          )}
        />
      ) : (
        <MediaPlaceholder state={media} label="Photo unavailable" />
      )}
      {badge ? (
        <span className="absolute top-2 left-2 rounded-full bg-black/55 px-2 py-0.5 text-[0.65rem] font-semibold tracking-wide text-white">
          {badge}
        </span>
      ) : null}
      {!revealed ? (
        <span className="absolute inset-0 grid place-items-center text-sm font-medium text-white drop-shadow">
          Spoiler
        </span>
      ) : null}
      {/* laid over the picture; left out when loading failed so that "Retry" can be pressed */}
      {media.status === 'error' ? null : (
        <button
          type="button"
          aria-label={revealed ? 'Open photo' : 'Reveal spoiler photo'}
          onClick={(e) => {
            e.stopPropagation();
            if (!revealed) setRevealed(true);
            else onOpen?.();
          }}
          className="absolute inset-0 rounded-[inherit] focus-visible:-outline-offset-2"
        />
      )}
    </div>
  );
}

// ---- video / animation ---------------------------------------------------------------------------
export function VideoView({
  video,
  kind,
  spoiler = false,
  onOpen,
  openOnly = false,
  fill = false,
}: {
  video: Video | Animation;
  kind: 'video' | 'animation';
  spoiler?: boolean;
  onOpen?: () => void;
  /** clicking only calls `onOpen` (album cells open the viewer) instead of playing in place */
  openOnly?: boolean;
  fill?: boolean;
}) {
  const [ref, near] = useInView<HTMLDivElement>({ rootMargin: '600px' });
  const [requested, setRequested] = useState(false);
  const [revealed, setRevealed] = useState(!spoiler);
  const thumb = video.thumbnail;
  const thumbMedia = useMedia(
    thumb ? fileSource(thumb.file_unique_id, 'image/jpeg') : null,
    near && !!thumb,
  );
  const large = tooLarge(video.file_size);
  const media = useMedia(
    fileSource(video.file_unique_id, video.mime_type ?? 'video/mp4'),
    requested && !large,
  );
  const frame = frameFor(video.width, video.height, 420, 460);
  const playing = media.status === 'ready' && media.url && !isActiveContentType(media.type);
  return (
    <div
      ref={ref}
      className={cn('relative overflow-hidden bg-black', fill ? 'size-full' : 'rounded-xl')}
      style={
        fill ? undefined : { width: frame.width, aspectRatio: frame.aspectRatio, maxWidth: '100%' }
      }
    >
      {playing ? (
        <video
          src={media.url ?? undefined}
          poster={thumbMedia.url ?? undefined}
          className="size-full object-contain"
          controls={kind === 'video'}
          autoPlay
          loop={kind === 'animation'}
          muted={kind === 'animation'}
          playsInline
        />
      ) : (
        <>
          {thumbMedia.status === 'ready' && thumbMedia.url ? (
            <img
              src={thumbMedia.url}
              alt={kind === 'video' ? 'Video preview' : 'GIF preview'}
              draggable={false}
              className={cn('size-full object-cover', !revealed && 'scale-110 blur-2xl')}
            />
          ) : (
            <div className="grid size-full place-items-center bg-neutral-800 text-white/60">
              <Film size={32} />
            </div>
          )}
          <button
            type="button"
            aria-label={large ? 'File too large' : kind === 'video' ? 'Play video' : 'Play GIF'}
            disabled={(large && !openOnly) || media.status === 'loading'}
            onClick={(e) => {
              e.stopPropagation();
              if (!revealed) setRevealed(true);
              else if (openOnly) onOpen?.();
              else if (media.status === 'error') media.retry();
              else {
                setRequested(true);
                onOpen?.();
              }
            }}
            className="absolute inset-0 grid place-items-center text-white"
          >
            <span className="grid size-14 place-items-center rounded-full bg-black/55 backdrop-blur-sm">
              {media.status === 'loading' ? (
                <Spinner size={26} />
              ) : media.status === 'error' ? (
                <RotateCw size={24} />
              ) : large ? (
                <Lock size={22} />
              ) : (
                <Play size={26} className="translate-x-0.5" fill="currentColor" />
              )}
            </span>
          </button>
          <span className="absolute top-2 left-2 flex gap-1 text-[0.7rem] font-medium text-white">
            {kind === 'animation' ? (
              <span className="rounded-full bg-black/55 px-2 py-0.5">GIF</span>
            ) : null}
            {kind === 'video' ? (
              <span className="rounded-full bg-black/55 px-2 py-0.5 tabular-nums">
                {formatDuration(video.duration)}
              </span>
            ) : null}
            {video.file_size ? (
              <span className="rounded-full bg-black/55 px-2 py-0.5">
                {formatBytes(video.file_size)}
              </span>
            ) : null}
          </span>
          {large ? (
            <span className="absolute inset-x-2 bottom-2 rounded-lg bg-black/65 px-2 py-1 text-center text-xs text-white">
              Too large for the Bot API ({formatBytes(video.file_size)})
            </span>
          ) : null}
          {media.status === 'error' ? (
            <span className="absolute inset-x-2 bottom-2 rounded-lg bg-black/65 px-2 py-1 text-center text-xs text-white">
              {media.error}
            </span>
          ) : null}
        </>
      )}
    </div>
  );
}

export function VideoNoteView({ note }: { note: VideoNote }) {
  const [ref, near] = useInView<HTMLDivElement>({ rootMargin: '600px' });
  const [requested, setRequested] = useState(false);
  const thumb = note.thumbnail;
  const thumbMedia = useMedia(
    thumb ? fileSource(thumb.file_unique_id, 'image/jpeg') : null,
    near && !!thumb,
  );
  const media = useMedia(
    fileSource(note.file_unique_id, 'video/mp4'),
    requested && !tooLarge(note.file_size),
  );
  return (
    <div ref={ref} className="bg-subtle relative size-52 max-w-full overflow-hidden rounded-full">
      {media.status === 'ready' && media.url ? (
        <video
          src={media.url}
          poster={thumbMedia.url ?? undefined}
          className="size-full object-cover"
          autoPlay
          playsInline
          loop
          controls={false}
          onClick={(e) =>
            e.currentTarget.paused ? void e.currentTarget.play() : e.currentTarget.pause()
          }
        />
      ) : (
        <>
          {thumbMedia.url ? (
            <img
              src={thumbMedia.url}
              alt="Video message preview"
              className="size-full object-cover"
            />
          ) : (
            <div className="skeleton size-full" />
          )}
          <button
            type="button"
            aria-label="Play video message"
            onClick={() => (media.status === 'error' ? media.retry() : setRequested(true))}
            className="absolute inset-0 grid place-items-center text-white"
          >
            <span className="grid size-12 place-items-center rounded-full bg-black/55">
              {media.status === 'loading' ? (
                <Spinner size={22} />
              ) : (
                <Play size={22} fill="currentColor" className="translate-x-0.5" />
              )}
            </span>
          </button>
          <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-2 py-0.5 text-[0.7rem] text-white tabular-nums">
            {formatDuration(note.duration)}
          </span>
        </>
      )}
    </div>
  );
}

// ---- audio / voice -------------------------------------------------------------------------------
function canPlay(mime: string): boolean {
  try {
    return document.createElement('audio').canPlayType(mime) !== '';
  } catch {
    return false;
  }
}

/** Play state of an `<audio>`; starts playback once when a requested file has loaded. */
function useAudioState(
  audioRef: RefObject<HTMLAudioElement | null>,
  media: MediaState,
  requested: boolean,
) {
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const started = useRef(false);
  useEffect(() => {
    if (media.status !== 'ready' || !requested || started.current) return;
    started.current = true;
    void audioRef.current?.play().catch(() => undefined);
  }, [audioRef, media.status, requested]);
  return { playing, setPlaying, time, setTime };
}

export function VoiceView({ voice }: { voice: Voice }) {
  const mime = voice.mime_type ?? 'audio/ogg';
  const supported =
    canPlay(mime.includes('codecs') ? mime : 'audio/ogg; codecs=opus') || canPlay(mime);
  const [requested, setRequested] = useState(false);
  const large = tooLarge(voice.file_size);
  const media = useMedia(fileSource(voice.file_unique_id, mime), requested && !large);
  const audioRef = useRef<HTMLAudioElement>(null);
  const audio = useAudioState(audioRef, media, requested);
  const duration = voice.duration || 0;
  const toggle = () => {
    if (large) return;
    if (!requested) return setRequested(true);
    if (media.status === 'error') return media.retry();
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => undefined);
    else el.pause();
  };
  return (
    <div className="flex min-w-56 items-center gap-3 py-1">
      <button
        type="button"
        onClick={toggle}
        disabled={large || (!supported && !requested)}
        aria-label={audio.playing ? 'Pause voice message' : 'Play voice message'}
        className="bg-accent text-accent-ink grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-50"
      >
        {media.status === 'loading' ? (
          <Spinner size={20} />
        ) : media.status === 'error' ? (
          <RotateCw size={18} />
        ) : audio.playing ? (
          <Pause size={20} fill="currentColor" />
        ) : (
          <Play size={20} fill="currentColor" className="translate-x-0.5" />
        )}
      </button>
      <div className="min-w-0 flex-1">
        <input
          type="range"
          aria-label="Seek"
          min={0}
          max={Math.max(duration, 1)}
          step={0.1}
          value={Math.min(audio.time, Math.max(duration, 1))}
          disabled={media.status !== 'ready'}
          onChange={(e) => {
            const el = audioRef.current;
            if (el) el.currentTime = Number(e.target.value);
            audio.setTime(Number(e.target.value));
          }}
          className="accent-accent h-1 w-full cursor-pointer"
        />
        <div className="text-ink-muted mt-0.5 flex justify-between text-xs tabular-nums">
          <span>{formatDuration(audio.playing || audio.time > 0 ? audio.time : duration)}</span>
          {large ? (
            <span>Too large ({formatBytes(voice.file_size)})</span>
          ) : !supported ? (
            <span>Ogg/Opus not supported here</span>
          ) : media.status === 'error' ? (
            <span className="text-danger">{media.error}</span>
          ) : null}
        </div>
      </div>
      {media.status === 'ready' && media.url ? (
        <audio
          ref={audioRef}
          src={media.url}
          preload="auto"
          onPlay={() => audio.setPlaying(true)}
          onPause={() => audio.setPlaying(false)}
          onEnded={() => {
            audio.setPlaying(false);
            audio.setTime(0);
          }}
          onTimeUpdate={(e) => audio.setTime(e.currentTarget.currentTime)}
        />
      ) : null}
      {!supported && media.status === 'ready' && media.url ? (
        <a
          href={media.url}
          download="voice.ogg"
          aria-label="Download voice message"
          className="text-accent"
        >
          <Download size={18} />
        </a>
      ) : null}
    </div>
  );
}

export function AudioView({ audio }: { audio: Audio }) {
  const [requested, setRequested] = useState(false);
  const large = tooLarge(audio.file_size);
  const media = useMedia(
    fileSource(audio.file_unique_id, audio.mime_type ?? 'audio/mpeg'),
    requested && !large,
  );
  const title = audio.title || audio.file_name || 'Audio';
  return (
    <div className="min-w-60">
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={large}
          aria-label="Load audio"
          onClick={() => (media.status === 'error' ? media.retry() : setRequested(true))}
          className="bg-accent text-accent-ink grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-50"
        >
          {media.status === 'loading' ? <Spinner size={20} /> : <Music size={20} />}
        </button>
        <div className="min-w-0">
          <div className="truncate font-medium">{title}</div>
          <div className="text-ink-muted truncate text-xs">
            {[audio.performer, formatDuration(audio.duration), formatBytes(audio.file_size)]
              .filter(Boolean)
              .join(' · ')}
          </div>
          {large ? <div className="text-ink-muted text-xs">Too large for the Bot API</div> : null}
          {media.status === 'error' ? (
            <div className="text-danger text-xs">{media.error}</div>
          ) : null}
        </div>
      </div>
      {media.status === 'ready' && media.url ? (
        <audio src={media.url} controls autoPlay preload="auto" className="mt-2 h-10 w-full" />
      ) : null}
    </div>
  );
}

// ---- documents -----------------------------------------------------------------------------------
function FileTypeIcon({
  mime,
  name,
  size,
}: {
  mime: string | null | undefined;
  name: string | null | undefined;
  size: number;
}) {
  const m = (mime ?? '').toLowerCase();
  const ext = (name ?? '').split('.').pop()?.toLowerCase() ?? '';
  if (m.startsWith('image/')) return <FileImage size={size} />;
  if (m.startsWith('video/')) return <FileVideo size={size} />;
  if (m.startsWith('audio/')) return <FileAudio size={size} />;
  if (/zip|tar|rar|7z|gzip/.test(m) || ['zip', 'rar', '7z', 'gz', 'tar'].includes(ext))
    return <FileArchive size={size} />;
  if (/sheet|excel|csv/.test(m) || ['xls', 'xlsx', 'csv', 'ods'].includes(ext))
    return <FileSpreadsheet size={size} />;
  if (
    /json|xml|html|javascript|x-sh|python/.test(m) ||
    ['json', 'xml', 'html', 'js', 'ts', 'py', 'sh', 'yml', 'yaml'].includes(ext)
  )
    return <FileCode size={size} />;
  return <FileText size={size} />;
}

export function DocumentView({ doc }: { doc: Document }) {
  const [requested, setRequested] = useState(false);
  const large = tooLarge(doc.file_size);
  const media = useMedia(
    fileSource(doc.file_unique_id, doc.mime_type ?? 'application/octet-stream'),
    requested && !large,
  );
  const saved = useRef<string | null>(null);
  const name = doc.file_name ?? 'file';
  useEffect(() => {
    // trigger the browser download once per loaded blob (never navigate to it)
    if (media.status !== 'ready' || !media.url || saved.current === media.url) return;
    saved.current = media.url;
    const a = document.createElement('a');
    a.href = media.url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, [media.status, media.url, name]);
  return (
    <button
      type="button"
      disabled={large || media.status === 'loading'}
      onClick={(e) => {
        e.stopPropagation();
        if (media.status === 'error') media.retry();
        else if (media.status === 'ready' && media.url) {
          saved.current = null;
          setRequested(true);
          // re-trigger: reset the guard through a fresh anchor click
          const a = document.createElement('a');
          a.href = media.url;
          a.download = name;
          document.body.appendChild(a);
          a.click();
          a.remove();
        } else setRequested(true);
      }}
      className="flex max-w-full min-w-56 items-center gap-3 py-1 text-left disabled:opacity-80"
    >
      <span className="bg-accent text-accent-ink grid size-11 shrink-0 place-items-center rounded-full">
        {media.status === 'loading' ? (
          <Spinner size={20} />
        ) : large ? (
          <Lock size={18} />
        ) : media.status === 'ready' ? (
          <Download size={20} />
        ) : (
          <FileTypeIcon mime={doc.mime_type} name={doc.file_name} size={22} />
        )}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-medium">{name}</span>
        <span className="text-ink-muted block text-xs">
          {large ? (
            `Too large for the Bot API · ${formatBytes(doc.file_size)}`
          ) : media.status === 'error' ? (
            <span className="text-danger">{media.error}</span>
          ) : (
            [formatBytes(doc.file_size), media.status === 'ready' ? 'Saved' : 'Tap to download']
              .filter(Boolean)
              .join(' · ')
          )}
        </span>
      </span>
    </button>
  );
}

// ---- stickers ------------------------------------------------------------------------------------
const STICKER_AUTOLOAD_BYTES = 300 * 1024;

export function StickerView({ sticker, onOpen }: { sticker: Sticker; onOpen?: () => void }) {
  const [ref, near] = useInView<HTMLDivElement>({ rootMargin: '600px' });
  const [requested, setRequested] = useState(false);
  const animated = sticker.is_animated; // .tgs (Lottie) cannot be played in the browser: use the preview
  const small = (sticker.file_size ?? 0) <= STICKER_AUTOLOAD_BYTES;
  const thumb = sticker.thumbnail;
  const useThumbOnly = animated;
  const fileMedia = useMedia(
    fileSource(sticker.file_unique_id, sticker.is_video ? 'video/webm' : 'image/webp'),
    !useThumbOnly && !tooLarge(sticker.file_size) && ((near && small) || requested),
  );
  const thumbMedia = useMedia(
    thumb ? fileSource(thumb.file_unique_id, 'image/webp') : null,
    near && !!thumb && (useThumbOnly || fileMedia.status !== 'ready'),
  );
  const frame = frameFor(sticker.width, sticker.height, 192, 192);
  const url = !useThumbOnly && fileMedia.status === 'ready' ? fileMedia.url : thumbMedia.url;
  return (
    <div
      ref={ref}
      className="relative"
      style={{
        width: Math.min(frame.width, 192),
        aspectRatio: frame.aspectRatio,
        maxWidth: '100%',
      }}
      onClick={(e) => {
        e.stopPropagation();
        setRequested(true);
        onOpen?.();
      }}
    >
      {url ? (
        !useThumbOnly && sticker.is_video && fileMedia.status === 'ready' ? (
          <video src={url} className="size-full object-contain" autoPlay loop muted playsInline />
        ) : (
          <img
            src={url}
            alt={sticker.emoji ? `Sticker ${sticker.emoji}` : 'Sticker'}
            draggable={false}
            className="size-full object-contain"
          />
        )
      ) : (
        <div
          className="text-ink-subtle grid size-full place-items-center text-5xl"
          aria-label="Sticker"
        >
          {sticker.emoji ?? '🖼'}
        </div>
      )}
    </div>
  );
}
