/**
 * Local-first IndexedDB binary store for Study Bible generated artwork & cached audio clips.
 * Keeps compressed WebP artwork and synthesized Bible narration blobs out of localStorage's
 * 5 MB quota, with a transparent in-memory Map fallback for private browsing or test runners.
 */

const DB_NAME = 'rcn_academy_media_v1';
const DB_VERSION = 2;
const STORE_NAME = 'visual_blobs';
const AUDIO_STORE_NAME = 'audio_blobs';
const MAX_AUDIO_CACHE_BYTES = 80 * 1024 * 1024; // ~80 MB LRU budget

interface AudioBlobEntry {
  blob: Blob;
  bytes: number;
  touchedAt: number;
}

const memoryFallback = new Map<string, Blob>();
const audioMemoryFallback = new Map<string, AudioBlobEntry>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openMediaDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
        if (!db.objectStoreNames.contains(AUDIO_STORE_NAME)) {
          db.createObjectStore(AUDIO_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export function base64ToBlob(base64: string, mimeType = 'image/png'): Blob {
  const clean = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64;
  const binary = atob(clean);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read media blob'));
    reader.readAsDataURL(blob);
  });
}

export async function saveVisualBlob(key: string, blob: Blob): Promise<void> {
  memoryFallback.set(key, blob);
  const db = await openMediaDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadVisualBlob(key: string): Promise<Blob | null> {
  const cached = memoryFallback.get(key);
  if (cached) return cached;

  const db = await openMediaDb();
  if (!db) return null;

  return new Promise<Blob | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const result = req.result;
        if (result instanceof Blob) {
          memoryFallback.set(key, result);
          resolve(result);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadVisualBlobUrl(key: string): Promise<string | null> {
  const blob = await loadVisualBlob(key);
  if (!blob) return null;
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return URL.createObjectURL(blob);
  }
  return blobToDataUrl(blob);
}

export async function deleteVisualBlob(key: string): Promise<void> {
  memoryFallback.delete(key);
  const db = await openMediaDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteVisualBlobs(keys: (string | undefined)[]): Promise<void> {
  const valid = keys.filter((k): k is string => Boolean(k));
  await Promise.all(valid.map((k) => deleteVisualBlob(k)));
}

export async function clearAllVisualBlobs(): Promise<void> {
  memoryFallback.clear();
  const db = await openMediaDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

// --- Offline Audio Blob Store (LRU-capped at ~80 MB) ---

function evictMemoryAudioIfNeeded(): void {
  let total = 0;
  for (const entry of audioMemoryFallback.values()) total += entry.bytes;
  if (total <= MAX_AUDIO_CACHE_BYTES) return;
  const sorted = [...audioMemoryFallback.entries()].sort((a, b) => a[1].touchedAt - b[1].touchedAt);
  for (const [k, entry] of sorted) {
    audioMemoryFallback.delete(k);
    total -= entry.bytes;
    if (total <= MAX_AUDIO_CACHE_BYTES * 0.8) break;
  }
}

async function evictDbAudioIfNeeded(db: IDBDatabase): Promise<void> {
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      const store = tx.objectStore(AUDIO_STORE_NAME);
      const rows: { key: IDBValidKey; bytes: number; touchedAt: number }[] = [];
      let total = 0;
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          const val = cursor.value as AudioBlobEntry | Blob;
          const bytes = val instanceof Blob ? val.size : Number(val?.bytes || val?.blob?.size || 0);
          const touchedAt = val instanceof Blob ? 0 : Number(val?.touchedAt || 0);
          rows.push({ key: cursor.key, bytes, touchedAt });
          total += bytes;
          cursor.continue();
          return;
        }
        if (total > MAX_AUDIO_CACHE_BYTES) {
          rows.sort((a, b) => a.touchedAt - b.touchedAt);
          for (const row of rows) {
            store.delete(row.key);
            audioMemoryFallback.delete(String(row.key));
            total -= row.bytes;
            if (total <= MAX_AUDIO_CACHE_BYTES * 0.8) break;
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveAudioBlob(key: string, blob: Blob): Promise<void> {
  const entry: AudioBlobEntry = {
    blob,
    bytes: blob.size,
    touchedAt: Date.now(),
  };
  audioMemoryFallback.set(key, entry);
  evictMemoryAudioIfNeeded();

  const db = await openMediaDb();
  if (!db || !db.objectStoreNames.contains(AUDIO_STORE_NAME)) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIO_STORE_NAME).put(entry, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });

  await evictDbAudioIfNeeded(db);
}

export async function loadAudioBlob(key: string): Promise<Blob | null> {
  const cached = audioMemoryFallback.get(key);
  if (cached) {
    cached.touchedAt = Date.now();
    return cached.blob;
  }

  const db = await openMediaDb();
  if (!db || !db.objectStoreNames.contains(AUDIO_STORE_NAME)) return null;

  return new Promise<Blob | null>((resolve) => {
    try {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
      const req = tx.objectStore(AUDIO_STORE_NAME).get(key);
      req.onsuccess = () => {
        const result = req.result as AudioBlobEntry | Blob | undefined;
        if (result instanceof Blob) {
          audioMemoryFallback.set(key, { blob: result, bytes: result.size, touchedAt: Date.now() });
          resolve(result);
        } else if (result && result.blob instanceof Blob) {
          audioMemoryFallback.set(key, {
            blob: result.blob,
            bytes: result.bytes || result.blob.size,
            touchedAt: Date.now(),
          });
          resolve(result.blob);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteAudioBlob(key: string): Promise<void> {
  audioMemoryFallback.delete(key);
  const db = await openMediaDb();
  if (!db || !db.objectStoreNames.contains(AUDIO_STORE_NAME)) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIO_STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getAudioCacheStats(): Promise<{ count: number; totalBytes: number }> {
  const db = await openMediaDb();
  if (!db || !db.objectStoreNames.contains(AUDIO_STORE_NAME)) {
    let totalBytes = 0;
    for (const e of audioMemoryFallback.values()) totalBytes += e.bytes;
    return { count: audioMemoryFallback.size, totalBytes };
  }

  return new Promise<{ count: number; totalBytes: number }>((resolve) => {
    try {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
      const store = tx.objectStore(AUDIO_STORE_NAME);
      let count = 0;
      let totalBytes = 0;
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          const val = cursor.value as AudioBlobEntry | Blob;
          count += 1;
          totalBytes += val instanceof Blob ? val.size : Number(val?.bytes || val?.blob?.size || 0);
          cursor.continue();
        } else {
          resolve({ count, totalBytes });
        }
      };
      cursorReq.onerror = () => resolve({ count: audioMemoryFallback.size, totalBytes: 0 });
    } catch {
      resolve({ count: audioMemoryFallback.size, totalBytes: 0 });
    }
  });
}

export async function clearAllAudioBlobs(): Promise<void> {
  audioMemoryFallback.clear();
  const db = await openMediaDb();
  if (!db || !db.objectStoreNames.contains(AUDIO_STORE_NAME)) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIO_STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

