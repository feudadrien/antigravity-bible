import {
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
  Timestamp,
  type Firestore,
} from 'firebase/firestore';
import type {
  AudioScoreMood,
  AudioSpeakerRole,
  BibleAudioCastMember,
  BibleAudioScript,
  BibleAudioTurn,
} from '../data/types';
import { getFirebaseAiRuntime } from './firebaseAi';
import { ensureAnonymousAuthUid } from './sharedStudyPlateStore';

const COLLECTION = 'bibleAudioScripts';
const LOCAL_CACHE_PREFIX = 'rcn_audio_script_v1:';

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

function readLocalScript(scriptId: string): BibleAudioScript | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_CACHE_PREFIX}${scriptId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BibleAudioScript;
    if (parsed && parsed.id === scriptId && Array.isArray(parsed.turns) && parsed.turns.length > 0) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeLocalScript(script: BibleAudioScript): void {
  try {
    localStorage.setItem(`${LOCAL_CACHE_PREFIX}${script.id}`, JSON.stringify(script));
  } catch {
    // ignore quota errors gracefully
  }
}

function hydrateScriptDoc(docId: string, data: Record<string, unknown>): BibleAudioScript | null {
  const chapterId = String(data.chapterId || '');
  const bookSlug = String(data.bookSlug || '');
  const chapter = Number(data.chapter || 0);
  if (!chapterId || !bookSlug || !Number.isFinite(chapter) || chapter < 1) return null;

  const rawCast = Array.isArray(data.cast) ? data.cast : [];
  const cast: BibleAudioCastMember[] = rawCast
    .map((c) => {
      const m = c as Record<string, unknown>;
      return {
        speaker: String(m.speaker || 'Narrator').slice(0, 48),
        role: sanitizeRole(m.role),
        voice: String(m.voice || 'Charon').slice(0, 40),
      };
    })
    .filter((c) => Boolean(c.speaker))
    .slice(0, 12);

  const rawTurns = Array.isArray(data.turns) ? data.turns : [];
  const turns: BibleAudioTurn[] = rawTurns
    .map((t, idx) => {
      const m = t as Record<string, unknown>;
      const pauseRaw = m.pauseAfterMs;
      const pauseAfterMs =
        typeof pauseRaw === 'number' && Number.isFinite(pauseRaw)
          ? Math.max(0, Math.min(2000, Math.round(pauseRaw)))
          : undefined;
      return {
        id: String(m.id || `t-${idx + 1}`).slice(0, 32),
        verseNum: Math.max(1, Math.min(176, Math.round(Number(m.verseNum || 1)))),
        speaker: String(m.speaker || 'Narrator').slice(0, 48),
        role: sanitizeRole(m.role),
        style: String(m.style || '').slice(0, 120),
        text: String(m.text || '').trim().slice(0, 1600),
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
 * Fetches a shared canonical dramatic Bible audio script from memory -> localStorage -> Firestore.
 * Ensures every device/reader gets identical voice casting, speaker turns, and mood.
 */
export async function fetchSharedAudioScript(
  chapterId: string,
): Promise<BibleAudioScript | null> {
  const scriptId = buildCanonicalAudioScriptId(chapterId);
  const mem = memoryCache.get(scriptId);
  if (mem) return mem;

  const local = readLocalScript(scriptId);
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
      writeLocalScript(hydrated);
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
): Promise<{ script: BibleAudioScript; syncedToCloud: boolean }> {
  const canonicalId = buildCanonicalAudioScriptId(script.chapterId);
  const normalized: BibleAudioScript = {
    ...script,
    id: canonicalId,
  };
  memoryCache.set(canonicalId, normalized);
  writeLocalScript(normalized);

  const db = await getFirestoreDb();
  if (!db) return { script: normalized, syncedToCloud: false };

  const uid = await ensureAnonymousAuthUid();
  if (!uid) return { script: normalized, syncedToCloud: false };

  try {
    const ref = doc(db, COLLECTION, canonicalId);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const hydrated = hydrateScriptDoc(existing.id, existing.data() as Record<string, unknown>);
      if (hydrated) {
        memoryCache.set(canonicalId, hydrated);
        writeLocalScript(hydrated);
        return { script: hydrated, syncedToCloud: true };
      }
    }

    const payload = buildFirestoreAudioScriptPayload(normalized, uid);
    if (!Array.isArray(payload.turns) || payload.turns.length === 0) {
      return { script: normalized, syncedToCloud: false };
    }
    await setDoc(ref, payload);
    const synced: BibleAudioScript = { ...normalized, creatorUid: uid };
    memoryCache.set(canonicalId, synced);
    writeLocalScript(synced);
    return { script: synced, syncedToCloud: true };
  } catch {
    return { script: normalized, syncedToCloud: false };
  }
}

export function clearAudioScriptMemoryCache(): void {
  memoryCache.clear();
}
