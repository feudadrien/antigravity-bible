import { getAuth, signInAnonymously } from 'firebase/auth';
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
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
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
  loadVisualBlobUrl,
  saveVisualBlob,
} from '../state/mediaStore';
import { DEFAULT_IMAGE_MODEL, getFirebaseAiRuntime } from './firebaseAi';

export const SHARED_PLATES_COLLECTION = 'studyPlates';
export const SHARED_MEDIA_COLLECTION = 'studyPlateMedia';
// Exact base64 450,000-char ceiling in firestore.rules is floor((450_000 - 23) / 4) * 3 = 337,482 B.
// 330,000 B leaves ~10K chars of safe headroom while keeping plates strictly in Firestore.
export const MAX_MEDIA_BYTES = 330_000;
export const MAX_FIRESTORE_MEDIA_BYTES = 350_000;
export const MAX_DATA_URL_CHARS = 450_000;

let cachedAnonUid: string | null = null;
let authInitPromise: Promise<string | null> | null = null;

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

export function mediaKeyForPlate(plateId: string): string {
  return `study-plate-${plateId}`;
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
        const auth = getAuth(runtime.app!);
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
  const imageUrl = typeof data.imageUrl === 'string' && data.imageUrl ? data.imageUrl : undefined;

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
    relatedAnchors: Array.isArray(data.relatedAnchors)
      ? (data.relatedAnchors as StudyResourceAnchor[])
      : [],
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
    dimensions:
      typeof data.dimensions === 'string' && data.dimensions ? data.dimensions : undefined,
    materialNote:
      typeof data.materialNote === 'string' && data.materialNote ? data.materialNote : undefined,
    imageSrc: imageUrl,
    hotspots: Array.isArray(data.hotspots) ? (data.hotspots as StudyDiagramHotspot[]) : undefined,
    chartLayout:
      data.chartLayout === 'timeline' || data.chartLayout === 'table' || data.chartLayout === 'grid'
        ? data.chartLayout
        : undefined,
    chartColumns: Array.isArray(data.chartColumns) ? data.chartColumns.map(String) : undefined,
    chartRows: Array.isArray(data.chartRows) ? (data.chartRows as StudyChartRow[]) : undefined,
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

async function compressBlobForCloud(blob: Blob): Promise<Blob> {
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
}

export async function fetchAllSharedStudyPlates(
  maxItems = 120,
): Promise<CustomStudyResourceRecord[]> {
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
    return snap.docs.map((d) => docDataToRecord(d.id, d.data() as Record<string, unknown>));
  } catch {
    return [];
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
  const runtime = await getFirebaseAiRuntime();
  if (!runtime.app || !runtime.ready) return null;

  try {
    const db = getFirestore(runtime.app);
    const mediaSnap = await getDoc(doc(db, SHARED_MEDIA_COLLECTION, resource.id));
    if (!mediaSnap.exists()) return null;
    const data = mediaSnap.data() as { dataUrl?: string; mimeType?: string };
    if (!data?.dataUrl || !data.dataUrl.startsWith('data:image/')) return null;

    const blob = base64ToBlob(data.dataUrl, data.mimeType || 'image/webp');
    await saveVisualBlob(key, blob);
    return (await loadVisualBlobUrl(key)) || data.dataUrl;
  } catch {
    return null;
  }
}

export interface PublishPlateResult {
  record: CustomStudyResourceRecord;
  syncedToCloud: boolean;
}

/**
 * Persists a newly generated Study Bible Plate to local IndexedDB immediately, and
 * publishes it to the shared Firestore library so any reader clicking the same verse
 * sees the exact same consistent Study Bible plate.
 */
export async function publishSharedStudyPlate(
  record: CustomStudyResourceRecord,
  imageBlob?: Blob | null,
): Promise<PublishPlateResult> {
  const key = record.mediaKey || (record.hasImage ? mediaKeyForPlate(record.id) : undefined);
  let cloudBlob = imageBlob || null;

  if (cloudBlob && key) {
    cloudBlob = await compressBlobForCloud(cloudBlob);
    await saveVisualBlob(key, cloudBlob);
  }

  const runtime = await getFirebaseAiRuntime();
  if (!runtime.app || !runtime.ready) {
    return {
      record: { ...record, mediaKey: key, isSharedCloud: false },
      syncedToCloud: false,
    };
  }

  const uid = await ensureAnonymousAuthUid();
  if (!uid) {
    return {
      record: { ...record, mediaKey: key, isSharedCloud: false },
      syncedToCloud: false,
    };
  }

  try {
    const db = getFirestore(runtime.app);
    const plateRef = doc(db, SHARED_PLATES_COLLECTION, record.id);
    const existing = await getDoc(plateRef);

    // If another reader already published this exact canonical plate, honor shared consistency!
    if (existing.exists()) {
      const existingData = existing.data() as Record<string, unknown>;
      if (existingData.creatorUid && existingData.creatorUid !== uid) {
        const canonical = docDataToRecord(existing.id, existingData);
        return { record: canonical, syncedToCloud: true };
      }
    }

    let preparedMedia: PreparedCloudMedia | null = null;
    if (cloudBlob) {
      preparedMedia = await prepareCloudMediaPayload(cloudBlob);
      if (!preparedMedia) {
        return {
          record: { ...record, mediaKey: key, isSharedCloud: false },
          syncedToCloud: false,
        };
      }
    }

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
      await updateDoc(plateRef, mutableFields);
    } else {
      await setDoc(plateRef, payload);
    }

    if (preparedMedia) {
      await setDoc(doc(db, SHARED_MEDIA_COLLECTION, record.id), {
        plateId: record.id,
        creatorUid: uid,
        mimeType: preparedMedia.mimeType,
        dataUrl: preparedMedia.dataUrl,
        byteSize: preparedMedia.byteSize,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      record: {
        ...record,
        mediaKey: key,
        creatorUid: uid,
        isSharedCloud: true,
      },
      syncedToCloud: true,
    };
  } catch {
    return {
      record: { ...record, mediaKey: key, isSharedCloud: false },
      syncedToCloud: false,
    };
  }
}

/**
 * Updates hotspot pin positions or refined plate metadata/artwork locally and in Firestore
 * (only when the current anonymous session owns `creatorUid`).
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

    await updateDoc(doc(db, SHARED_PLATES_COLLECTION, record.id), mutableFields);

    if (preparedMedia) {
      await setDoc(doc(db, SHARED_MEDIA_COLLECTION, record.id), {
        plateId: record.id,
        creatorUid: uid,
        mimeType: preparedMedia.mimeType,
        dataUrl: preparedMedia.dataUrl,
        byteSize: preparedMedia.byteSize,
        updatedAt: serverTimestamp(),
      });
    }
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
    return true;
  } catch {
    return false;
  }
}
