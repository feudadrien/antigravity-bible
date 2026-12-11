import {
  type BibleSearchHit,
  type BibleSearchResponse,
  type BibleSearchWorkerRequest,
  ensureBibleIndex,
  runBibleSearchSync,
} from './bibleSearchCore';

export type { BibleSearchHit, BibleSearchResponse, BibleSearchWorkerRequest };
export { runBibleSearchSync };

if (typeof self !== 'undefined' && typeof window === 'undefined') {
  self.onmessage = async (event: MessageEvent<BibleSearchWorkerRequest>) => {
    const req = event.data;
    if (!req || req.type !== 'bible-search') return;
    try {
      const records = await ensureBibleIndex();
      const { hits, totalMatches } = runBibleSearchSync(
        records,
        req.query,
        req.scope,
        req.limit ?? 60,
      );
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
}
