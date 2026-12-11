import type { BibleVerse } from '../data/types';

/**
 * Classic Pre-Recorded Human KJV Audio Resolver:
 * - Tier 1 (Automatic upgrade when Bible Brain API key is provided in Remote Config or Audio Settings):
 *   Faith Comes By Hearing Bible Brain v4 (4.dbt.io) — studio KJV dramatized/non-dramatized + exact verse timestamps.
 * - Tier 2 (Zero-key immediate default across all 66 books / 1,189 chapters):
 *   Verified CORS-enabled (`Access-Control-Allow-Origin: *`) Internet Archive KJV chapter MP3s
 *   (both Non-Dramatized `kjvaudionondrama` for layering cleanly with our adaptive music mixer,
 *   and Dramatized `kjvaudiodramatized1`), with WordProject mirror fallback and character-length-weighted
 *   verse scroll estimation.
 */

interface ClassicBookEntry {
  bookNum: number; // 1..66
  usfm: string; // e.g. GEN, PSA, JHN, REV
  testament: 'OT' | 'NT';
  archivePrefix: string; // e.g. A01, A19, B04
  archiveToken: string; // exact 12-char padded token verified against archive.org metadata
  threeDigitChapters?: boolean; // Psalms uses 3-digit zero-padding (`__001_`)
}

const CLASSIC_BOOKS: Record<string, ClassicBookEntry> = {
  genesis: { bookNum: 1, usfm: 'GEN', testament: 'OT', archivePrefix: 'A01', archiveToken: 'Genesis_____' },
  exodus: { bookNum: 2, usfm: 'EXO', testament: 'OT', archivePrefix: 'A02', archiveToken: 'Exodus______' },
  leviticus: { bookNum: 3, usfm: 'LEV', testament: 'OT', archivePrefix: 'A03', archiveToken: 'Leviticus___' },
  numbers: { bookNum: 4, usfm: 'NUM', testament: 'OT', archivePrefix: 'A04', archiveToken: 'Numbers_____' },
  deuteronomy: { bookNum: 5, usfm: 'DEU', testament: 'OT', archivePrefix: 'A05', archiveToken: 'Deuteronomy_' },
  joshua: { bookNum: 6, usfm: 'JOS', testament: 'OT', archivePrefix: 'A06', archiveToken: 'Joshua______' },
  judges: { bookNum: 7, usfm: 'JDG', testament: 'OT', archivePrefix: 'A07', archiveToken: 'Judges______' },
  ruth: { bookNum: 8, usfm: 'RUT', testament: 'OT', archivePrefix: 'A08', archiveToken: 'Ruth________' },
  '1-samuel': { bookNum: 9, usfm: '1SA', testament: 'OT', archivePrefix: 'A09', archiveToken: '1Samuel_____' },
  '2-samuel': { bookNum: 10, usfm: '2SA', testament: 'OT', archivePrefix: 'A10', archiveToken: '2Samuel_____' },
  '1-kings': { bookNum: 11, usfm: '1KI', testament: 'OT', archivePrefix: 'A11', archiveToken: '1Kings______' },
  '2-kings': { bookNum: 12, usfm: '2KI', testament: 'OT', archivePrefix: 'A12', archiveToken: '2Kings______' },
  '1-chronicles': { bookNum: 13, usfm: '1CH', testament: 'OT', archivePrefix: 'A13', archiveToken: '1Chronicles_' },
  '2-chronicles': { bookNum: 14, usfm: '2CH', testament: 'OT', archivePrefix: 'A14', archiveToken: '2Chronicles_' },
  ezra: { bookNum: 15, usfm: 'EZR', testament: 'OT', archivePrefix: 'A15', archiveToken: 'Ezra________' },
  nehemiah: { bookNum: 16, usfm: 'NEH', testament: 'OT', archivePrefix: 'A16', archiveToken: 'Nehemiah____' },
  esther: { bookNum: 17, usfm: 'EST', testament: 'OT', archivePrefix: 'A17', archiveToken: 'Esther______' },
  job: { bookNum: 18, usfm: 'JOB', testament: 'OT', archivePrefix: 'A18', archiveToken: 'Job_________' },
  psalms: {
    bookNum: 19,
    usfm: 'PSA',
    testament: 'OT',
    archivePrefix: 'A19',
    archiveToken: 'Psalms______',
    threeDigitChapters: true,
  },
  proverbs: { bookNum: 20, usfm: 'PRO', testament: 'OT', archivePrefix: 'A20', archiveToken: 'Proverbs____' },
  ecclesiastes: { bookNum: 21, usfm: 'ECC', testament: 'OT', archivePrefix: 'A21', archiveToken: 'Ecclesiastes' },
  'song-of-solomon': { bookNum: 22, usfm: 'SNG', testament: 'OT', archivePrefix: 'A22', archiveToken: 'SongofSongs_' },
  isaiah: { bookNum: 23, usfm: 'ISA', testament: 'OT', archivePrefix: 'A23', archiveToken: 'Isaiah______' },
  jeremiah: { bookNum: 24, usfm: 'JER', testament: 'OT', archivePrefix: 'A24', archiveToken: 'Jeremiah____' },
  lamentations: { bookNum: 25, usfm: 'LAM', testament: 'OT', archivePrefix: 'A25', archiveToken: 'Lamentations' },
  ezekiel: { bookNum: 26, usfm: 'EZK', testament: 'OT', archivePrefix: 'A26', archiveToken: 'Ezekiel_____' },
  daniel: { bookNum: 27, usfm: 'DAN', testament: 'OT', archivePrefix: 'A27', archiveToken: 'Daniel______' },
  hosea: { bookNum: 28, usfm: 'HOS', testament: 'OT', archivePrefix: 'A28', archiveToken: 'Hosea_______' },
  joel: { bookNum: 29, usfm: 'JOL', testament: 'OT', archivePrefix: 'A29', archiveToken: 'Joel________' },
  amos: { bookNum: 30, usfm: 'AMO', testament: 'OT', archivePrefix: 'A30', archiveToken: 'Amos________' },
  obadiah: { bookNum: 31, usfm: 'OBA', testament: 'OT', archivePrefix: 'A31', archiveToken: 'Obadiah_____' },
  jonah: { bookNum: 32, usfm: 'JON', testament: 'OT', archivePrefix: 'A32', archiveToken: 'Jonah_______' },
  micah: { bookNum: 33, usfm: 'MIC', testament: 'OT', archivePrefix: 'A33', archiveToken: 'Micah_______' },
  nahum: { bookNum: 34, usfm: 'NAM', testament: 'OT', archivePrefix: 'A34', archiveToken: 'Nahum_______' },
  habakkuk: { bookNum: 35, usfm: 'HAB', testament: 'OT', archivePrefix: 'A35', archiveToken: 'Habakkuk____' },
  zephaniah: { bookNum: 36, usfm: 'ZEP', testament: 'OT', archivePrefix: 'A36', archiveToken: 'Zephaniah___' },
  haggai: { bookNum: 37, usfm: 'HAG', testament: 'OT', archivePrefix: 'A37', archiveToken: 'Haggai______' },
  zechariah: { bookNum: 38, usfm: 'ZEC', testament: 'OT', archivePrefix: 'A38', archiveToken: 'Zechariah___' },
  malachi: { bookNum: 39, usfm: 'MAL', testament: 'OT', archivePrefix: 'A39', archiveToken: 'Malachi_____' },
  matthew: { bookNum: 40, usfm: 'MAT', testament: 'NT', archivePrefix: 'B01', archiveToken: 'Matthew_____' },
  mark: { bookNum: 41, usfm: 'MRK', testament: 'NT', archivePrefix: 'B02', archiveToken: 'Mark________' },
  luke: { bookNum: 42, usfm: 'LUK', testament: 'NT', archivePrefix: 'B03', archiveToken: 'Luke________' },
  john: { bookNum: 43, usfm: 'JHN', testament: 'NT', archivePrefix: 'B04', archiveToken: 'John________' },
  acts: { bookNum: 44, usfm: 'ACT', testament: 'NT', archivePrefix: 'B05', archiveToken: 'Acts________' },
  romans: { bookNum: 45, usfm: 'ROM', testament: 'NT', archivePrefix: 'B06', archiveToken: 'Romans______' },
  '1-corinthians': { bookNum: 46, usfm: '1CO', testament: 'NT', archivePrefix: 'B07', archiveToken: '1Corinthians' },
  '2-corinthians': { bookNum: 47, usfm: '2CO', testament: 'NT', archivePrefix: 'B08', archiveToken: '2Corinthians' },
  galatians: { bookNum: 48, usfm: 'GAL', testament: 'NT', archivePrefix: 'B09', archiveToken: 'Galatians___' },
  ephesians: { bookNum: 49, usfm: 'EPH', testament: 'NT', archivePrefix: 'B10', archiveToken: 'Ephesians___' },
  philippians: { bookNum: 50, usfm: 'PHP', testament: 'NT', archivePrefix: 'B11', archiveToken: 'Philippians_' },
  colossians: { bookNum: 51, usfm: 'COL', testament: 'NT', archivePrefix: 'B12', archiveToken: 'Colossians__' },
  '1-thessalonians': { bookNum: 52, usfm: '1TH', testament: 'NT', archivePrefix: 'B13', archiveToken: '1Thess______' },
  '2-thessalonians': { bookNum: 53, usfm: '2TH', testament: 'NT', archivePrefix: 'B14', archiveToken: '2Thess______' },
  '1-timothy': { bookNum: 54, usfm: '1TI', testament: 'NT', archivePrefix: 'B15', archiveToken: '1Timothy____' },
  '2-timothy': { bookNum: 55, usfm: '2TI', testament: 'NT', archivePrefix: 'B16', archiveToken: '2Timothy____' },
  titus: { bookNum: 56, usfm: 'TIT', testament: 'NT', archivePrefix: 'B17', archiveToken: 'Titus_______' },
  philemon: { bookNum: 57, usfm: 'PHM', testament: 'NT', archivePrefix: 'B18', archiveToken: 'Philemon____' },
  hebrews: { bookNum: 58, usfm: 'HEB', testament: 'NT', archivePrefix: 'B19', archiveToken: 'Hebrews_____' },
  james: { bookNum: 59, usfm: 'JAS', testament: 'NT', archivePrefix: 'B20', archiveToken: 'James_______' },
  '1-peter': { bookNum: 60, usfm: '1PE', testament: 'NT', archivePrefix: 'B21', archiveToken: '1Peter______' },
  '2-peter': { bookNum: 61, usfm: '2PE', testament: 'NT', archivePrefix: 'B22', archiveToken: '2Peter______' },
  '1-john': { bookNum: 62, usfm: '1JN', testament: 'NT', archivePrefix: 'B23', archiveToken: '1John_______' },
  '2-john': { bookNum: 63, usfm: '2JN', testament: 'NT', archivePrefix: 'B24', archiveToken: '2John_______' },
  '3-john': { bookNum: 64, usfm: '3JN', testament: 'NT', archivePrefix: 'B25', archiveToken: '3John_______' },
  jude: { bookNum: 65, usfm: 'JUD', testament: 'NT', archivePrefix: 'B26', archiveToken: 'Jude________' },
  revelation: { bookNum: 66, usfm: 'REV', testament: 'NT', archivePrefix: 'B27', archiveToken: 'Revelation__' },
};

export interface ClassicVerseTimestamp {
  verseNum: number;
  startSec: number;
}

export interface ResolvedClassicKjvTrack {
  provider: 'bible-brain' | 'public-domain';
  label: string;
  primaryUrl: string;
  fallbackUrls: string[];
  corsSafe: boolean;
  hasExactTimestamps: boolean;
  timestamps: ClassicVerseTimestamp[];
}

export function buildPublicDomainKjvUrls(
  bookSlug: string,
  chapter: number,
  dramatized = false,
): { primaryUrl: string; fallbackUrls: string[] } | null {
  const entry = CLASSIC_BOOKS[bookSlug.toLowerCase().trim()];
  if (!entry) return null;

  const chStr = entry.threeDigitChapters
    ? `__${String(chapter).padStart(3, '0')}_`
    : `___${String(chapter).padStart(2, '0')}_`;
  const testCode = entry.testament === 'OT' ? 'O' : 'N';
  const dramaDigit = dramatized ? '2' : '1';
  const altDigit = dramatized ? '1' : '2';

  const primaryItem = dramatized ? 'kjvaudiodramatized1' : 'kjvaudionondrama';
  const altItem = dramatized ? 'kjvaudionondrama' : 'kjvaudiodramatized1';

  const primaryFile = `${entry.archivePrefix}${chStr}${entry.archiveToken}ENGKJV${testCode}${dramaDigit}DA.mp3`;
  const altFile = `${entry.archivePrefix}${chStr}${entry.archiveToken}ENGKJV${testCode}${altDigit}DA.mp3`;

  return {
    primaryUrl: `https://archive.org/download/${primaryItem}/${primaryFile}`,
    fallbackUrls: [
      `https://archive.org/download/${altItem}/${altFile}`,
      `https://www.wordproaudio.net/bibles/app/audio/1/${entry.bookNum}/${chapter}.mp3`,
    ],
  };
}

const LOCAL_BIBLE_BRAIN_KEY_STORAGE = 'rcn_bible_brain_key_v1';

export function getLocalBibleBrainKey(): string {
  try {
    return localStorage.getItem(LOCAL_BIBLE_BRAIN_KEY_STORAGE)?.trim() || '';
  } catch {
    return '';
  }
}

export function setLocalBibleBrainKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) {
      localStorage.setItem(LOCAL_BIBLE_BRAIN_KEY_STORAGE, trimmed);
    } else {
      localStorage.removeItem(LOCAL_BIBLE_BRAIN_KEY_STORAGE);
    }
  } catch {
    // ignore storage errors
  }
}

export async function resolveClassicKjvAudioTrack(
  bookSlug: string,
  chapter: number,
  options?: {
    dramatized?: boolean;
    bibleBrainApiKey?: string;
  },
): Promise<ResolvedClassicKjvTrack | null> {
  const entry = CLASSIC_BOOKS[bookSlug.toLowerCase().trim()];
  if (!entry) return null;

  const dramatized = Boolean(options?.dramatized);
  const bbKey = options?.bibleBrainApiKey?.trim() || getLocalBibleBrainKey() || '';

  // Tier 1: Faith Comes By Hearing Bible Brain v4 API (exact studio KJV + verse timestamps)
  if (bbKey) {
    const testCode = entry.testament === 'OT' ? 'O' : 'N';
    const filesetId = `ENGKJV${testCode}${dramatized ? '2' : '1'}DA`;
    try {
      const audioRes = await fetch(
        `https://4.dbt.io/api/bibles/filesets/${filesetId}/${entry.usfm}/${chapter}?v=4&key=${encodeURIComponent(bbKey)}`,
        { referrerPolicy: 'no-referrer' },
      );
      if (audioRes.ok) {
        const audioJson = (await audioRes.json()) as {
          data?: { path?: string }[];
        };
        const mp3Url = audioJson?.data?.[0]?.path;
        if (mp3Url) {
          let timestamps: ClassicVerseTimestamp[] = [];
          try {
            const tsRes = await fetch(
              `https://4.dbt.io/api/timestamps/${filesetId}/${entry.usfm}/${chapter}?v=4&key=${encodeURIComponent(bbKey)}`,
              { referrerPolicy: 'no-referrer' },
            );
            if (tsRes.ok) {
              const tsJson = (await tsRes.json()) as {
                data?: { verse_start?: string | number; timestamp?: number }[];
              };
              timestamps = (tsJson?.data || [])
                .map((row) => ({
                  verseNum: Number(row.verse_start || 0),
                  startSec: Number(row.timestamp || 0),
                }))
                .filter((row) => row.verseNum >= 1 && Number.isFinite(row.startSec))
                .sort((a, b) => a.startSec - b.startSec);
            }
          } catch {
            // Timestamps optional; fall back to weighted estimation
          }

          const pdFallback = buildPublicDomainKjvUrls(bookSlug, chapter, dramatized);
          return {
            provider: 'bible-brain',
            label: dramatized ? 'Bible Brain Studio KJV (Dramatized)' : 'Bible Brain Studio KJV',
            primaryUrl: mp3Url,
            fallbackUrls: pdFallback ? [pdFallback.primaryUrl, ...pdFallback.fallbackUrls] : [],
            corsSafe: true,
            hasExactTimestamps: timestamps.length > 0,
            timestamps,
          };
        }
      }
    } catch {
      // Gracefully fall through to zero-key public-domain catalog
    }
  }

  // Tier 2: Zero-key Public-Domain Internet Archive KJV (1,189 chapters, CORS-enabled)
  const pd = buildPublicDomainKjvUrls(bookSlug, chapter, dramatized);
  if (!pd) return null;

  return {
    provider: 'public-domain',
    label: dramatized
      ? 'Classic KJV Human Audio (Dramatized)'
      : 'Classic KJV Human Audio (Clean Voice + Your Music)',
    primaryUrl: pd.primaryUrl,
    fallbackUrls: pd.fallbackUrls,
    corsSafe: true,
    hasExactTimestamps: false,
    timestamps: [],
  };
}

/**
 * Estimates which verse is currently being spoken in a chapter MP3 based on either exact
 * Bible Brain verse timestamps or character-length-weighted progress (accounting for a brief
 * ~2.2s chapter title announcement at the start of KJV recordings).
 */
export function resolveActiveVerseForTime(
  currentTimeSec: number,
  durationSec: number,
  verses: BibleVerse[],
  timestamps: ClassicVerseTimestamp[],
): number {
  if (verses.length === 0) return 1;
  if (timestamps.length > 0) {
    let active = timestamps[0].verseNum;
    for (const ts of timestamps) {
      if (currentTimeSec >= ts.startSec - 0.15) {
        active = ts.verseNum;
      } else {
        break;
      }
    }
    return active;
  }

  if (!Number.isFinite(durationSec) || durationSec <= 0) return verses[0].v;
  const introOffset = Math.min(2.2, durationSec * 0.06);
  const bodyDur = Math.max(1, durationSec - introOffset);
  const progress = Math.max(0, Math.min(1, (currentTimeSec - introOffset) / bodyDur));

  const totalChars = verses.reduce((acc, v) => acc + Math.max(20, v.text.length), 0);
  const targetChars = progress * totalChars;
  let running = 0;
  for (const v of verses) {
    running += Math.max(20, v.text.length);
    if (running >= targetChars) return v.v;
  }
  return verses[verses.length - 1].v;
}

/**
 * Maps a tapped verse back to a seek time in seconds (exact when Bible Brain timestamps exist,
 * otherwise weighted estimate).
 */
export function resolveSeekTimeForVerse(
  verseNum: number,
  durationSec: number,
  verses: BibleVerse[],
  timestamps: ClassicVerseTimestamp[],
): number {
  if (timestamps.length > 0) {
    const exact = timestamps.find((t) => t.verseNum === verseNum);
    if (exact) return Math.max(0, exact.startSec);
  }
  if (!Number.isFinite(durationSec) || durationSec <= 0 || verses.length === 0) return 0;
  const introOffset = Math.min(2.2, durationSec * 0.06);
  const bodyDur = Math.max(1, durationSec - introOffset);
  const totalChars = verses.reduce((acc, v) => acc + Math.max(20, v.text.length), 0);
  let before = 0;
  for (const v of verses) {
    if (v.v >= verseNum) break;
    before += Math.max(20, v.text.length);
  }
  return Math.max(0, introOffset + (before / totalChars) * bodyDur);
}

export function getClassicBooksCount(): number {
  return Object.keys(CLASSIC_BOOKS).length;
}
