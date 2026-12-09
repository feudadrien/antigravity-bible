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

async function ensureBibleIndex(): Promise<BibleSearchRecord[]> {
  if (indexCache) return indexCache;
  if (!loadingPromise) {
    loadingPromise = fetch('/data/bible/search-index.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<BibleSearchRecord[]>;
      })
      .then((data) => {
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

  const quoted = [...raw.matchAll(/"([^"]+)"/g)].map((m) => m[1].toLowerCase().trim()).filter(Boolean);
  const remainder = raw.replace(/"[^"]+"/g, ' ').trim();
  const terms = remainder
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  if (quoted.length === 0 && terms.length === 0) {
    return { hits: [], totalMatches: 0 };
  }

  const hits: BibleSearchHit[] = [];
  let totalMatches = 0;

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (scope === 'OT' && rec.t !== 'OT') continue;
    if (scope === 'NT' && rec.t !== 'NT') continue;
    if (scope !== 'whole' && scope !== 'OT' && scope !== 'NT' && rec.b !== scope) continue;

    const lower = rec.x.toLowerCase();
    let matched = true;

    for (const q of quoted) {
      if (!lower.includes(q)) {
        matched = false;
        break;
      }
    }
    if (!matched) continue;

    for (const term of terms) {
      if (!lower.includes(term)) {
        matched = false;
        break;
      }
    }
    if (!matched) continue;

    totalMatches++;
    if (hits.length < limit) {
      let score = quoted.length * 10;
      for (const term of terms) {
        if (new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(rec.x)) {
          score += 3;
        } else {
          score += 1;
        }
      }
      hits.push({
        bookSlug: rec.b,
        bookName: rec.n,
        testament: rec.t,
        chapter: rec.c,
        verse: rec.v,
        text: rec.x,
        score,
      });
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return { hits, totalMatches };
}

self.onmessage = async (event: MessageEvent<BibleSearchWorkerRequest>) => {
  const req = event.data;
  if (!req || req.type !== 'bible-search') return;
  try {
    const records = await ensureBibleIndex();
    const { hits, totalMatches } = runBibleSearchSync(records, req.query, req.scope, req.limit ?? 60);
    const resp: BibleSearchResponse = {
      id: req.id,
      type: 'bible-search-result',
      hits,
      totalMatches,
    };
    self.postMessage(resp);
  } catch {
    self.postMessage({
      id: req.id,
      type: 'bible-search-result',
      hits: [],
      totalMatches: 0,
    });
  }
};
