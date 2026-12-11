import bibleBooksJson from './extracted/bible-books.json';
import bibleTeachingsMapJson from './extracted/bible-teachings-map.json';
import type {
  BibleBookData,
  BibleBookMeta,
  BibleSearchRecord,
  BibleTeachingsIndexFile,
  ParsedScriptureRef,
  StrongsEntry,
} from './types';

export const BIBLE_BOOKS = bibleBooksJson as BibleBookMeta[];

export const BOOK_BY_SLUG = new Map<string, BibleBookMeta>(
  BIBLE_BOOKS.map((b) => [b.slug, b]),
);

export const BOOK_ALIASES: Record<string, string> = {
  gen: 'genesis',
  genesis: 'genesis',
  ex: 'exodus',
  exod: 'exodus',
  exodus: 'exodus',
  lev: 'leviticus',
  leviticus: 'leviticus',
  num: 'numbers',
  numbers: 'numbers',
  deut: 'deuteronomy',
  deutero: 'deuteronomy',
  deuteronomy: 'deuteronomy',
  josh: 'joshua',
  joshua: 'joshua',
  judg: 'judges',
  judges: 'judges',
  ruth: 'ruth',
  '1 sam': '1-samuel',
  '1 samuel': '1-samuel',
  '1sam': '1-samuel',
  '2 sam': '2-samuel',
  '2 samuel': '2-samuel',
  '2sam': '2-samuel',
  '1 kgs': '1-kings',
  '1 kings': '1-kings',
  '1ki': '1-kings',
  '2 kgs': '2-kings',
  '2 kings': '2-kings',
  '2ki': '2-kings',
  '1 chr': '1-chronicles',
  '1 chron': '1-chronicles',
  '1 chronicles': '1-chronicles',
  '2 chr': '2-chronicles',
  '2 chron': '2-chronicles',
  '2 chronicles': '2-chronicles',
  ezra: 'ezra',
  neh: 'nehemiah',
  nehemiah: 'nehemiah',
  est: 'esther',
  esther: 'esther',
  job: 'job',
  ps: 'psalms',
  psa: 'psalms',
  psalm: 'psalms',
  psalms: 'psalms',
  prov: 'proverbs',
  proverbs: 'proverbs',
  eccl: 'ecclesiastes',
  ecclesiastes: 'ecclesiastes',
  song: 'song-of-solomon',
  'song of solomon': 'song-of-solomon',
  'song of songs': 'song-of-solomon',
  sos: 'song-of-solomon',
  isa: 'isaiah',
  isaiah: 'isaiah',
  jer: 'jeremiah',
  jeremiah: 'jeremiah',
  lam: 'lamentations',
  lamentations: 'lamentations',
  ezek: 'ezekiel',
  ezekiel: 'ezekiel',
  dan: 'daniel',
  daniel: 'daniel',
  hos: 'hosea',
  hosea: 'hosea',
  joel: 'joel',
  amos: 'amos',
  obad: 'obadiah',
  obadiah: 'obadiah',
  jonah: 'jonah',
  mic: 'micah',
  micah: 'micah',
  nah: 'nahum',
  nahum: 'nahum',
  hab: 'habakkuk',
  habakkuk: 'habakkuk',
  zeph: 'zephaniah',
  zephaniah: 'zephaniah',
  hag: 'haggai',
  haggai: 'haggai',
  zech: 'zechariah',
  zechariah: 'zechariah',
  mal: 'malachi',
  malachi: 'malachi',
  matt: 'matthew',
  mat: 'matthew',
  matthew: 'matthew',
  mark: 'mark',
  mk: 'mark',
  luke: 'luke',
  lk: 'luke',
  john: 'john',
  jn: 'john',
  acts: 'acts',
  rom: 'romans',
  romans: 'romans',
  '1 cor': '1-corinthians',
  '1 corinthians': '1-corinthians',
  '1cor': '1-corinthians',
  '2 cor': '2-corinthians',
  '2 corinthians': '2-corinthians',
  '2cor': '2-corinthians',
  gal: 'galatians',
  galatians: 'galatians',
  eph: 'ephesians',
  ephesians: 'ephesians',
  phil: 'philippians',
  philippians: 'philippians',
  col: 'colossians',
  colossians: 'colossians',
  '1 thess': '1-thessalonians',
  '1 thessalonians': '1-thessalonians',
  '1thess': '1-thessalonians',
  '2 thess': '2-thessalonians',
  '2 thessalonians': '2-thessalonians',
  '2thess': '2-thessalonians',
  '1 tim': '1-timothy',
  '1 timothy': '1-timothy',
  '1tim': '1-timothy',
  '2 tim': '2-timothy',
  '2 timothy': '2-timothy',
  '2tim': '2-timothy',
  titus: 'titus',
  philem: 'philemon',
  philemon: 'philemon',
  heb: 'hebrews',
  hebrews: 'hebrews',
  jas: 'james',
  james: 'james',
  '1 pet': '1-peter',
  '1 peter': '1-peter',
  '1pet': '1-peter',
  '2 pet': '2-peter',
  '2 peter': '2-peter',
  '2pet': '2-peter',
  '1 jn': '1-john',
  '1 john': '1-john',
  '1jn': '1-john',
  '2 jn': '2-john',
  '2 john': '2-john',
  '2jn': '2-john',
  '3 jn': '3-john',
  '3 john': '3-john',
  '3jn': '3-john',
  jude: 'jude',
  rev: 'revelation',
  revelation: 'revelation',
};

export function findBook(input: string): BibleBookMeta | null {
  if (!input) return null;
  const norm = input.trim().toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
  if (!norm) return null;
  const mappedSlug = BOOK_ALIASES[norm] ?? norm.replace(/\s+/g, '-');
  const direct = BOOK_BY_SLUG.get(mappedSlug);
  if (direct) return direct;
  if (norm.length < 3) return null;
  return (
    BIBLE_BOOKS.find(
      (b) =>
        b.slug === norm ||
        b.name.toLowerCase() === norm ||
        b.name.toLowerCase().startsWith(norm),
    ) ?? null
  );
}

function parseSingleSegment(segment: string): ParsedScriptureRef[] {
  const text = String(segment || '').trim();
  if (!text) return [];

  // Match Book Chapter[:verseSpec] where verseSpec can contain ranges & comma-separated verses
  // e.g. "Romans 12:1-2", "Rom. 8:28", "Genesis 1:1, 26-27", "Ezekiel 8", "Obadiah 17", "1 John 5:14–15"
  const match = text.match(
    /^([1-3]?\s*[A-Za-z]+(?:\s+of\s+[A-Za-z]+)?)\.?\s+(\d+)(?::([\d,\s\-–—]+))?$/,
  );
  if (match) {
    const book = findBook(match[1]);
    if (!book) return [];
    const rawNum = Number(match[2]);
    const verseSpec = match[3]?.trim();

    // Handle single-chapter books written without "1:" (e.g. "Jude 20", "Obadiah 17")
    if (!verseSpec && book.chapters === 1 && rawNum > 1) {
      return [
        {
          bookSlug: book.slug,
          bookName: book.name,
          chapter: 1,
          verseStart: rawNum,
          verseEnd: rawNum,
          ref: `${book.name} 1:${rawNum}`,
        },
      ];
    }

    const chapter = Math.min(Math.max(1, rawNum), book.chapters);
    if (!verseSpec) {
      return [
        {
          bookSlug: book.slug,
          bookName: book.name,
          chapter,
          verseStart: null,
          verseEnd: null,
          ref: `${book.name} ${chapter}`,
        },
      ];
    }

    const out: ParsedScriptureRef[] = [];
    for (const part of verseSpec.split(',')) {
      const cleanPart = part.trim();
      if (!cleanPart) continue;
      const rangeMatch = cleanPart.match(/^(\d+)(?:\s*[-–—]\s*(\d+))?$/);
      if (!rangeMatch) continue;
      const vStart = Number(rangeMatch[1]);
      const vEnd = rangeMatch[2] ? Math.max(vStart, Number(rangeMatch[2])) : vStart;
      const refLabel =
        vEnd > vStart
          ? `${book.name} ${chapter}:${vStart}-${vEnd}`
          : `${book.name} ${chapter}:${vStart}`;
      out.push({
        bookSlug: book.slug,
        bookName: book.name,
        chapter,
        verseStart: vStart,
        verseEnd: vEnd,
        ref: refLabel,
      });
    }
    return out;
  }

  // Fallback prefix match for refs with trailing commentary or parentheses
  const prefixMatch = text.match(
    /^([1-3]?\s*[A-Za-z]+(?:\s+of\s+[A-Za-z]+)?)\.?\s+(\d+)(?::(\d+)(?:\s*[-–—]\s*(\d+))?)?/,
  );
  if (prefixMatch) {
    const book = findBook(prefixMatch[1]);
    if (!book) return [];
    const rawNum = Number(prefixMatch[2]);
    if (!prefixMatch[3] && book.chapters === 1 && rawNum > 1) {
      return [
        {
          bookSlug: book.slug,
          bookName: book.name,
          chapter: 1,
          verseStart: rawNum,
          verseEnd: rawNum,
          ref: `${book.name} 1:${rawNum}`,
        },
      ];
    }
    const chapter = Math.min(Math.max(1, rawNum), book.chapters);
    const verseStart = prefixMatch[3] ? Number(prefixMatch[3]) : null;
    const verseEnd = prefixMatch[4]
      ? Math.max(verseStart ?? 1, Number(prefixMatch[4]))
      : verseStart;
    return [
      {
        bookSlug: book.slug,
        bookName: book.name,
        chapter,
        verseStart,
        verseEnd,
        ref: text,
      },
    ];
  }

  const slugMatch = text.match(/^([a-z0-9-]+)-(\d+)$/i);
  if (slugMatch) {
    const book = findBook(slugMatch[1].replace(/-/g, ' '));
    if (!book) return [];
    const chapter = Math.min(Math.max(1, Number(slugMatch[2])), book.chapters);
    return [
      {
        bookSlug: book.slug,
        bookName: book.name,
        chapter,
        verseStart: null,
        verseEnd: null,
        ref: `${book.name} ${chapter}`,
      },
    ];
  }

  // Only allow bare book-only fallback for unambiguous full book names/aliases (>= 4 chars)
  const bareNorm = text.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
  if (bareNorm.length >= 4) {
    const bookOnly = findBook(text);
    if (
      bookOnly &&
      (bookOnly.name.toLowerCase() === bareNorm ||
        bookOnly.slug === bareNorm.replace(/\s+/g, '-') ||
        Boolean(BOOK_ALIASES[bareNorm]))
    ) {
      return [
        {
          bookSlug: bookOnly.slug,
          bookName: bookOnly.name,
          chapter: 1,
          verseStart: null,
          verseEnd: null,
          ref: `${bookOnly.name} 1`,
        },
      ];
    }
  }

  return [];
}

export function parseAllScriptureRefs(
  rawInput: string | { ref?: string; chapterId?: string | null } | null | undefined,
): ParsedScriptureRef[] {
  if (!rawInput) return [];
  if (typeof rawInput === 'object') {
    return parseAllScriptureRefs(rawInput.ref || rawInput.chapterId || '');
  }
  const results: ParsedScriptureRef[] = [];
  for (const seg of String(rawInput).split(';')) {
    results.push(...parseSingleSegment(seg));
  }
  return results;
}

export function parseScriptureRef(
  rawInput: string | { ref?: string; chapterId?: string | null } | null | undefined,
): ParsedScriptureRef | null {
  return parseAllScriptureRefs(rawInput)[0] ?? null;
}

export function chapterIdFromRef(ref: string): string | null {
  const parsed = parseScriptureRef(ref);
  return parsed ? `${parsed.bookSlug}-${parsed.chapter}` : null;
}

export function stripBracketRefs(text = ''): string {
  return String(text).replace(/\[\[([^\]]+)\]\]/g, '$1');
}

const bookCache = new Map<string, Promise<BibleBookData>>();
const strongsCache = new Map<'greek' | 'hebrew', Promise<Record<string, StrongsEntry>>>();
const strongsShardCache = new Map<string, Promise<Record<string, StrongsEntry> | null>>();
let searchIndexPromise: Promise<BibleSearchRecord[]> | null = null;
let teachingsIndexPromise: Promise<BibleTeachingsIndexFile> | null = null;
let teachingsIndexSnapshot: BibleTeachingsIndexFile | null = null;

async function fetchPublicJson<T>(relPath: string): Promise<T> {
  const clean = relPath.replace(/^\/+/, '');
  const res = await fetch(`/${clean}`);
  if (!res.ok) throw new Error(`Failed loading /${clean} (HTTP ${res.status})`);
  return (await res.json()) as T;
}

export function loadBibleBook(bookSlugOrName: string): Promise<BibleBookData> {
  const book = findBook(bookSlugOrName);
  const slug = book?.slug ?? bookSlugOrName.toLowerCase();
  const cached = bookCache.get(slug);
  if (cached) return cached;
  const p = fetchPublicJson<BibleBookData>(`data/bible/books/${slug}.json`).catch((err) => {
    bookCache.delete(slug);
    throw err;
  });
  bookCache.set(slug, p);
  return p;
}

export function loadStrongsDictionary(
  langOrCode: 'greek' | 'hebrew' | string,
): Promise<Record<string, StrongsEntry>> {
  const upper = String(langOrCode).trim().toUpperCase();
  const lang: 'greek' | 'hebrew' =
    upper === 'G' || upper.startsWith('GR') || upper.startsWith('G') ? 'greek' : 'hebrew';
  const cached = strongsCache.get(lang);
  if (cached) return cached;
  const p = fetchPublicJson<Record<string, StrongsEntry>>(`data/strongs/${lang}.json`).catch(
    (err) => {
      strongsCache.delete(lang);
      throw err;
    },
  );
  strongsCache.set(lang, p);
  return p;
}

function loadStrongsShard(
  lang: 'greek' | 'hebrew',
  shardName: string,
): Promise<Record<string, StrongsEntry> | null> {
  const shardKey = `${lang}/${shardName}`;
  const cached = strongsShardCache.get(shardKey);
  if (cached) return cached;
  const p = fetch(`/data/strongs/${lang}/${shardName}.json`)
    .then(async (res) => {
      if (!res.ok) {
        strongsShardCache.delete(shardKey);
        return null;
      }
      return (await res.json()) as Record<string, StrongsEntry>;
    })
    .catch(() => {
      strongsShardCache.delete(shardKey);
      return null;
    });
  strongsShardCache.set(shardKey, p);
  return p;
}

export async function lookupStrongsEntry(code: string): Promise<StrongsEntry | null> {
  const clean = String(code || '').trim().toUpperCase();
  if (!/^[GH]\d+$/.test(clean)) return null;
  const prefix = clean[0] as 'G' | 'H';
  const lang: 'greek' | 'hebrew' = prefix === 'G' ? 'greek' : 'hebrew';
  const num = Number.parseInt(clean.slice(1), 10);
  const bucket = Math.floor(num / 500) * 500;
  const shardName = `${prefix}${String(bucket).padStart(4, '0')}`;

  const shard = await loadStrongsShard(lang, shardName);
  if (shard) {
    return shard[clean] ?? null;
  }

  const dict = await loadStrongsDictionary(lang);
  return dict[clean] ?? null;
}

export function loadBibleSearchIndex(): Promise<BibleSearchRecord[]> {
  if (!searchIndexPromise) {
    searchIndexPromise = fetchPublicJson<BibleSearchRecord[]>('data/bible/search-index.json').catch(
      (err) => {
        searchIndexPromise = null;
        throw err;
      },
    );
  }
  return searchIndexPromise;
}

export function getCachedBibleTeachingsIndex(): BibleTeachingsIndexFile | null {
  return teachingsIndexSnapshot;
}

export function loadBibleTeachingsIndex(): Promise<BibleTeachingsIndexFile> {
  if (!teachingsIndexPromise) {
    const hash = (bibleTeachingsMapJson as { hash?: string }).hash;
    const urlPath = hash
      ? `data/bible/teachings-index.json?v=${encodeURIComponent(hash)}`
      : 'data/bible/teachings-index.json';
    teachingsIndexPromise = fetchPublicJson<BibleTeachingsIndexFile>(urlPath)
      .then((data) => {
        teachingsIndexSnapshot = data;
        return data;
      })
      .catch((err) => {
        teachingsIndexPromise = null;
        throw err;
      });
  }
  return teachingsIndexPromise;
}
