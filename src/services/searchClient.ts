import {
  ALL_LESSONS,
  ALL_MOMENTS,
  BIBLE_TEACHINGS,
  CURATED_THEMES,
  expandQueryTerms,
  getCuratedFallbackChapterIndex,
  getThemeSynonyms,
} from '../data';
import {
  BOOK_BY_SLUG,
  getCachedBibleTeachingsIndex,
  loadBibleSearchIndex,
  parseScriptureRef,
} from '../data/bibleLoader';
import type {
  BiblePassageTeaching,
  BibleTeachingsIndexFile,
  Lesson,
  SermonMoment,
} from '../data/types';
import {
  type BibleSearchHit,
  type BibleSearchResponse,
  runBibleSearchSync,
} from '../workers/bibleSearchCore';

export type { BibleSearchHit };

let workerInstance: Worker | null = null;
let reqCounter = 1;
const pending = new Map<
  number,
  {
    resolve: (res: { hits: BibleSearchHit[]; totalMatches: number }) => void;
    reject: (err: unknown) => void;
  }
>();

function getWorker(): Worker | null {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') return null;
  if (!workerInstance) {
    try {
      workerInstance = new Worker(new URL('../workers/search.worker.ts', import.meta.url), {
        type: 'module',
      });
      workerInstance.onmessage = (event: MessageEvent<BibleSearchResponse>) => {
        const msg = event.data;
        const entry = pending.get(msg.id);
        if (entry) {
          pending.delete(msg.id);
          entry.resolve({ hits: msg.hits, totalMatches: msg.totalMatches });
        }
      };
      workerInstance.onerror = (event: ErrorEvent) => {
        const err = new Error(event?.message || 'Bible search worker failed');
        for (const entry of pending.values()) {
          entry.reject(err);
        }
        pending.clear();
        workerInstance?.terminate();
        workerInstance = null;
      };
    } catch {
      workerInstance = null;
      return null;
    }
  }
  return workerInstance;
}

export async function searchBibleVerses(
  query: string,
  scope: 'whole' | 'OT' | 'NT' | string = 'whole',
  limit = 60,
): Promise<{ hits: BibleSearchHit[]; totalMatches: number }> {
  const worker = getWorker();
  if (worker) {
    try {
      const id = reqCounter++;
      return await new Promise<{ hits: BibleSearchHit[]; totalMatches: number }>(
        (resolve, reject) => {
          pending.set(id, { resolve, reject });
          worker.postMessage({ id, type: 'bible-search', query, scope, limit });
        },
      );
    } catch {
      // Fall back seamlessly to synchronous in-thread search on worker failure
    }
  }
  const index = await loadBibleSearchIndex();
  return runBibleSearchSync(index, query, scope, limit);
}

export interface ExploreBibleMatch {
  chapterId: string;
  bookSlug: string;
  chapter: number;
  verseNum: number | null;
  verseEnd: number | null;
  ref: string;
  entry: BiblePassageTeaching;
  score: number;
}

export interface ExploreThemeMatch {
  theme: string;
  synonyms: string[];
  score: number;
}

export interface ExploreSearchResult {
  query: string;
  expandedTerms: string[];
  moments: SermonMoment[];
  bibleMatches: ExploreBibleMatch[];
  lessons: Lesson[];
  themes: ExploreThemeMatch[];
  bestMatchSummary: string | null;
}

export function searchExploreCorpus(
  rawQuery: string,
  teacherFilter = 'All Teachers',
  compiledIndex?: BibleTeachingsIndexFile | null,
): ExploreSearchResult {
  const q = rawQuery.trim();
  if (!q) {
    return {
      query: '',
      expandedTerms: [],
      moments: [],
      bibleMatches: [],
      lessons: [],
      themes: [],
      bestMatchSummary: null,
    };
  }

  const parsedRef = parseScriptureRef(q);
  const expandedTerms = expandQueryTerms(q);
  const lowerQ = q.toLowerCase();
  const baseWords = lowerQ
    .replace(/[^\w\s:.-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const allTerms = [...new Set([lowerQ, ...baseWords, ...expandedTerms])];

  const teacherMatches = (speaker: string) => {
    if (!teacherFilter || teacherFilter === 'All Teachers') return true;
    return speaker.toLowerCase().includes(teacherFilter.toLowerCase());
  };

  const scoreText = (haystack: string): number => {
    const h = haystack.toLowerCase();
    let score = 0;
    if (h.includes(lowerQ)) score += 12;
    for (const w of baseWords) {
      if (h.includes(w)) score += 4;
    }
    for (const syn of expandedTerms) {
      if (h.includes(syn)) score += 2;
    }
    return score;
  };

  // 1. Moments
  const scoredMoments: { item: SermonMoment; score: number }[] = [];
  for (const m of ALL_MOMENTS) {
    if (!teacherMatches(m.teacher || '')) continue;
    const hay = `${m.title} ${m.summary} ${m.videoTitle || ''} ${m.scriptures.join(' ')} ${m.themes.join(' ')}`;
    let score = scoreText(hay);
    if (
      parsedRef &&
      m.scriptures.some((s) => s.toLowerCase().includes(parsedRef.bookName.toLowerCase()))
    ) {
      score += 10;
    }
    if (score > 0) scoredMoments.push({ item: m, score });
  }
  scoredMoments.sort((a, b) => b.score - a.score);

  // 2. Compiled Study Bible passage annotations (with curated fallback before async load finishes)
  const bibleMatches: ExploreBibleMatch[] = [];
  const activeIndex = compiledIndex ?? getCachedBibleTeachingsIndex();
  const chapterEntries = activeIndex
    ? Object.entries(activeIndex.chapters)
    : Object.keys(BIBLE_TEACHINGS)
        .map((chId) => {
          const fallback = getCuratedFallbackChapterIndex(chId);
          return fallback ? ([chId, fallback] as const) : null;
        })
        .filter((x): x is readonly [string, NonNullable<ReturnType<typeof getCuratedFallbackChapterIndex>>] => x !== null);

  for (const [chapterId, chData] of chapterEntries) {
    const lastDash = chapterId.lastIndexOf('-');
    if (lastDash === -1) continue;
    const bookSlug = chapterId.slice(0, lastDash);
    const chNum = Number(chapterId.slice(lastDash + 1)) || 1;
    const bookPretty =
      BOOK_BY_SLUG.get(bookSlug)?.name ||
      bookSlug
        .split('-')
        .map((p) => (p.length <= 2 ? p : p[0].toUpperCase() + p.slice(1)))
        .join(' ');

    for (const entry of chData.passages || []) {
      if (!teacherMatches(entry.teacher)) continue;
      const ref =
        entry.verseStart == null
          ? `${bookPretty} ${chNum} (Whole chapter)`
          : `${bookPretty} ${entry.label}`;
      const hay = `${ref} ${entry.title} ${entry.summary} ${entry.quote || ''} ${(entry.themes || []).join(' ')} ${chData.summary}`;
      let score = scoreText(hay);
      if (parsedRef && chapterId === `${parsedRef.bookSlug}-${parsedRef.chapter}`) {
        if (parsedRef.verseStart != null && entry.verseStart != null) {
          const end = entry.verseEnd ?? entry.verseStart;
          const coversVerse =
            parsedRef.verseStart >= entry.verseStart && parsedRef.verseStart <= end;
          score += coversVerse ? 22 : 8;
        } else {
          score += 12;
        }
      }
      if (score > 0) {
        bibleMatches.push({
          chapterId,
          bookSlug,
          chapter: chNum,
          verseNum: entry.verseStart,
          verseEnd: entry.verseEnd,
          ref,
          entry,
          score,
        });
      }
    }
  }
  bibleMatches.sort((a, b) => b.score - a.score);

  // 3. Lessons (Core + Expanded)
  const scoredLessons: { item: Lesson; score: number }[] = [];
  for (const l of ALL_LESSONS) {
    if (!teacherMatches(l.teacher)) continue;
    const hay = `${l.title} ${l.keyIdea} ${l.parentLabel} ${l.scriptures.map((s) => s.ref).join(' ')} ${l.learnSections.map((s) => `${s.heading} ${s.body}`).join(' ')}`;
    const score = scoreText(hay);
    if (score > 0) scoredLessons.push({ item: l, score });
  }
  scoredLessons.sort((a, b) => b.score - a.score);

  // 4. Themes
  const themes: ExploreThemeMatch[] = [];
  for (const theme of CURATED_THEMES) {
    const syns = getThemeSynonyms(theme);
    const hay = `${theme} ${syns.join(' ')}`;
    let score = 0;
    for (const t of allTerms) {
      if (hay.toLowerCase().includes(t)) score += t === lowerQ ? 10 : 3;
    }
    if (score > 0) themes.push({ theme, synonyms: syns, score });
  }
  themes.sort((a, b) => b.score - a.score);

  const topMoment = scoredMoments[0]?.item;
  const topLesson = scoredLessons[0]?.item;
  const topBible = bibleMatches[0];
  let bestMatchSummary: string | null = null;
  if (topMoment || topLesson || topBible) {
    const parts: string[] = [];
    if (topMoment) {
      parts.push(
        `In "${topMoment.videoTitle}" (${topMoment.teacherFull}), "${topMoment.title}" addresses this directly: ${topMoment.summary}`,
      );
    }
    if (topLesson) {
      parts.push(`Recommended interactive study: ${topLesson.title} (${topLesson.parentLabel}).`);
    } else if (topBible) {
      parts.push(`Scripture anchor: ${topBible.ref} — ${topBible.entry.summary}`);
    }
    bestMatchSummary = parts.join(' ');
  }

  return {
    query: q,
    expandedTerms,
    moments: scoredMoments.map((x) => x.item),
    bibleMatches,
    lessons: scoredLessons.map((x) => x.item),
    themes,
    bestMatchSummary,
  };
}
