import {
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
  Timestamp,
  type Firestore,
} from 'firebase/firestore/lite';
import type {
  AudioScoreMood,
  AudioSpeakerRole,
  BibleAudioCastMember,
  BibleAudioScript,
  BibleAudioTurn,
} from '../data/types';
import { loadCachedAudioScript, saveCachedAudioScript } from '../state/mediaStore';
import { getFirebaseAiRuntime } from './firebaseAi';
import { ensureAnonymousAuthUid } from './sharedStudyPlateStore';

const COLLECTION = 'bibleAudioScripts';
const LOCAL_CACHE_PREFIX = 'rcn_audio_script_v1:';
const LOCAL_CACHE_LRU_KEY = 'rcn_audio_script_lru_v1';
const MAX_LOCAL_SCRIPT_ENTRIES = 12;

const VALID_MOODS = new Set<AudioScoreMood>([
  'psalms-harp',
  'gospels-levantine',
  'prophecy-cinematic',
  'epistles-piano',
  'sanctuary-strings',
]);

const VALID_ROLES = new Set<AudioSpeakerRole>([
  'narrator',
  'lord',
  'prophet',
  'apostle',
  'man',
  'woman',
  'angel',
  'crowd',
]);

const memoryCache = new Map<string, BibleAudioScript>();

export function buildCanonicalAudioScriptId(chapterId: string): string {
  const clean = chapterId.toLowerCase().replace(/[^a-z0-9-]/g, '');
  return `${clean}__v1`;
}

async function getFirestoreDb(): Promise<Firestore | null> {
  try {
    const runtime = await getFirebaseAiRuntime();
    if (!runtime.app) return null;
    return getFirestore(runtime.app);
  } catch {
    return null;
  }
}

function isoFromFirestoreTime(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function sanitizeRole(val: unknown): AudioSpeakerRole {
  const s = String(val || 'narrator').toLowerCase().trim() as AudioSpeakerRole;
  return VALID_ROLES.has(s) ? s : 'narrator';
}

function sanitizeMood(val: unknown): AudioScoreMood {
  const s = String(val || 'gospels-levantine').toLowerCase().trim() as AudioScoreMood;
  return VALID_MOODS.has(s) ? s : 'gospels-levantine';
}

function isValidScriptStructure(script: BibleAudioScript | null): script is BibleAudioScript {
  if (!script || typeof script !== 'object') return false;
  if (!script.id || !script.chapterId || !Array.isArray(script.turns) || script.turns.length === 0) {
    return false;
  }
  return script.turns.every(
    (t) =>
      Boolean(t) &&
      typeof t === 'object' &&
      typeof t.text === 'string' &&
      t.text.trim().length > 0 &&
      typeof t.speaker === 'string' &&
      t.speaker.trim().length > 0 &&
      typeof t.verseNum === 'number' &&
      Number.isFinite(t.verseNum) &&
      t.verseNum >= 1 &&
      t.verseNum <= 176,
  );
}

function readLocalLruList(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_LRU_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function writeLocalLruList(ids: string[]): void {
  try {
    localStorage.setItem(LOCAL_CACHE_LRU_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
}

function readLocalScript(scriptId: string): BibleAudioScript | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_CACHE_PREFIX}${scriptId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BibleAudioScript;
    if (parsed && parsed.id === scriptId && isValidScriptStructure(parsed)) {
      // Touch LRU order
      const lru = readLocalLruList().filter((id) => id !== scriptId);
      lru.push(scriptId);
      writeLocalLruList(lru.slice(-MAX_LOCAL_SCRIPT_ENTRIES));
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeLocalScript(script: BibleAudioScript): void {
  try {
    const lru = readLocalLruList().filter((id) => id !== script.id);
    lru.push(script.id);
    while (lru.length > MAX_LOCAL_SCRIPT_ENTRIES) {
      const evicted = lru.shift();
      if (evicted) {
        try {
          localStorage.removeItem(`${LOCAL_CACHE_PREFIX}${evicted}`);
        } catch {
          // ignore
        }
      }
    }
    localStorage.setItem(`${LOCAL_CACHE_PREFIX}${script.id}`, JSON.stringify(script));
    writeLocalLruList(lru);
  } catch {
    // ignore quota errors gracefully
  }
}

async function loadCachedScript(scriptId: string): Promise<BibleAudioScript | null> {
  try {
    const fromIdb = await loadCachedAudioScript(scriptId);
    if (fromIdb && isValidScriptStructure(fromIdb)) {
      return fromIdb;
    }
  } catch {
    // Fall back to bounded localStorage cache
  }
  return readLocalScript(scriptId);
}

async function saveCachedScript(script: BibleAudioScript): Promise<void> {
  try {
    await saveCachedAudioScript(script.id, script);
    return;
  } catch {
    // Fall back to bounded localStorage cache
  }
  writeLocalScript(script);
}

function hydrateScriptDoc(docId: string, data: Record<string, unknown>): BibleAudioScript | null {
  if (!data || typeof data !== 'object') return null;

  const chapterId = typeof data.chapterId === 'string' ? data.chapterId.trim() : '';
  const bookSlug = typeof data.bookSlug === 'string' ? data.bookSlug.trim() : '';
  const chapter = Number(data.chapter || 0);
  if (!chapterId || !bookSlug || !Number.isFinite(chapter) || chapter < 1) return null;

  const rawCast = Array.isArray(data.cast) ? data.cast : [];
  const cast: BibleAudioCastMember[] = rawCast
    .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === 'object')
    .map((m) => ({
      speaker: String(m.speaker || 'Narrator').trim().slice(0, 48) || 'Narrator',
      role: sanitizeRole(m.role),
      voice: String(m.voice || 'Charon').trim().slice(0, 40) || 'Charon',
    }))
    .filter((c) => Boolean(c.speaker))
    .slice(0, 12);

  const rawTurns = Array.isArray(data.turns) ? data.turns : [];
  const turns: BibleAudioTurn[] = rawTurns
    .filter((t): t is Record<string, unknown> => Boolean(t) && typeof t === 'object')
    .map((m, idx) => {
      const pauseRaw = m.pauseAfterMs;
      const pauseAfterMs =
        typeof pauseRaw === 'number' && Number.isFinite(pauseRaw)
          ? Math.max(0, Math.min(2000, Math.round(pauseRaw)))
          : undefined;
      const verseNumRaw = Number(m.verseNum);
      const verseNum = Number.isFinite(verseNumRaw)
        ? Math.max(1, Math.min(176, Math.round(verseNumRaw)))
        : 1;
      return {
        id: String(m.id || `t-${idx + 1}`).trim().slice(0, 32) || `t-${idx + 1}`,
        verseNum,
        speaker: String(m.speaker || 'Narrator').trim().slice(0, 48) || 'Narrator',
        role: sanitizeRole(m.role),
        style: typeof m.style === 'string' ? m.style.trim().slice(0, 120) : '',
        text: typeof m.text === 'string' ? m.text.trim().slice(0, 1600) : '',
        ...(pauseAfterMs != null ? { pauseAfterMs } : {}),
      };
    })
    .filter((t) => t.text.length > 0)
    .slice(0, 260);

  if (turns.length === 0) return null;

  return {
    id: docId,
    chapterId,
    bookSlug,
    chapter: Math.round(chapter),
    recommendedMood: sanitizeMood(data.recommendedMood),
    cast:
      cast.length > 0
        ? cast
        : [{ speaker: 'Narrator', role: 'narrator', voice: 'Charon' }],
    turns,
    generatedModel: String(data.generatedModel || 'gemini-3.5-flash-lite').slice(0, 80),
    creatorUid: typeof data.creatorUid === 'string' ? data.creatorUid : undefined,
    createdAt: isoFromFirestoreTime(data.createdAt),
    updatedAt: isoFromFirestoreTime(data.updatedAt),
  };
}

/**
 * Fetches a shared canonical dramatic Bible audio script from memory -> IndexedDB/localStorage -> Firestore.
 * Ensures every device/reader gets identical voice casting, speaker turns, and mood.
 */
export async function fetchSharedAudioScript(
  chapterId: string,
): Promise<BibleAudioScript | null> {
  const scriptId = buildCanonicalAudioScriptId(chapterId);
  const mem = memoryCache.get(scriptId);
  if (mem) return mem;

  const local = await loadCachedScript(scriptId);
  if (local) {
    memoryCache.set(scriptId, local);
    return local;
  }

  const db = await getFirestoreDb();
  if (!db) return null;

  try {
    const snap = await getDoc(doc(db, COLLECTION, scriptId));
    if (!snap.exists()) return null;
    const hydrated = hydrateScriptDoc(snap.id, snap.data() as Record<string, unknown>);
    if (hydrated) {
      memoryCache.set(scriptId, hydrated);
      void saveCachedScript(hydrated);
    }
    return hydrated;
  } catch {
    return null;
  }
}

export function buildFirestoreAudioScriptPayload(
  script: BibleAudioScript,
  uid: string,
): Record<string, unknown> {
  const chapter = Math.max(1, Math.min(150, Math.round(script.chapter)));
  const bookSlug = script.bookSlug.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30);
  const chapterId = `${bookSlug}-${chapter}`;
  const id = buildCanonicalAudioScriptId(chapterId);

  const cast = (script.cast || [])
    .slice(0, 12)
    .map((c) => ({
      speaker: String(c.speaker || 'Narrator').trim().slice(0, 48) || 'Narrator',
      role: sanitizeRole(c.role),
      voice: String(c.voice || 'Charon').trim().slice(0, 40) || 'Charon',
    }));

  const safeCast =
    cast.length > 0 ? cast : [{ speaker: 'Narrator', role: 'narrator' as const, voice: 'Charon' }];

  const turns = (script.turns || [])
    .filter((t) => String(t.text || '').trim().length > 0)
    .slice(0, 260)
    .map((t, idx) => {
      const base: Record<string, unknown> = {
        id: String(t.id || `t-${idx + 1}`).trim().slice(0, 32) || `t-${idx + 1}`,
        verseNum: Math.max(1, Math.min(176, Math.round(Number(t.verseNum || 1)))),
        speaker: String(t.speaker || 'Narrator').trim().slice(0, 48) || 'Narrator',
        role: sanitizeRole(t.role),
        style: String(t.style || '').trim().slice(0, 120),
        text: String(t.text || '').trim().slice(0, 1600),
      };
      if (typeof t.pauseAfterMs === 'number' && Number.isFinite(t.pauseAfterMs)) {
        base.pauseAfterMs = Math.max(0, Math.min(2000, Math.round(t.pauseAfterMs)));
      }
      return base;
    });

  return {
    id,
    chapterId,
    bookSlug,
    chapter,
    recommendedMood: sanitizeMood(script.recommendedMood),
    cast: safeCast,
    turns,
    generatedModel: String(script.generatedModel || 'gemini-3.5-flash-lite').trim().slice(0, 80) || 'gemini-3.5-flash-lite',
    creatorUid: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

/**
 * Persists a generated dramatic Bible audio script locally and publishes it once to Firestore
 * (only when the canonical script does not yet exist in Firestore) for cross-device consistency.
 */
export async function publishSharedAudioScript(
  script: BibleAudioScript,
  validateScript?: (s: BibleAudioScript) => boolean,
): Promise<{ script: BibleAudioScript; syncedToCloud: boolean }> {
  const canonicalId = buildCanonicalAudioScriptId(script.chapterId);
  const normalized: BibleAudioScript = {
    ...script,
    id: canonicalId,
  };
  memoryCache.set(canonicalId, normalized);
  void saveCachedScript(normalized);

  const db = await getFirestoreDb();
  if (!db) return { script: normalized, syncedToCloud: false };

  const uid = await ensureAnonymousAuthUid();
  if (!uid) return { script: normalized, syncedToCloud: false };

  try {
    const ref = doc(db, COLLECTION, canonicalId);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const hydrated = hydrateScriptDoc(existing.id, existing.data() as Record<string, unknown>);
      const isValidExisting =
        isValidScriptStructure(hydrated) && (!validateScript || validateScript(hydrated));
      if (hydrated && isValidExisting) {
        memoryCache.set(canonicalId, hydrated);
        void saveCachedScript(hydrated);
        return { script: hydrated, syncedToCloud: true };
      }
      // Existing Firestore doc failed validation — keep valid local script instead of adopting it.
      return { script: normalized, syncedToCloud: false };
    }

    const payload = buildFirestoreAudioScriptPayload(normalized, uid);
    if (!Array.isArray(payload.turns) || payload.turns.length === 0) {
      return { script: normalized, syncedToCloud: false };
    }
    await setDoc(ref, payload);
    const synced: BibleAudioScript = { ...normalized, creatorUid: uid };
    memoryCache.set(canonicalId, synced);
    void saveCachedScript(synced);
    return { script: synced, syncedToCloud: true };
  } catch {
    return { script: normalized, syncedToCloud: false };
  }
}

export function clearAudioScriptMemoryCache(): void {
  memoryCache.clear();
}
