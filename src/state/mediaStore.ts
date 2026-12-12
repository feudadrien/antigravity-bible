/**
 * Local-first IndexedDB binary store for Study Bible generated artwork & cached audio clips.
 * Keeps compressed WebP artwork and synthesized Bible narration blobs out of localStorage's
 * 5 MB quota, with a transparent in-memory Map fallback for private browsing or test runners.
 */

import type { BibleAudioScript } from '../data/types';

const DB_NAME = 'rcn_academy_media_v1';
const DB_VERSION = 3;
const STORE_NAME = 'visual_blobs';
const AUDIO_STORE_NAME = 'audio_blobs';
const AUDIO_SCRIPTS_STORE_NAME = 'audio_scripts';
const MAX_VISUAL_MEMORY_BYTES = 20 * 1024 * 1024; // 20 MB in-memory LRU cap
const MAX_AUDIO_CACHE_BYTES = 80 * 1024 * 1024; // ~80 MB LRU budget
const MAX_AUDIO_SCRIPTS_MEMORY = 40;
const AUDIO_EVICT_WRITE_INTERVAL = 8;
const LAZY_TOUCH_THRESHOLD_MS = 5 * 60 * 1000;

interface VisualBlobEntry {
  blob: Blob;
  bytes: number;
  touchedAt: number;
}

interface AudioBlobEntry {
  blob: Blob;
  bytes: number;
  touchedAt: number;
}

const memoryFallback = new Map<string, VisualBlobEntry>();
const audioMemoryFallback = new Map<string, AudioBlobEntry>();
const audioScriptsMemoryFallback = new Map<string, BibleAudioScript>();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let audioWriteCount = 0;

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
        if (!db.objectStoreNames.contains(AUDIO_SCRIPTS_STORE_NAME)) {
          db.createObjectStore(AUDIO_SCRIPTS_STORE_NAME);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          dbPromise = null;
        };
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // ignore
          }
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export function base64ToBlob(base64: string, mimeType = 'image/png'): Blob {
  try {
    const clean = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64;
    const binary = atob(clean);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType });
  } catch {
    return new Blob([], { type: mimeType });
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read media blob'));
    reader.readAsDataURL(blob);
  });
}

function evictMemoryVisualsIfNeeded(): void {
  let total = 0;
  for (const entry of memoryFallback.values()) total += entry.bytes;
  if (total <= MAX_VISUAL_MEMORY_BYTES) return;
  const sorted = [...memoryFallback.entries()].sort((a, b) => a[1].touchedAt - b[1].touchedAt);
  for (const [k, entry] of sorted) {
    memoryFallback.delete(k);
    total -= entry.bytes;
    if (total <= MAX_VISUAL_MEMORY_BYTES * 0.8) break;
  }
}

export async function saveVisualBlob(key: string, blob: Blob): Promise<void> {
  memoryFallback.set(key, { blob, bytes: blob.size, touchedAt: Date.now() });
  evictMemoryVisualsIfNeeded();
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
  if (cached) {
    cached.touchedAt = Date.now();
    return cached.blob;
  }

  const db = await openMediaDb();
  if (!db) return null;

  return new Promise<Blob | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const result = req.result;
        if (result instanceof Blob) {
          memoryFallback.set(key, { blob: result, bytes: result.size, touchedAt: Date.now() });
          evictMemoryVisualsIfNeeded();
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

async function evictDbAudioIfNeeded(db: IDBDatabase, forceTrim = false): Promise<void> {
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
        const targetBytes = forceTrim
          ? Math.min(total * 0.6, MAX_AUDIO_CACHE_BYTES * 0.6)
          : MAX_AUDIO_CACHE_BYTES * 0.8;
        if (forceTrim || total > MAX_AUDIO_CACHE_BYTES) {
          rows.sort((a, b) => a.touchedAt - b.touchedAt);
          for (const row of rows) {
            store.delete(row.key);
            audioMemoryFallback.delete(String(row.key));
            total -= row.bytes;
            if (total <= targetBytes) break;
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

function putAudioEntry(
  db: IDBDatabase,
  key: string,
  entry: AudioBlobEntry,
): Promise<'ok' | 'quota' | 'error'> {
  return new Promise<'ok' | 'quota' | 'error'>((resolve) => {
    try {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      const req = tx.objectStore(AUDIO_STORE_NAME).put(entry, key);
      let isQuota = false;
      req.onerror = () => {
        if (req.error?.name === 'QuotaExceededError') isQuota = true;
      };
      tx.oncomplete = () => resolve('ok');
      tx.onerror = () => {
        if (isQuota || tx.error?.name === 'QuotaExceededError') resolve('quota');
        else resolve('error');
      };
      tx.onabort = () => {
        if (isQuota || tx.error?.name === 'QuotaExceededError') resolve('quota');
        else resolve('error');
      };
    } catch (err) {
      if ((err as { name?: string })?.name === 'QuotaExceededError') resolve('quota');
      else resolve('error');
    }
  });
}

function touchAudioEntryLazily(db: IDBDatabase, key: string, entry: AudioBlobEntry): void {
  try {
    const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
    tx.objectStore(AUDIO_STORE_NAME).put(entry, key);
  } catch {
    // ignore background LRU refresh errors
  }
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

  const status = await putAudioEntry(db, key, entry);
  if (status === 'quota') {
    await evictDbAudioIfNeeded(db, true);
    await putAudioEntry(db, key, entry);
    audioWriteCount = 0;
    return;
  }

  audioWriteCount += 1;
  if (audioWriteCount >= AUDIO_EVICT_WRITE_INTERVAL) {
    audioWriteCount = 0;
    await evictDbAudioIfNeeded(db);
  }
}

export async function loadAudioBlob(key: string): Promise<Blob | null> {
  const now = Date.now();
  const cached = audioMemoryFallback.get(key);
  if (cached) {
    const staleInDb = now - cached.touchedAt > LAZY_TOUCH_THRESHOLD_MS;
    cached.touchedAt = now;
    if (staleInDb) {
      void openMediaDb().then((db) => {
        if (db && db.objectStoreNames.contains(AUDIO_STORE_NAME)) {
          touchAudioEntryLazily(db, key, { ...cached });
        }
      });
    }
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
          const entry: AudioBlobEntry = { blob: result, bytes: result.size, touchedAt: now };
          audioMemoryFallback.set(key, entry);
          evictMemoryAudioIfNeeded();
          touchAudioEntryLazily(db, key, entry);
          resolve(result);
        } else if (result && result.blob instanceof Blob) {
          const prevTouched = Number(result.touchedAt || 0);
          const entry: AudioBlobEntry = {
            blob: result.blob,
            bytes: result.bytes || result.blob.size,
            touchedAt: now,
          };
          audioMemoryFallback.set(key, entry);
          evictMemoryAudioIfNeeded();
          if (now - prevTouched > LAZY_TOUCH_THRESHOLD_MS) {
            touchAudioEntryLazily(db, key, entry);
          }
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

/** Cache-key prefixes from older narration pipelines that may contain spoken prompt wrappers. */
export const LEGACY_AUDIO_KEY_PREFIXES = ['tts:v1:', 'tts:v2:'] as const;

/**
 * Deletes every cached narration blob whose key starts with one of `prefixes`.
 * Older `tts:v1:`/`tts:v2:` clips could contain the model reading its own instructions
 * aloud ("Speak the following…"), so they must never be replayed. Returns the number removed.
 */
export async function purgeLegacyAudioBlobs(
  prefixes: readonly string[] = LEGACY_AUDIO_KEY_PREFIXES,
): Promise<number> {
  const matches = (key: unknown) =>
    typeof key === 'string' && prefixes.some((prefix) => key.startsWith(prefix));

  let removed = 0;
  for (const key of Array.from(audioMemoryFallback.keys())) {
    if (matches(key)) {
      audioMemoryFallback.delete(key);
      removed += 1;
    }
  }

  const db = await openMediaDb();
  if (!db || !db.objectStoreNames.contains(AUDIO_STORE_NAME)) return removed;

  return new Promise<number>((resolve) => {
    try {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      const cursorReq = tx.objectStore(AUDIO_STORE_NAME).openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        if (matches(cursor.key)) {
          cursor.delete();
          removed += 1;
        }
        cursor.continue();
      };
      tx.oncomplete = () => resolve(removed);
      tx.onerror = () => resolve(removed);
      tx.onabort = () => resolve(removed);
    } catch {
      resolve(removed);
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
  audioWriteCount = 0;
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

// --- Cached Audio Scripts Store (IndexedDB v3, keeps scripts out of localStorage) ---

function rememberAudioScriptInMemory(chapterId: string, script: BibleAudioScript): void {
  audioScriptsMemoryFallback.delete(chapterId);
  audioScriptsMemoryFallback.set(chapterId, script);
  while (audioScriptsMemoryFallback.size > MAX_AUDIO_SCRIPTS_MEMORY) {
    const oldest = audioScriptsMemoryFallback.keys().next().value;
    if (oldest === undefined) break;
    audioScriptsMemoryFallback.delete(oldest);
  }
}

export async function saveCachedAudioScript(
  chapterId: string,
  script: BibleAudioScript,
): Promise<void> {
  rememberAudioScriptInMemory(chapterId, script);
  const db = await openMediaDb();
  if (!db || !db.objectStoreNames.contains(AUDIO_SCRIPTS_STORE_NAME)) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(AUDIO_SCRIPTS_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIO_SCRIPTS_STORE_NAME).put(script, chapterId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadCachedAudioScript(chapterId: string): Promise<BibleAudioScript | null> {
  const cached = audioScriptsMemoryFallback.get(chapterId);
  if (cached) {
    rememberAudioScriptInMemory(chapterId, cached);
    return cached;
  }

  const db = await openMediaDb();
  if (!db || !db.objectStoreNames.contains(AUDIO_SCRIPTS_STORE_NAME)) return null;

  return new Promise<BibleAudioScript | null>((resolve) => {
    try {
      const tx = db.transaction(AUDIO_SCRIPTS_STORE_NAME, 'readonly');
      const req = tx.objectStore(AUDIO_SCRIPTS_STORE_NAME).get(chapterId);
      req.onsuccess = () => {
        const result = req.result as BibleAudioScript | undefined;
        if (result && Array.isArray(result.turns)) {
          rememberAudioScriptInMemory(chapterId, result);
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

export async function clearAllAudioScripts(): Promise<void> {
  audioScriptsMemoryFallback.clear();
  const db = await openMediaDb();
  if (!db || !db.objectStoreNames.contains(AUDIO_SCRIPTS_STORE_NAME)) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(AUDIO_SCRIPTS_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIO_SCRIPTS_STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}


