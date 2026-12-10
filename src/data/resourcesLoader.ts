import bibleResourcesMapRaw from './extracted/bible-resources-map.json';
import { CURATED_STUDY_RESOURCES } from './curatedStudyResources';
import type {
  BibleGeoIndexFile,
  BiblePeopleIndexFile,
  BibleResourcesCompactMap,
  BibleTimelineIndexFile,
  BiblicalPersonProfile,
  BiblicalPlaceRecord,
  BiblicalTimelineEvent,
  CuratedStudyResource,
  StudyResourceAnchor,
  StudyResourceCategory,
} from './types';

export const BIBLE_RESOURCES_MAP = bibleResourcesMapRaw as unknown as BibleResourcesCompactMap;

let geoCache: BibleGeoIndexFile | null = null;
let geoPromise: Promise<BibleGeoIndexFile> | null = null;

let peopleCache: BiblePeopleIndexFile | null = null;
let peoplePromise: Promise<BiblePeopleIndexFile> | null = null;

let timelineCache: BibleTimelineIndexFile | null = null;
let timelinePromise: Promise<BibleTimelineIndexFile> | null = null;

export function getCachedGeoIndex(): BibleGeoIndexFile | null {
  return geoCache;
}

export function getCachedPeopleIndex(): BiblePeopleIndexFile | null {
  return peopleCache;
}

export function getCachedTimelineIndex(): BibleTimelineIndexFile | null {
  return timelineCache;
}

export async function loadBibleGeoIndex(): Promise<BibleGeoIndexFile> {
  if (geoCache) return geoCache;
  if (!geoPromise) {
    const v = BIBLE_RESOURCES_MAP.hashes?.geo || '1';
    geoPromise = fetch(`/data/bible/geo-index.json?v=${encodeURIComponent(v)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<BibleGeoIndexFile>;
      })
      .then((data) => {
        geoCache = data;
        return data;
      })
      .catch((err) => {
        geoPromise = null;
        throw err;
      });
  }
  return geoPromise;
}

export async function loadBiblePeopleIndex(): Promise<BiblePeopleIndexFile> {
  if (peopleCache) return peopleCache;
  if (!peoplePromise) {
    const v = BIBLE_RESOURCES_MAP.hashes?.people || '1';
    peoplePromise = fetch(`/data/bible/people-index.json?v=${encodeURIComponent(v)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<BiblePeopleIndexFile>;
      })
      .then((data) => {
        peopleCache = data;
        return data;
      })
      .catch((err) => {
        peoplePromise = null;
        throw err;
      });
  }
  return peoplePromise;
}

export async function loadBibleTimelineIndex(): Promise<BibleTimelineIndexFile> {
  if (timelineCache) return timelineCache;
  if (!timelinePromise) {
    const v = BIBLE_RESOURCES_MAP.hashes?.timeline || '1';
    timelinePromise = fetch(`/data/bible/timeline-index.json?v=${encodeURIComponent(v)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<BibleTimelineIndexFile>;
      })
      .then((data) => {
        timelineCache = data;
        return data;
      })
      .catch((err) => {
        timelinePromise = null;
        throw err;
      });
  }
  return timelinePromise;
}

function anchorMatchesChapter(anchor: StudyResourceAnchor, chapterId: string): boolean {
  return anchor.chapterId === chapterId;
}

function anchorMatchesBook(anchor: StudyResourceAnchor, bookSlug: string): boolean {
  return anchor.chapterId.startsWith(`${bookSlug}-`);
}

function anchorMatchesVerse(
  anchor: StudyResourceAnchor,
  chapterId: string,
  verseNum: number,
): boolean {
  if (anchor.chapterId !== chapterId) return false;
  if (anchor.verseStart == null) return true;
  const end = anchor.verseEnd ?? anchor.verseStart;
  return verseNum >= anchor.verseStart && verseNum <= end;
}

export function getAllAnchors(res: CuratedStudyResource): StudyResourceAnchor[] {
  return [res.anchor, ...res.relatedAnchors];
}

export function mergeStudyResources(
  extraResources?: CuratedStudyResource[],
): CuratedStudyResource[] {
  if (!extraResources || extraResources.length === 0) return CURATED_STUDY_RESOURCES;
  const seen = new Set<string>();
  const merged: CuratedStudyResource[] = [];
  for (const res of CURATED_STUDY_RESOURCES) {
    seen.add(res.id);
    merged.push(res);
  }
  for (const custom of extraResources) {
    if (!seen.has(custom.id)) {
      seen.add(custom.id);
      merged.push(custom);
    }
  }
  return merged;
}

export function getCuratedResourcesForVerse(
  chapterId: string,
  verseNum: number,
  extraResources?: CuratedStudyResource[],
): CuratedStudyResource[] {
  return mergeStudyResources(extraResources).filter((res) =>
    getAllAnchors(res).some((a) => anchorMatchesVerse(a, chapterId, verseNum)),
  );
}

export function getCuratedResourcesStartingAtVerse(
  chapterId: string,
  verseNum: number,
  extraResources?: CuratedStudyResource[],
): CuratedStudyResource[] {
  return mergeStudyResources(extraResources).filter((res) =>
    getAllAnchors(res).some(
      (a) => a.chapterId === chapterId && (a.verseStart ?? 1) === verseNum,
    ),
  );
}

export function getCuratedResourcesForChapter(
  chapterId: string,
  extraResources?: CuratedStudyResource[],
): CuratedStudyResource[] {
  return mergeStudyResources(extraResources).filter((res) =>
    getAllAnchors(res).some((a) => anchorMatchesChapter(a, chapterId)),
  );
}

export function getCuratedResourcesForBook(
  bookSlug: string,
  extraResources?: CuratedStudyResource[],
): CuratedStudyResource[] {
  return mergeStudyResources(extraResources).filter((res) =>
    getAllAnchors(res).some((a) => anchorMatchesBook(a, bookSlug)),
  );
}

export function getPlacesForChapter(
  chapterId: string,
  geoIndex: BibleGeoIndexFile | null,
): BiblicalPlaceRecord[] {
  if (!geoIndex) return [];
  const ids = geoIndex.byChapter[chapterId] || [];
  return ids.map((id) => geoIndex.places[id]).filter(Boolean);
}

export function getPlacesForVerse(
  chapterId: string,
  verseNum: number,
  geoIndex: BibleGeoIndexFile | null,
): BiblicalPlaceRecord[] {
  if (!geoIndex) return [];
  const ids = geoIndex.byVerse[`${chapterId}:${verseNum}`] || [];
  return ids.map((id) => geoIndex.places[id]).filter(Boolean);
}

export function getPeopleForChapter(
  chapterId: string,
  peopleIndex: BiblePeopleIndexFile | null,
): BiblicalPersonProfile[] {
  if (!peopleIndex) return [];
  const ids = peopleIndex.byChapter[chapterId] || [];
  return ids.map((id) => peopleIndex.people[id]).filter(Boolean);
}

export function getPeopleForVerse(
  chapterId: string,
  verseNum: number,
  peopleIndex: BiblePeopleIndexFile | null,
): BiblicalPersonProfile[] {
  if (!peopleIndex) return [];
  const ids = peopleIndex.byVerse[`${chapterId}:${verseNum}`] || [];
  return ids.map((id) => peopleIndex.people[id]).filter(Boolean);
}

export function getTimelineEventsForChapter(
  chapterId: string,
  timelineIndex: BibleTimelineIndexFile | null,
): BiblicalTimelineEvent[] {
  if (!timelineIndex) return [];
  const idSet = new Set(timelineIndex.byChapter[chapterId] || []);
  if (idSet.size === 0) return [];
  return timelineIndex.events.filter((e) => idSet.has(e.id));
}

export function getTimelineEventsForBook(
  bookSlug: string,
  timelineIndex: BibleTimelineIndexFile | null,
): BiblicalTimelineEvent[] {
  if (!timelineIndex) return [];
  const idSet = new Set(timelineIndex.byBook[bookSlug] || []);
  if (idSet.size === 0) return [];
  return timelineIndex.events.filter((e) => idSet.has(e.id));
}

/**
 * Generates an on-the-fly interactive Study Bible Atlas Map resource for ANY
 * chapter containing OpenBible.info geocoded biblical places.
 */
export function buildDynamicChapterMapResource(
  chapterId: string,
  bookName: string,
  chapter: number,
  chapterPlaces: BiblicalPlaceRecord[],
  versePlaces: BiblicalPlaceRecord[],
): CuratedStudyResource | null {
  if (chapterPlaces.length === 0) return null;

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;

  for (const p of chapterPlaces) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lon < minLon) minLon = p.lon;
    if (p.lon > maxLon) maxLon = p.lon;
  }

  const latSpan = Math.max(1.4, maxLat - minLat);
  const lonSpan = Math.max(1.6, maxLon - minLon);
  const padLat = Math.max(0.55, latSpan * 0.25);
  const padLon = Math.max(0.65, lonSpan * 0.25);

  const highlightList =
    versePlaces.length > 0
      ? versePlaces.map((p) => p.name).join(', ')
      : chapterPlaces
          .slice(0, 5)
          .map((p) => p.name)
          .join(', ');

  return {
    id: `dyn-map-${chapterId}`,
    category: 'map',
    title: `Biblical Geography of ${bookName} ${chapter}`,
    subtitle: `${chapterPlaces.length} geocoded site${chapterPlaces.length === 1 ? '' : 's'} · OpenBible.info Atlas`,
    summary: `Interactive study map plotting all ${chapterPlaces.length} identifiable biblical location${chapterPlaces.length === 1 ? '' : 's'} mentioned in ${bookName} ${chapter}${highlightList ? `, including ${highlightList}` : ''}. Gold pins mark sites in your currently selected verse; click any pin to inspect scholarly site identification and KJV cross-references.`,
    anchor: { chapterId, label: `${bookName} ${chapter}` },
    relatedAnchors: [],
    tags: chapterPlaces.map((p) => p.name.toLowerCase()),
    mapConfig: {
      bounds: {
        minLat: Math.max(23.5, minLat - padLat),
        maxLat: Math.min(44.5, maxLat + padLat),
        minLon: Math.max(9.0, minLon - padLon),
        maxLon: Math.min(55.0, maxLon + padLon),
      },
      era: `${bookName} ${chapter} · Verse-Anchored Atlas`,
      featuredPlaceNames: chapterPlaces.map((p) => p.name),
      legend: [
        { label: 'Places in Selected Verse', color: '#A8741F' },
        { label: `Places in ${bookName} ${chapter}`, color: '#22584B' },
      ],
    },
  };
}

/**
 * Generates an on-the-fly Book Chronology resource for any book with Theographic events.
 */
export function buildDynamicBookTimelineResource(
  bookSlug: string,
  bookName: string,
  chapterId: string,
  events: BiblicalTimelineEvent[],
): CuratedStudyResource | null {
  if (events.length === 0) return null;
  const firstYear = events[0]?.yearLabel;
  const lastYear = events[events.length - 1]?.yearLabel;
  return {
    id: `dyn-timeline-${bookSlug}`,
    category: 'chart',
    title: `Chronological Timeline of ${bookName}`,
    subtitle: `${events.length} historical event${events.length === 1 ? '' : 's'}${firstYear && lastYear && firstYear !== lastYear ? ` · ${firstYear} – ${lastYear}` : ''}`,
    summary: `Verse-anchored chronological sequence of historical events recorded in ${bookName} (compiled from open Theographic Bible Metadata). Click any KJV reference chip below to preview or jump straight to the verse.`,
    anchor: { chapterId, label: bookName },
    relatedAnchors: [],
    tags: [bookName.toLowerCase(), 'timeline', 'chronology'],
    chartLayout: 'timeline',
    chartRows: events.slice(0, 45).map((ev) => ({
      period: ev.yearLabel,
      title: ev.title,
      detail: `${ev.era}${ev.duration ? ` · Duration ${ev.duration}` : ''}`,
      refs: ev.refs,
      badge: ev.chapters.includes(chapterId) ? 'This Chapter' : undefined,
    })),
  };
}

export interface VerseVisualBadgeSummary {
  hasIllustration: boolean;
  hasDiagram: boolean;
  hasMap: boolean;
  hasChart: boolean;
  placesCount: number;
  peopleCount: number;
  total: number;
}

export function getVerseVisualBadges(
  chapterId: string,
  verseNum: number,
  geoIndex: BibleGeoIndexFile | null,
  peopleIndex: BiblePeopleIndexFile | null,
): VerseVisualBadgeSummary {
  const curated = getCuratedResourcesForVerse(chapterId, verseNum);
  const placesCount = geoIndex ? (geoIndex.byVerse[`${chapterId}:${verseNum}`]?.length ?? 0) : 0;
  const peopleCount = peopleIndex
    ? (peopleIndex.byVerse[`${chapterId}:${verseNum}`]?.length ?? 0)
    : 0;

  const hasIllustration = curated.some((r) => r.category === 'illustration');
  const hasDiagram = curated.some((r) => r.category === 'diagram');
  const hasMap = curated.some((r) => r.category === 'map') || placesCount > 0;
  const hasChart = curated.some((r) => r.category === 'chart');
  const total = curated.length + (placesCount > 0 ? 1 : 0) + (peopleCount > 0 ? 1 : 0);

  return {
    hasIllustration,
    hasDiagram,
    hasMap,
    hasChart,
    placesCount,
    peopleCount,
    total,
  };
}

export function getCategoryLabel(category: StudyResourceCategory): string {
  switch (category) {
    case 'map':
      return 'Maps';
    case 'diagram':
      return 'Diagrams';
    case 'illustration':
      return 'Illustrations';
    case 'chart':
      return 'Charts & Timelines';
    case 'profile':
      return 'Profiles';
  }
}

export function parseAnchorChapter(chapterId: string): { bookSlug: string; chapter: number } {
  const idx = chapterId.lastIndexOf('-');
  if (idx <= 0) return { bookSlug: 'genesis', chapter: 1 };
  return {
    bookSlug: chapterId.slice(0, idx),
    chapter: Math.max(1, Number(chapterId.slice(idx + 1)) || 1),
  };
}
