import type { BibleSearchRecord } from '../data/types';

export interface BibleSearchWorkerRequest {
  id: number;
  type: 'bible-search';
  query: string;
  scope: 'whole' | 'OT' | 'NT' | string;
  limit?: number;
}

export interface BibleSearchHit {
  bookSlug: string;
  bookName: string;
  testament: 'OT' | 'NT';
  chapter: number;
  verse: number;
  text: string;
  score: number;
}

export interface BibleSearchResponse {
  id: number;
  type: 'bible-search-result';
  hits: BibleSearchHit[];
  totalMatches: number;
}

let indexCache: BibleSearchRecord[] | null = null;
let loadingPromise: Promise<BibleSearchRecord[]> | null = null;
const lowerTextCache = new WeakMap<BibleSearchRecord[], string[]>();

function getLowerTexts(records: BibleSearchRecord[]): string[] {
  let cached = lowerTextCache.get(records);
  if (!cached || cached.length !== records.length) {
    cached = new Array<string>(records.length);
    for (let i = 0; i < records.length; i++) {
      cached[i] = records[i].x.toLowerCase();
    }
    lowerTextCache.set(records, cached);
  }
  return cached;
}

export async function ensureBibleIndex(): Promise<BibleSearchRecord[]> {
  if (indexCache) return indexCache;
  if (!loadingPromise) {
    loadingPromise = fetch('/data/bible/search-index.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<BibleSearchRecord[]>;
      })
      .then((data) => {
        // Pre-compute lowercase strings once on load
        getLowerTexts(data);
        indexCache = data;
        return data;
      })
      .catch((err) => {
        loadingPromise = null;
        throw err;
      });
  }
  return loadingPromise;
}

export function runBibleSearchSync(
  records: BibleSearchRecord[],
  query: string,
  scope: string,
  limit = 60,
): { hits: BibleSearchHit[]; totalMatches: number } {
  const raw = query.trim();
  if (!raw) return { hits: [], totalMatches: 0 };

  const quoted = [...raw.matchAll(/"([^"]+)"/g)]
    .map((m) => m[1].toLowerCase().trim())
    .filter(Boolean);
  const remainder = raw.replace(/"[^"]+"/g, ' ').trim();
  const terms = remainder
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  if (quoted.length === 0 && terms.length === 0) {
    return { hits: [], totalMatches: 0 };
  }

  const lowerTexts = getLowerTexts(records);
  const termRegexes = terms.map(
    (term) => new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`),
  );
  const quotedBaseScore = quoted.length * 10;

  const allHits: BibleSearchHit[] = [];

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (scope === 'OT' && rec.t !== 'OT') continue;
    if (scope === 'NT' && rec.t !== 'NT') continue;
    if (scope !== 'whole' && scope !== 'OT' && scope !== 'NT' && rec.b !== scope) continue;

    const lower = lowerTexts[i];
    let matched = true;

    for (let qIdx = 0; qIdx < quoted.length; qIdx++) {
      if (!lower.includes(quoted[qIdx])) {
        matched = false;
        break;
      }
    }
    if (!matched) continue;

    for (let tIdx = 0; tIdx < terms.length; tIdx++) {
      if (!lower.includes(terms[tIdx])) {
        matched = false;
        break;
      }
    }
    if (!matched) continue;

    let score = quotedBaseScore;
    for (let tIdx = 0; tIdx < termRegexes.length; tIdx++) {
      score += termRegexes[tIdx].test(lower) ? 3 : 1;
    }

    allHits.push({
      bookSlug: rec.b,
      bookName: rec.n,
      testament: rec.t,
      chapter: rec.c,
      verse: rec.v,
      text: rec.x,
      score,
    });
  }

  const totalMatches = allHits.length;
  allHits.sort((a, b) => b.score - a.score);
  return {
    hits: limit > 0 ? allHits.slice(0, limit) : allHits,
    totalMatches,
  };
}
