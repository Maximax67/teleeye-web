/**
 * A tiny persistent blob cache on IndexedDB (immutable Telegram files, avatars with a TTL).
 * Every failure (private mode, quota, no IndexedDB in tests) degrades to "not cached".
 */
export interface CachedBlob {
  blob: Blob;
  storedAt: number;
}

export interface BlobCache {
  get(key: string): Promise<CachedBlob | null>;
  put(key: string, blob: Blob): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
}

const DB_NAME = 'teleeye-files';
const STORE = 'files';
const MAX_ENTRIES = 600;
const PRUNE_TO = 450;

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore(STORE);
        store.createIndex('storedAt', 'storedAt');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function wrap<T>(req: IDBRequest<T>): Promise<T | null> {
  return new Promise((resolve) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

export function createIdbBlobCache(): BlobCache {
  let dbPromise: Promise<IDBDatabase | null> | null = null;
  const db = () => (dbPromise ??= openDb());

  async function prune(handle: IDBDatabase): Promise<void> {
    const tx = handle.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const count = await wrap(store.count());
    if (count == null || count <= MAX_ENTRIES) return;
    let toDelete = count - PRUNE_TO;
    const cursorReq = store.index('storedAt').openCursor();
    await new Promise<void>((resolve) => {
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor || toDelete <= 0) return resolve();
        cursor.delete();
        toDelete -= 1;
        cursor.continue();
      };
      cursorReq.onerror = () => resolve();
    });
  }

  return {
    async get(key) {
      try {
        const handle = await db();
        if (!handle) return null;
        const value = await wrap<CachedBlob | undefined>(
          handle.transaction(STORE, 'readonly').objectStore(STORE).get(key),
        );
        return value && value.blob instanceof Blob ? value : null;
      } catch {
        return null;
      }
    },
    async put(key, blob) {
      try {
        const handle = await db();
        if (!handle) return;
        await wrap(
          handle
            .transaction(STORE, 'readwrite')
            .objectStore(STORE)
            .put({ blob, storedAt: Date.now() } satisfies CachedBlob, key),
        );
        if (Math.random() < 0.05) await prune(handle);
      } catch {
        /* quota / unavailable: the file simply is not cached */
      }
    },
    async delete(key) {
      try {
        const handle = await db();
        if (handle)
          await wrap(handle.transaction(STORE, 'readwrite').objectStore(STORE).delete(key));
      } catch {
        /* ignore */
      }
    },
    async clear() {
      try {
        const handle = await db();
        if (handle) await wrap(handle.transaction(STORE, 'readwrite').objectStore(STORE).clear());
      } catch {
        /* ignore */
      }
    },
  };
}

export const blobCache: BlobCache = createIdbBlobCache();
