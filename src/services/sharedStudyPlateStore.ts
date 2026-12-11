import { getAuth, onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore/lite';
import { mediaKeyForPlate } from '../data/mediaKeys';
import type {
  CuratedStudyResource,
  CustomStudyResourceRecord,
  StudyChartRow,
  StudyDiagramHotspot,
  StudyPlateFinish,
  StudyPlateFormat,
  StudyResourceAnchor,
} from '../data/types';
import {
  base64ToBlob,
  blobToDataUrl,
  deleteVisualBlob,
  loadVisualBlob,
  loadVisualBlobUrl,
  saveVisualBlob,
} from '../state/mediaStore';
import { DEFAULT_IMAGE_MODEL, getFirebaseAiRuntime } from './firebaseAi';

export { mediaKeyForPlate };

export const SHARED_PLATES_COLLECTION = 'studyPlates';
export const SHARED_MEDIA_COLLECTION = 'studyPlateMedia';
// Exact base64 450,000-char ceiling in firestore.rules is floor((450_000 - 23) / 4) * 3 = 337,482 B.
// 330,000 B leaves ~10K chars of safe headroom while keeping plates strictly in Firestore.
export const MAX_MEDIA_BYTES = 330_000;
export const MAX_FIRESTORE_MEDIA_BYTES = 350_000;
export const MAX_DATA_URL_CHARS = 450_000;

const ALL_PLATES_CACHE_TTL_MS = 5 * 60 * 1000;

let cachedAnonUid: string | null = null;
let authInitPromise: Promise<string | null> | null = null;
const authSubscribedApps = new WeakSet<object>();

let allPlatesCache: {
  maxItems: number;
  fetchedAt: number;
  records: CustomStudyResourceRecord[];
} | null = null;
const allPlatesInFlight = new Map<number, Promise<CustomStudyResourceRecord[]>>();
const chapterPlatesInFlight = new Map<string, Promise<CustomStudyResourceRecord[]>>();

function invalidateSharedPlatesCache(): void {
  allPlatesCache = null;
}

export function buildCanonicalPlateId(
  chapterId: string,
  verseStart: number,
  verseEnd: number,
  format: StudyPlateFormat,
): string {
  const safeChapter = chapterId
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 38);
  const start = Math.max(1, Math.min(176, Math.floor(verseStart || 1)));
  const end = Math.max(start, Math.min(176, Math.floor(verseEnd || start)));
  const versePart = start === end ? String(start) : `${start}-${end}`;
  return `${safeChapter}_${versePart}__${format}`;
}

export function getCachedAnonymousUid(): string | null {
  return cachedAnonUid;
}

export async function ensureAnonymousAuthUid(): Promise<string | null> {
  if (cachedAnonUid) return cachedAnonUid;
  const runtime = await getFirebaseAiRuntime();
  if (!runtime.app) return null;

  if (!authInitPromise) {
    authInitPromise = (async () => {
      try {
        const app = runtime.app!;
        const auth = getAuth(app);
        if (!authSubscribedApps.has(app) && typeof onAuthStateChanged === 'function') {
          authSubscribedApps.add(app);
          try {
            onAuthStateChanged(auth, (user) => {
              cachedAnonUid = user?.uid ?? null;
            });
          } catch {
            // Ignore in mocked test environments where auth is a partial stub
          }
        }
        if (auth.currentUser?.uid) {
          cachedAnonUid = auth.currentUser.uid;
          return cachedAnonUid;
        }
        const cred = await signInAnonymously(auth);
        cachedAnonUid = cred.user.uid;
        return cachedAnonUid;
      } catch {
        return null;
      } finally {
        authInitPromise = null;
      }
    })();
  }
  return authInitPromise;
}

function isoFromFirestoreTime(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function parseBookSlugFromChapterId(chapterId: string): string {
  const idx = chapterId.lastIndexOf('-');
  return idx > 0 ? chapterId.slice(0, idx) : chapterId;
}

function formatToCategory(format: StudyPlateFormat): 'illustration' | 'diagram' | 'chart' {
  if (format === 'study-chart') return 'chart';
  if (format === 'annotated-diagram') return 'diagram';
  return 'illustration';
}

function sanitizePlateImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  // Only permit local bundled study-plate assets; cloud artwork hydrates via studyPlateMedia.
  if (trimmed.startsWith('/assets/study-plates/') && !trimmed.includes('..')) {
    return trimmed;
  }
  return undefined;
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  if (typeof code === 'string' && /permission-denied/i.test(code)) return true;
  const msg = (err as { message?: unknown }).message;
  return typeof msg === 'string' && /permission[-_\s]denied/i.test(msg);
}

function docDataToRecord(id: string, data: Record<string, unknown>): CustomStudyResourceRecord {
  const plateFormat = (
    ['artifact', 'annotated-diagram', 'historical-scene', 'study-chart'].includes(
      String(data.plateFormat),
    )
      ? data.plateFormat
      : 'artifact'
  ) as StudyPlateFormat;
  const plateFinish = (
    ['museum-white', 'editorial-wash', 'historical-oil', 'archival-plate'].includes(
      String(data.plateFinish),
    )
      ? data.plateFinish
      : 'museum-white'
  ) as StudyPlateFinish;
  const chapterId = String(data.chapterId || 'genesis-1');
  const verseStart = Math.max(1, Number(data.verseStart) || 1);
  const verseEnd = Math.max(verseStart, Number(data.verseEnd) || verseStart);
  const anchorLabel = String(data.anchorLabel || `${chapterId}:${verseStart}`);
  const hasImage = Boolean(data.hasImage);
  const imageUrl = sanitizePlateImageUrl(data.imageUrl);

  const relatedAnchors: StudyResourceAnchor[] = Array.isArray(data.relatedAnchors)
    ? data.relatedAnchors
        .filter(
          (a): a is Record<string, unknown> =>
            Boolean(a) &&
            typeof a === 'object' &&
            typeof (a as Record<string, unknown>).chapterId === 'string' &&
            Boolean((a as Record<string, unknown>).chapterId) &&
            typeof (a as Record<string, unknown>).label === 'string' &&
            Boolean((a as Record<string, unknown>).label),
        )
        .slice(0, 8)
        .map((a) => ({
          chapterId: String(a.chapterId),
          label: String(a.label),
          ...(typeof a.verseStart === 'number' && Number.isFinite(a.verseStart)
            ? { verseStart: Math.max(1, Math.min(176, Math.floor(a.verseStart))) }
            : {}),
          ...(typeof a.verseEnd === 'number' && Number.isFinite(a.verseEnd)
            ? { verseEnd: Math.max(1, Math.min(176, Math.floor(a.verseEnd))) }
            : {}),
        }))
    : [];

  const hotspots: StudyDiagramHotspot[] | undefined = Array.isArray(data.hotspots)
    ? data.hotspots
        .filter((h): h is Record<string, unknown> => Boolean(h) && typeof h === 'object')
        .slice(0, 8)
        .map((h, i) => ({
          id: typeof h.id === 'string' && h.id ? h.id : `hs-${i + 1}`,
          num:
            typeof h.num === 'number' && Number.isFinite(h.num)
              ? Math.max(1, Math.min(20, Math.floor(h.num)))
              : i + 1,
          label: typeof h.label === 'string' && h.label ? h.label : `Point ${i + 1}`,
          x:
            typeof h.x === 'number' && Number.isFinite(h.x)
              ? Math.max(0, Math.min(1000, h.x))
              : 500,
          y:
            typeof h.y === 'number' && Number.isFinite(h.y)
              ? Math.max(0, Math.min(1000, h.y))
              : 500,
          summary: typeof h.summary === 'string' ? h.summary : '',
          refs: Array.isArray(h.refs)
            ? h.refs
                .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
                .slice(0, 8)
            : [],
        }))
    : undefined;

  const chartRows: StudyChartRow[] | undefined = Array.isArray(data.chartRows)
    ? data.chartRows
        .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object')
        .slice(0, 40)
        .map((r, i) => ({
          title: typeof r.title === 'string' && r.title ? r.title : `Item ${i + 1}`,
          detail: typeof r.detail === 'string' ? r.detail : '',
          refs: Array.isArray(r.refs)
            ? r.refs
                .filter((ref): ref is string => typeof ref === 'string' && ref.trim().length > 0)
                .slice(0, 8)
            : [],
          ...(typeof r.period === 'string' && r.period ? { period: r.period } : {}),
          ...(typeof r.badge === 'string' && r.badge ? { badge: r.badge } : {}),
        }))
    : undefined;

  return {
    id,
    category: formatToCategory(plateFormat),
    title: String(data.title || 'Study Bible Plate'),
    subtitle: typeof data.subtitle === 'string' && data.subtitle ? data.subtitle : undefined,
    summary: String(data.summary || ''),
    anchor: {
      chapterId,
      verseStart,
      verseEnd,
      label: anchorLabel,
    },
    relatedAnchors,
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
    dimensions:
      typeof data.dimensions === 'string' && data.dimensions ? data.dimensions : undefined,
    materialNote:
      typeof data.materialNote === 'string' && data.materialNote ? data.materialNote : undefined,
    imageSrc: imageUrl,
    hotspots,
    chartLayout:
      data.chartLayout === 'timeline' || data.chartLayout === 'table' || data.chartLayout === 'grid'
        ? data.chartLayout
        : undefined,
    chartColumns: Array.isArray(data.chartColumns) ? data.chartColumns.map(String) : undefined,
    chartRows,
    isCustom: true,
    isSharedCloud: true,
    plateFormat,
    plateFinish,
    hasImage,
    mediaKey: hasImage ? mediaKeyForPlate(id) : undefined,
    artPrompt: typeof data.artPrompt === 'string' ? data.artPrompt : undefined,
    generatedModel: String(data.generatedModel || DEFAULT_IMAGE_MODEL),
    creatorUid: typeof data.creatorUid === 'string' ? data.creatorUid : undefined,
    createdAt: isoFromFirestoreTime(data.createdAt),
    updatedAt: isoFromFirestoreTime(data.updatedAt),
  };
}

function buildFirestorePlatePayload(
  record: CustomStudyResourceRecord,
  creatorUid: string,
  isCreate: boolean,
): Record<string, unknown> {
  const chapterId = record.anchor.chapterId;
  const verseStart = Math.max(1, Math.min(176, Math.floor(record.anchor.verseStart ?? 1)));
  const verseEnd = Math.max(verseStart, Math.min(176, Math.floor(record.anchor.verseEnd ?? verseStart)));

  const cleanRelatedAnchors = (record.relatedAnchors || [])
    .slice(0, 8)
    .filter((a) => a && a.chapterId && a.chapterId.length >= 3 && a.label && a.label.length >= 1)
    .map((a) => {
      const obj: Record<string, unknown> = {
        chapterId: a.chapterId.slice(0, 40),
        label: a.label.slice(0, 80),
      };
      if (typeof a.verseStart === 'number' && a.verseStart >= 1 && a.verseStart <= 176) {
        obj.verseStart = Math.floor(a.verseStart);
      }
      if (typeof a.verseEnd === 'number' && a.verseEnd >= 1 && a.verseEnd <= 176) {
        obj.verseEnd = Math.floor(a.verseEnd);
      }
      return obj;
    });

  const cleanTags = (record.tags || [])
    .map((t) => String(t || '').trim().slice(0, 60))
    .filter((t) => t.length >= 1)
    .slice(0, 16);

  const safeTitle = (record.title || 'Study Plate').trim();
  const safeSummary = (record.summary || `Study Bible plate for ${record.anchor.label}.`).trim();

  const payload: Record<string, unknown> = {
    id: record.id,
    category: formatToCategory(record.plateFormat),
    plateFormat: record.plateFormat,
    plateFinish: record.plateFinish,
    title: (safeTitle.length >= 3 ? safeTitle : `${safeTitle} Plate`).slice(0, 140),
    subtitle: (record.subtitle || '').trim().slice(0, 180),
    summary: (safeSummary.length >= 10 ? safeSummary : `${safeSummary} (KJV Study Reference)`).slice(0, 2000),
    chapterId,
    bookSlug: parseBookSlugFromChapterId(chapterId),
    verseStart,
    verseEnd,
    anchorLabel: record.anchor.label.slice(0, 60),
    relatedAnchors: cleanRelatedAnchors,
    tags: cleanTags,
    hasImage: Boolean(record.hasImage),
    generatedModel: (record.generatedModel || DEFAULT_IMAGE_MODEL).slice(0, 80),
    creatorUid,
    updatedAt: serverTimestamp(),
  };

  if (isCreate) {
    payload.createdAt = serverTimestamp();
  }
  if (record.dimensions?.trim()) payload.dimensions = record.dimensions.trim().slice(0, 200);
  if (record.materialNote?.trim()) payload.materialNote = record.materialNote.trim().slice(0, 240);
  if (record.imageSrc && record.imageSrc.startsWith('https://')) {
    payload.imageUrl = record.imageSrc.slice(0, 600);
  }
  if (record.hotspots && record.hotspots.length > 0) {
    payload.hotspots = record.hotspots.slice(0, 8).map((h, i) => ({
      id: (h.id || `hs-${i + 1}`).slice(0, 60),
      num: Math.max(1, Math.min(20, Math.floor(h.num || i + 1))),
      label: (h.label || `Point ${i + 1}`).trim().slice(0, 120),
      x: Math.max(0, Math.min(1000, Number(h.x) || 500)),
      y: Math.max(0, Math.min(1000, Number(h.y) || 500)),
      summary: (h.summary || '').trim().slice(0, 600),
      refs: (h.refs || []).map(String).filter(Boolean).slice(0, 8),
    }));
  }
  if (record.chartLayout) payload.chartLayout = record.chartLayout;
  if (record.chartColumns && record.chartColumns.length > 0) {
    payload.chartColumns = record.chartColumns
      .map((c) => String(c || '').trim().slice(0, 80))
      .filter((c) => c.length >= 1)
      .slice(0, 4);
  }
  if (record.chartRows && record.chartRows.length > 0) {
    payload.chartRows = record.chartRows.slice(0, 40).map((r, i) => {
      const row: Record<string, unknown> = {
        title: ((r.title || `Item ${i + 1}`).trim() || `Item ${i + 1}`).slice(0, 160),
        detail: ((r.detail || r.title || 'Biblical study point.').trim() || 'Biblical study point.').slice(0, 600),
        refs: (r.refs || []).map(String).filter(Boolean).slice(0, 8),
      };
      if (r.period?.trim()) row.period = r.period.trim().slice(0, 60);
      if (r.badge?.trim()) row.badge = r.badge.trim().slice(0, 40);
      return row;
    });
  }
  if (record.artPrompt?.trim()) payload.artPrompt = record.artPrompt.trim().slice(0, 3500);

  return payload;
}

function extractSupportedMimeFromDataUrl(dataUrl: string): 'image/webp' | 'image/jpeg' | 'image/png' | null {
  if (dataUrl.startsWith('data:image/webp;base64,')) return 'image/webp';
  if (dataUrl.startsWith('data:image/jpeg;base64,')) return 'image/jpeg';
  if (dataUrl.startsWith('data:image/png;base64,')) return 'image/png';
  return null;
}

interface PreparedCloudMedia {
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png';
  dataUrl: string;
  byteSize: number;
}

async function prepareCloudMediaPayload(blob: Blob): Promise<PreparedCloudMedia | null> {
  const dataUrl = await blobToDataUrl(blob);
  const mimeType = extractSupportedMimeFromDataUrl(dataUrl);
  const byteSize = Math.floor(blob.size);
  if (
    !mimeType ||
    dataUrl.length < 24 ||
    dataUrl.length > MAX_DATA_URL_CHARS ||
    byteSize <= 0 ||
    byteSize > MAX_FIRESTORE_MEDIA_BYTES
  ) {
    return null;
  }
  return { mimeType, dataUrl, byteSize };
}

export async function compressBlobForCloud(blob: Blob): Promise<Blob> {
  if (blob.size <= MAX_MEDIA_BYTES && (blob.type === 'image/webp' || blob.type === 'image/jpeg')) {
    return blob;
  }
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return blob;
  }

  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = url;
    });

    const attempts: readonly [string, number, number][] = [
      ['image/webp', 1024, 0.82],
      ['image/webp', 880, 0.76],
      ['image/webp', 768, 0.7],
      ['image/webp', 640, 0.62],
      ['image/jpeg', 960, 0.8],
      ['image/jpeg', 768, 0.72],
      ['image/jpeg', 640, 0.64],
    ];

    let smallestBlob: Blob = blob;
    for (const [mimeType, maxDim, quality] of attempts) {
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      if (mimeType === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);
      const out = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), mimeType, quality),
      );
      if (out && out.size > 0) {
        if (out.size < smallestBlob.size) {
          smallestBlob = out;
        }
        if (out.size <= MAX_MEDIA_BYTES) {
          return out;
        }
      }
    }
    return smallestBlob;
  } catch {
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function fetchSharedStudyPlateById(
  plateId: string,
): Promise<CustomStudyResourceRecord | null> {
  const runtime = await getFirebaseAiRuntime();
  if (!runtime.app || !runtime.ready) return null;

  try {
    const db = getFirestore(runtime.app);
    const snap = await getDoc(doc(db, SHARED_PLATES_COLLECTION, plateId));
    if (!snap.exists()) return null;
    return docDataToRecord(snap.id, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function fetchSharedStudyPlatesForChapter(
  chapterId: string,
): Promise<CustomStudyResourceRecord[]> {
  const existing = chapterPlatesInFlight.get(chapterId);
  if (existing) return existing;

  const task = (async (): Promise<CustomStudyResourceRecord[]> => {
    const runtime = await getFirebaseAiRuntime();
    if (!runtime.app || !runtime.ready) return [];

    try {
      const db = getFirestore(runtime.app);
      const q = query(
        collection(db, SHARED_PLATES_COLLECTION),
        where('chapterId', '==', chapterId),
        limit(30),
      );
      const snap = await getDocs(q);
      return snap.docs.map((d) => docDataToRecord(d.id, d.data() as Record<string, unknown>));
    } catch {
      return [];
    }
  })();

  chapterPlatesInFlight.set(chapterId, task);
  try {
    return await task;
  } finally {
    chapterPlatesInFlight.delete(chapterId);
  }
}

export async function fetchAllSharedStudyPlates(
  maxItems = 120,
): Promise<CustomStudyResourceRecord[]> {
  if (
    allPlatesCache &&
    allPlatesCache.maxItems >= maxItems &&
    Date.now() - allPlatesCache.fetchedAt < ALL_PLATES_CACHE_TTL_MS
  ) {
    return allPlatesCache.records.slice(0, maxItems);
  }

  const inFlight = allPlatesInFlight.get(maxItems);
  if (inFlight) return inFlight;

  const task = (async (): Promise<CustomStudyResourceRecord[]> => {
    const runtime = await getFirebaseAiRuntime();
    if (!runtime.app || !runtime.ready) return [];

    try {
      const db = getFirestore(runtime.app);
      const q = query(
        collection(db, SHARED_PLATES_COLLECTION),
        orderBy('createdAt', 'desc'),
        limit(maxItems),
      );
      const snap = await getDocs(q);
      const records = snap.docs.map((d) =>
        docDataToRecord(d.id, d.data() as Record<string, unknown>),
      );
      allPlatesCache = {
        maxItems,
        fetchedAt: Date.now(),
        records,
      };
      return records;
    } catch {
      return [];
    }
  })();

  allPlatesInFlight.set(maxItems, task);
  try {
    return await task;
  } finally {
    allPlatesInFlight.delete(maxItems);
  }
}

/**
 * Fetches and populates IndexedDB media cache for a study plate WITHOUT calling
 * `URL.createObjectURL`, preventing leaked `blob:` object URLs during pre-warming.
 */
export async function warmStudyPlateMediaCache(
  resource: Pick<CuratedStudyResource, 'id' | 'imageSrc' | 'mediaKey' | 'hasImage'>,
): Promise<boolean> {
  if (resource.imageSrc) return true;
  const key = resource.mediaKey || (resource.hasImage ? mediaKeyForPlate(resource.id) : null);
  if (!key) return false;

  const existingBlob = await loadVisualBlob(key);
  if (existingBlob) return true;

  const runtime = await getFirebaseAiRuntime();
  if (!runtime.app || !runtime.ready) return false;

  try {
    const db = getFirestore(runtime.app);
    const mediaSnap = await getDoc(doc(db, SHARED_MEDIA_COLLECTION, resource.id));
    if (!mediaSnap.exists()) return false;
    const data = mediaSnap.data() as { dataUrl?: string; mimeType?: string };
    if (!data?.dataUrl || !extractSupportedMimeFromDataUrl(data.dataUrl)) return false;

    const blob = base64ToBlob(data.dataUrl, data.mimeType || 'image/webp');
    if (blob.size === 0) return false;
    await saveVisualBlob(key, blob);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves a plate's visual image URL with local-first IndexedDB speed + transparent
 * shared Firestore cloud hydration (`studyPlateMedia/{plateId}`).
 */
export async function loadStudyPlateImageUrl(
  resource: Pick<CuratedStudyResource, 'id' | 'imageSrc' | 'mediaKey' | 'hasImage'>,
): Promise<string | null> {
  if (resource.imageSrc) {
    return resource.imageSrc;
  }
  const key = resource.mediaKey || (resource.hasImage ? mediaKeyForPlate(resource.id) : null);
  if (!key) return null;

  // 1. Check local IndexedDB cache first (instant & offline-ready)
  const localUrl = await loadVisualBlobUrl(key);
  if (localUrl) return localUrl;

  // 2. Fetch shared media payload from Cloud Firestore and mirror into IndexedDB
  const warmed = await warmStudyPlateMediaCache(resource);
  if (!warmed) return null;
  return loadVisualBlobUrl(key);
}

export interface PublishPlateResult {
  record: CustomStudyResourceRecord;
  syncedToCloud: boolean;
}

/**
 * Persists a newly generated Study Bible Plate to the shared Firestore library atomically
 * (`studyPlates` + `studyPlateMedia` in a single `writeBatch`) and caches it in IndexedDB,
 * honoring canonical first-writer consistency if another reader already published the plate.
 */
export async function publishSharedStudyPlate(
  record: CustomStudyResourceRecord,
  imageBlob?: Blob | null,
): Promise<PublishPlateResult> {
  const key = record.mediaKey || (record.hasImage ? mediaKeyForPlate(record.id) : undefined);
  let cloudBlob = imageBlob || null;

  if (cloudBlob && key) {
    cloudBlob = await compressBlobForCloud(cloudBlob);
  }

  const runtime = await getFirebaseAiRuntime();
  if (!runtime.app || !runtime.ready) {
    if (cloudBlob && key) await saveVisualBlob(key, cloudBlob);
    return {
      record: { ...record, mediaKey: key, isSharedCloud: false },
      syncedToCloud: false,
    };
  }

  const uid = await ensureAnonymousAuthUid();
  if (!uid) {
    if (cloudBlob && key) await saveVisualBlob(key, cloudBlob);
    return {
      record: { ...record, mediaKey: key, isSharedCloud: false },
      syncedToCloud: false,
    };
  }

  const db = getFirestore(runtime.app);
  const plateRef = doc(db, SHARED_PLATES_COLLECTION, record.id);
  const mediaRef = doc(db, SHARED_MEDIA_COLLECTION, record.id);

  try {
    // Check canonical doc BEFORE writing local IDB blob so we never overwrite a canonical plate's cache.
    const existing = await getDoc(plateRef);

    // If another reader already published this exact canonical plate, honor shared consistency!
    if (existing.exists()) {
      const existingData = existing.data() as Record<string, unknown>;
      if (existingData.creatorUid && existingData.creatorUid !== uid) {
        if (key) await deleteVisualBlob(key);
        const canonical = docDataToRecord(existing.id, existingData);
        return { record: canonical, syncedToCloud: true };
      }
    }

    let preparedMedia: PreparedCloudMedia | null = null;
    if (cloudBlob) {
      preparedMedia = await prepareCloudMediaPayload(cloudBlob);
      if (!preparedMedia) {
        if (key) await saveVisualBlob(key, cloudBlob);
        return {
          record: { ...record, mediaKey: key, isSharedCloud: false },
          syncedToCloud: false,
        };
      }
    }

    const batch = writeBatch(db);
    const payload = buildFirestorePlatePayload(record, uid, !existing.exists());
    if (existing.exists()) {
      // Remove immutable keys on update
      const {
        id: _id,
        creatorUid: _uid,
        chapterId: _ch,
        bookSlug: _bs,
        verseStart: _vs,
        verseEnd: _ve,
        plateFormat: _pf,
        category: _cat,
        ...mutableFields
      } = payload;
      batch.update(plateRef, mutableFields);
    } else {
      batch.set(plateRef, payload);
    }

    if (preparedMedia) {
      batch.set(mediaRef, {
        plateId: record.id,
        creatorUid: uid,
        mimeType: preparedMedia.mimeType,
        dataUrl: preparedMedia.dataUrl,
        byteSize: preparedMedia.byteSize,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    if (cloudBlob && key) await saveVisualBlob(key, cloudBlob);
    invalidateSharedPlatesCache();

    return {
      record: {
        ...record,
        mediaKey: key,
        creatorUid: uid,
        isSharedCloud: true,
      },
      syncedToCloud: true,
    };
  } catch (err) {
    // Concurrent first-writer race: another creator won the canonical plateId.
    if (isPermissionDeniedError(err)) {
      try {
        const winner = await getDoc(plateRef);
        if (winner.exists()) {
          if (key) await deleteVisualBlob(key);
          invalidateSharedPlatesCache();
          return {
            record: docDataToRecord(winner.id, winner.data() as Record<string, unknown>),
            syncedToCloud: true,
          };
        }
      } catch {
        // Fall through to local fallback below
      }
    }

    if (cloudBlob && key) await saveVisualBlob(key, cloudBlob);
    return {
      record: { ...record, mediaKey: key, isSharedCloud: false },
      syncedToCloud: false,
    };
  }
}

/**
 * Updates hotspot pin positions or refined plate metadata/artwork locally and in Firestore
 * atomically (only when the current anonymous session owns `creatorUid`).
 */
export async function updateSharedStudyPlate(
  record: CustomStudyResourceRecord,
  newImageBlob?: Blob | null,
): Promise<boolean> {
  const key = record.mediaKey || (record.hasImage ? mediaKeyForPlate(record.id) : undefined);
  let cloudBlob = newImageBlob || null;
  if (cloudBlob && key) {
    cloudBlob = await compressBlobForCloud(cloudBlob);
    await saveVisualBlob(key, cloudBlob);
  }

  const runtime = await getFirebaseAiRuntime();
  if (!runtime.app || !runtime.ready) return false;
  const uid = await ensureAnonymousAuthUid();
  if (!uid || (record.creatorUid && record.creatorUid !== uid)) return false;

  try {
    let preparedMedia: PreparedCloudMedia | null = null;
    if (cloudBlob) {
      preparedMedia = await prepareCloudMediaPayload(cloudBlob);
      if (!preparedMedia) return false;
    }

    const db = getFirestore(runtime.app);
    const full = buildFirestorePlatePayload(record, uid, false);
    const {
      id: _id,
      creatorUid: _uid,
      chapterId: _ch,
      bookSlug: _bs,
      verseStart: _vs,
      verseEnd: _ve,
      plateFormat: _pf,
      category: _cat,
      ...mutableFields
    } = full;

    const batch = writeBatch(db);
    batch.update(doc(db, SHARED_PLATES_COLLECTION, record.id), mutableFields);

    if (preparedMedia) {
      batch.set(doc(db, SHARED_MEDIA_COLLECTION, record.id), {
        plateId: record.id,
        creatorUid: uid,
        mimeType: preparedMedia.mimeType,
        dataUrl: preparedMedia.dataUrl,
        byteSize: preparedMedia.byteSize,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    invalidateSharedPlatesCache();
    return true;
  } catch {
    return false;
  }
}

export async function deleteSharedStudyPlate(
  plateId: string,
  mediaKey?: string,
  creatorUid?: string,
): Promise<boolean> {
  if (mediaKey) {
    await deleteVisualBlob(mediaKey);
  }
  const runtime = await getFirebaseAiRuntime();
  if (!runtime.app || !runtime.ready) return false;
  const uid = await ensureAnonymousAuthUid();
  if (!uid || (creatorUid && creatorUid !== uid)) return false;

  try {
    const db = getFirestore(runtime.app);
    await Promise.all([
      deleteDoc(doc(db, SHARED_PLATES_COLLECTION, plateId)),
      deleteDoc(doc(db, SHARED_MEDIA_COLLECTION, plateId)).catch(() => undefined),
    ]);
    invalidateSharedPlatesCache();
    return true;
  } catch {
    return false;
  }
}
