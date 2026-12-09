import bibleBooksJson from './extracted/bible-books.json';
import type {
  BibleBookData,
  BibleBookMeta,
  BibleSearchRecord,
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
  '2 cor': '2-corinthians',
  '2 corinthians': '2-corinthians',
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
  '2 thess': '2-thessalonians',
  '2 thessalonians': '2-thessalonians',
  '1 tim': '1-timothy',
  '1 timothy': '1-timothy',
  '2 tim': '2-timothy',
  '2 timothy': '2-timothy',
  titus: 'titus',
  philem: 'philemon',
  philemon: 'philemon',
  heb: 'hebrews',
  hebrews: 'hebrews',
  jas: 'james',
  james: 'james',
  '1 pet': '1-peter',
  '1 peter': '1-peter',
  '2 pet': '2-peter',
  '2 peter': '2-peter',
  '1 jn': '1-john',
  '1 john': '1-john',
  '2 jn': '2-john',
  '2 john': '2-john',
  '3 jn': '3-john',
  '3 john': '3-john',
  jude: 'jude',
  rev: 'revelation',
  revelation: 'revelation',
};

export function findBook(input: string): BibleBookMeta | null {
  if (!input) return null;
  const norm = input.trim().toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
  const mappedSlug = BOOK_ALIASES[norm] ?? norm.replace(/\s+/g, '-');
  const direct = BOOK_BY_SLUG.get(mappedSlug);
  if (direct) return direct;
  return (
    BIBLE_BOOKS.find(
      (b) =>
        b.slug === norm ||
        b.name.toLowerCase() === norm ||
        b.name.toLowerCase().startsWith(norm),
    ) ?? null
  );
}

export function parseScriptureRef(
  rawInput: string | { ref?: string; chapterId?: string | null } | null | undefined,
): ParsedScriptureRef | null {
  if (!rawInput) return null;
  if (typeof rawInput === 'object') {
    return parseScriptureRef(rawInput.ref || rawInput.chapterId || '');
  }
  const text = String(rawInput).split(';')[0].trim();
  const match = text.match(
    /^([1-3]?\s*[A-Za-z]+(?:\s+of\s+[A-Za-z]+)?)\s+(\d+)(?::(\d+)(?:\s*[-–]\s*(\d+))?)?/,
  );
  if (match) {
    const book = findBook(match[1]);
    if (!book) return null;
    const chapter = Math.min(Math.max(1, Number(match[2])), book.chapters);
    const verseStart = match[3] ? Number(match[3]) : null;
    const verseEnd = match[4] ? Number(match[4]) : verseStart;
    return {
      bookSlug: book.slug,
      bookName: book.name,
      chapter,
      verseStart,
      verseEnd,
      ref: text,
    };
  }
  const slugMatch = text.match(/^([a-z0-9-]+)-(\d+)$/i);
  if (slugMatch) {
    const book = findBook(slugMatch[1].replace(/-/g, ' '));
    if (!book) return null;
    const chapter = Math.min(Math.max(1, Number(slugMatch[2])), book.chapters);
    return {
      bookSlug: book.slug,
      bookName: book.name,
      chapter,
      verseStart: null,
      verseEnd: null,
      ref: `${book.name} ${chapter}`,
    };
  }
  const bookOnly = findBook(text);
  if (bookOnly) {
    return {
      bookSlug: bookOnly.slug,
      bookName: bookOnly.name,
      chapter: 1,
      verseStart: null,
      verseEnd: null,
      ref: `${bookOnly.name} 1`,
    };
  }
  return null;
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
let searchIndexPromise: Promise<BibleSearchRecord[]> | null = null;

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

export async function lookupStrongsEntry(code: string): Promise<StrongsEntry | null> {
  const clean = String(code || '').trim().toUpperCase();
  if (!/^[GH]\d+$/.test(clean)) return null;
  const dict = await loadStrongsDictionary(clean);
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
