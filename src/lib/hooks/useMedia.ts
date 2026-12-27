import { useEffect, useRef, useState } from 'react';
import { getApi } from '@/api';
import { blobCache } from '../idb';
import { MediaError, MediaLoader, mediaKey, type MediaEntry, type MediaSource } from '../media';

export const mediaLoader = new MediaLoader({
  cache: blobCache,
  fetch: (src, signal) => {
    const api = getApi();
    switch (src.kind) {
      case 'file':
        return api.files.file(src.uniqueId, { botId: src.botId, typeHint: src.typeHint, signal });
      case 'userAvatar':
        return api.files.userAvatar(src.userId, signal);
      case 'chatAvatar':
        return api.files.chatAvatar(src.chatId, src.botId, signal);
    }
  },
});

export type MediaStatus = 'idle' | 'loading' | 'ready' | 'missing' | 'error';

export interface MediaState {
  status: MediaStatus;
  url: string | null;
  type: string | null;
  blob: Blob | null;
  error: string | null;
  retry: () => void;
}

interface Result {
  key: string;
  attempt: number;
  entry: MediaEntry | null;
  status: 'ready' | 'missing' | 'error';
  error: string | null;
}

/**
 * Loads a Telegram file / avatar through the shared loader. While `enabled` is false nothing is
 * requested (off-screen media, click-to-load). The object URL stays valid while the component is mounted.
 */
export function useMedia(src: MediaSource | null, enabled = true): MediaState {
  const key = src ? mediaKey(src) : null;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const srcRef = useRef(src);

  useEffect(() => {
    srcRef.current = src;
  });

  useEffect(() => {
    const current = srcRef.current;
    if (!enabled || !current || !key) return;
    const lease = mediaLoader.acquire(current);
    let cancelled = false;
    lease.promise.then(
      (entry) => {
        if (!cancelled) setResult({ key, attempt, entry, status: 'ready', error: null });
      },
      (err: unknown) => {
        if (cancelled) return;
        if (err instanceof MediaError && err.reason === 'cancelled') return;
        const missing = err instanceof MediaError && err.reason === 'missing';
        setResult({
          key,
          attempt,
          entry: null,
          status: missing ? 'missing' : 'error',
          error: err instanceof Error ? err.message : 'Download failed',
        });
      },
    );
    return () => {
      cancelled = true;
      lease.release();
    };
  }, [key, enabled, attempt]);

  const retry = () => setAttempt((a) => a + 1);
  if (!src || !key || !enabled) {
    return { status: 'idle', url: null, type: null, blob: null, error: null, retry };
  }
  const peeked = mediaLoader.peek(src);
  if (peeked) {
    return {
      status: 'ready',
      url: peeked.url,
      type: peeked.type,
      blob: peeked.blob,
      error: null,
      retry,
    };
  }
  if (result && result.key === key && result.attempt === attempt) {
    return {
      status: result.status,
      url: result.entry?.url ?? null,
      type: result.entry?.type ?? null,
      blob: result.entry?.blob ?? null,
      error: result.error,
      retry,
    };
  }
  if (mediaLoader.isMissing(src)) {
    return { status: 'missing', url: null, type: null, blob: null, error: 'File not found', retry };
  }
  return { status: 'loading', url: null, type: null, blob: null, error: null, retry };
}
