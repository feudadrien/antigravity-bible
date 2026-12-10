#!/usr/bin/env node
/**
 * Compiles open-licensed biblical reference datasets into compact, offline-ready
 * Study Bible JSON indexes across all 66 books:
 *  - OpenBible.info Bible-Geocoding-Data (CC BY 4.0) -> public/data/bible/geo-index.json
 *  - Theographic Bible Metadata + Easton's (CC BY-SA 4.0 / PD) -> public/data/bible/people-index.json
 *  - Theographic Biblical Events (CC BY-SA 4.0) -> public/data/bible/timeline-index.json
 *  - Synchronous lightweight badge map -> src/data/extracted/bible-resources-map.json
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_BIBLE_DIR = path.join(ROOT, 'public', 'data', 'bible');
const EXTRACTED_DIR = path.join(ROOT, 'src', 'data', 'extracted');
const CACHE_DIR =
  process.env.BIBLE_OPEN_DATA_CACHE || path.join(ROOT, 'node_modules', '.cache', 'open-bible-data');

const SOURCES = {
  'ancient.jsonl':
    'https://raw.githubusercontent.com/openbibleinfo/Bible-Geocoding-Data/master/data/ancient.jsonl',
  'modern.jsonl':
    'https://raw.githubusercontent.com/openbibleinfo/Bible-Geocoding-Data/master/data/modern.jsonl',
  'people.json':
    'https://raw.githubusercontent.com/robertrouse/theographic-bible-metadata/master/json/people.json',
  'events.json':
    'https://raw.githubusercontent.com/robertrouse/theographic-bible-metadata/master/json/events.json',
  'theographic-verses.json':
    'https://raw.githubusercontent.com/robertrouse/theographic-bible-metadata/master/json/verses.json',
};

const OSIS_TO_BOOK = {
  Gen: { slug: 'genesis', name: 'Genesis', order: 1 },
  Exod: { slug: 'exodus', name: 'Exodus', order: 2 },
  Lev: { slug: 'leviticus', name: 'Leviticus', order: 3 },
  Num: { slug: 'numbers', name: 'Numbers', order: 4 },
  Deut: { slug: 'deuteronomy', name: 'Deuteronomy', order: 5 },
  Josh: { slug: 'joshua', name: 'Joshua', order: 6 },
  Judg: { slug: 'judges', name: 'Judges', order: 7 },
  Ruth: { slug: 'ruth', name: 'Ruth', order: 8 },
  '1Sam': { slug: '1-samuel', name: '1 Samuel', order: 9 },
  '2Sam': { slug: '2-samuel', name: '2 Samuel', order: 10 },
  '1Kgs': { slug: '1-kings', name: '1 Kings', order: 11 },
  '2Kgs': { slug: '2-kings', name: '2 Kings', order: 12 },
  '1Chr': { slug: '1-chronicles', name: '1 Chronicles', order: 13 },
  '2Chr': { slug: '2-chronicles', name: '2 Chronicles', order: 14 },
  Ezra: { slug: 'ezra', name: 'Ezra', order: 15 },
  Neh: { slug: 'nehemiah', name: 'Nehemiah', order: 16 },
  Esth: { slug: 'esther', name: 'Esther', order: 17 },
  Job: { slug: 'job', name: 'Job', order: 18 },
  Ps: { slug: 'psalms', name: 'Psalms', order: 19 },
  Prov: { slug: 'proverbs', name: 'Proverbs', order: 20 },
  Eccl: { slug: 'ecclesiastes', name: 'Ecclesiastes', order: 21 },
  Song: { slug: 'song-of-solomon', name: 'Song of Solomon', order: 22 },
  Isa: { slug: 'isaiah', name: 'Isaiah', order: 23 },
  Jer: { slug: 'jeremiah', name: 'Jeremiah', order: 24 },
  Lam: { slug: 'lamentations', name: 'Lamentations', order: 25 },
  Ezek: { slug: 'ezekiel', name: 'Ezekiel', order: 26 },
  Dan: { slug: 'daniel', name: 'Daniel', order: 27 },
  Hos: { slug: 'hosea', name: 'Hosea', order: 28 },
  Joel: { slug: 'joel', name: 'Joel', order: 29 },
  Amos: { slug: 'amos', name: 'Amos', order: 30 },
  Obad: { slug: 'obadiah', name: 'Obadiah', order: 31 },
  Jonah: { slug: 'jonah', name: 'Jonah', order: 32 },
  Mic: { slug: 'micah', name: 'Micah', order: 33 },
  Nah: { slug: 'nahum', name: 'Nahum', order: 34 },
  Hab: { slug: 'habakkuk', name: 'Habakkuk', order: 35 },
  Zeph: { slug: 'zephaniah', name: 'Zephaniah', order: 36 },
  Hag: { slug: 'haggai', name: 'Haggai', order: 37 },
  Zech: { slug: 'zechariah', name: 'Zechariah', order: 38 },
  Mal: { slug: 'malachi', name: 'Malachi', order: 39 },
  Matt: { slug: 'matthew', name: 'Matthew', order: 40 },
  Mark: { slug: 'mark', name: 'Mark', order: 41 },
  Luke: { slug: 'luke', name: 'Luke', order: 42 },
  John: { slug: 'john', name: 'John', order: 43 },
  Acts: { slug: 'acts', name: 'Acts', order: 44 },
  Rom: { slug: 'romans', name: 'Romans', order: 45 },
  '1Cor': { slug: '1-corinthians', name: '1 Corinthians', order: 46 },
  '2Cor': { slug: '2-corinthians', name: '2 Corinthians', order: 47 },
  Gal: { slug: 'galatians', name: 'Galatians', order: 48 },
  Eph: { slug: 'ephesians', name: 'Ephesians', order: 49 },
  Phil: { slug: 'philippians', name: 'Philippians', order: 50 },
  Col: { slug: 'colossians', name: 'Colossians', order: 51 },
  '1Thess': { slug: '1-thessalonians', name: '1 Thessalonians', order: 52 },
  '2Thess': { slug: '2-thessalonians', name: '2 Thessalonians', order: 53 },
  '1Tim': { slug: '1-timothy', name: '1 Timothy', order: 54 },
  '2Tim': { slug: '2-timothy', name: '2 Timothy', order: 55 },
  Titus: { slug: 'titus', name: 'Titus', order: 56 },
  Phlm: { slug: 'philemon', name: 'Philemon', order: 57 },
  Heb: { slug: 'hebrews', name: 'Hebrews', order: 58 },
  Jas: { slug: 'james', name: 'James', order: 59 },
  '1Pet': { slug: '1-peter', name: '1 Peter', order: 60 },
  '2Pet': { slug: '2-peter', name: '2 Peter', order: 61 },
  '1John': { slug: '1-john', name: '1 John', order: 62 },
  '2John': { slug: '2-john', name: '2 John', order: 63 },
  '3John': { slug: '3-john', name: '3 John', order: 64 },
  Jude: { slug: 'jude', name: 'Jude', order: 65 },
  Rev: { slug: 'revelation', name: 'Revelation', order: 66 },
};

function parseOsis(osis) {
  if (!osis || typeof osis !== 'string') return null;
  const parts = osis.trim().split('.');
  if (parts.length < 3) return null;
  const book = OSIS_TO_BOOK[parts[0]];
  const chapter = Number(parts[1]);
  const verse = Number(parts[2]);
  if (!book || !Number.isFinite(chapter) || !Number.isFinite(verse)) return null;
  return {
    bookSlug: book.slug,
    bookName: book.name,
    order: book.order,
    chapter,
    verse,
    chapterId: `${book.slug}-${chapter}`,
    verseKey: `${book.slug}-${chapter}:${verse}`,
    ref: `${book.name} ${chapter}:${verse}`,
    sortKey: book.order * 1_000_000 + chapter * 1_000 + verse,
  };
}

function shaShort(content) {
  return crypto.createHash('sha256').update(content).digest('hex').slice(0, 10);
}

function stripTags(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/<[^>]+>/g, '')
    .replace(/\uFFFD/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatBiblicalYear(raw) {
  if (raw == null || raw === '') return '';
  const num = Number(raw);
  if (!Number.isFinite(num)) return '';
  if (num < 0) return `c. ${Math.abs(Math.round(num))} BC`;
  if (num === 0) return 'c. 1 BC';
  return `c. AD ${Math.round(num)}`;
}

function classifyEra(yearNum, bookOrder) {
  if (Number.isFinite(yearNum)) {
    if (yearNum <= -2100) return 'Primeval History';
    if (yearNum <= -1600) return 'Patriarchs';
    if (yearNum <= -1400) return 'Exodus & Wilderness';
    if (yearNum <= -1050) return 'Conquest & Judges';
    if (yearNum <= -930) return 'United Monarchy';
    if (yearNum <= -586) return 'Divided Kingdom & Prophets';
    if (yearNum <= -400) return 'Exile & Restoration';
    if (yearNum < 0) return 'Intertestamental Era';
    if (yearNum <= 33) return 'Life & Ministry of Jesus';
    return 'Apostolic Church';
  }
  if (bookOrder >= 40 && bookOrder <= 43) return 'Life & Ministry of Jesus';
  if (bookOrder >= 44) return 'Apostolic Church';
  if (bookOrder >= 1 && bookOrder <= 5) return 'Torah & Exodus';
  if (bookOrder >= 6 && bookOrder <= 17) return 'Israel’s History';
  if (bookOrder >= 18 && bookOrder <= 22) return 'Wisdom & Poetry';
  return 'Prophetic Era';
}

function cleanEastonsBio(raw, name) {
  let txt = stripTags(raw);
  if (!txt) return '';
  // Normalize space-padded scripture citations like "(  Exodus 6:20  )"
  txt = txt
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
  // Many Easton's snippets start with lowercase continuation after the headword
  if (/^[a-z]/.test(txt) && name) {
    txt = `${name} — ${txt.charAt(0).toUpperCase()}${txt.slice(1)}`;
  }
  if (txt.length > 640) {
    const cut = txt.slice(0, 636);
    const lastPeriod = cut.lastIndexOf('. ');
    txt = lastPeriod > 340 ? cut.slice(0, lastPeriod + 1) : `${cut.trimEnd()}…`;
  }
  return txt;
}

async function ensureSources() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  for (const [filename, url] of Object.entries(SOURCES)) {
    const target = path.join(CACHE_DIR, filename);
    if (fs.existsSync(target) && fs.statSync(target).size > 100) {
      continue;
    }
    console.log(`Fetching ${filename} from ${url}...`);
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(target, buf);
  }
}

function buildGeoIndex() {
  const modernMap = new Map();
  const modernLines = fs
    .readFileSync(path.join(CACHE_DIR, 'modern.jsonl'), 'utf8')
    .split('\n')
    .filter(Boolean);

  for (const line of modernLines) {
    const m = JSON.parse(line);
    if (!m?.id || !m.lonlat) continue;
    const [lonStr, latStr] = String(m.lonlat).split(',');
    const lon = Number(lonStr);
    const lat = Number(latStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    modernMap.set(m.id, {
      id: m.id,
      name: m.friendly_id || m.names?.[0]?.name || '',
      type: m.type || m.class || 'place',
      lat: Number(lat.toFixed(4)),
      lon: Number(lon.toFixed(4)),
    });
  }

  const ancientLines = fs
    .readFileSync(path.join(CACHE_DIR, 'ancient.jsonl'), 'utf8')
    .split('\n')
    .filter(Boolean);

  const places = {};
  const byChapterSets = new Map();
  const byVerseSets = new Map();
  const bookSet = new Set();

  for (const line of ancientLines) {
    const a = JSON.parse(line);
    const extra =
      typeof a.extra === 'string'
        ? (() => {
            try {
              return JSON.parse(a.extra);
            } catch {
              return {};
            }
          })()
        : a.extra || {};

    const assocs = Array.isArray(extra.associations) ? extra.associations : [];
    let bestModern = null;
    let bestScore = -1;
    for (const assoc of assocs) {
      const candidate = modernMap.get(assoc.modern_id);
      const score = Number(assoc.score) || 0;
      if (candidate && score > bestScore) {
        bestModern = candidate;
        bestScore = score;
      }
    }

    // Fallback: look directly inside identifications[].resolutions
    if (!bestModern && Array.isArray(a.identifications)) {
      for (const ident of a.identifications) {
        const candidate = modernMap.get(ident.id);
        if (candidate) {
          bestModern = candidate;
          bestScore = 250;
          break;
        }
      }
    }
    if (!bestModern) continue;

    const rawOsises = Array.isArray(extra.osises)
      ? extra.osises
      : Array.isArray(a.verses)
        ? a.verses.map((v) => v.osis).filter(Boolean)
        : [];

    const parsedVerses = [];
    const seenKeys = new Set();
    for (const osis of rawOsises) {
      const p = parseOsis(osis);
      if (!p || seenKeys.has(p.verseKey)) continue;
      seenKeys.add(p.verseKey);
      parsedVerses.push(p);
    }
    if (parsedVerses.length === 0) continue;

    parsedVerses.sort((x, y) => x.sortKey - y.sortKey);

    const placeId = a.id;
    const cleanName = String(a.friendly_id || bestModern.name || '').replace(/\s+\d+$/, '').trim();
    const confidence =
      bestScore >= 600 ? 'High confidence' : bestScore >= 250 ? 'Likely site' : 'Scholarly candidate';
    const rawComment = stripTags(a.comment || '');
    const comment = rawComment.length > 260 ? `${rawComment.slice(0, 256).trimEnd()}…` : rawComment;

    places[placeId] = {
      id: placeId,
      name: cleanName || a.friendly_id,
      type: a.type || bestModern.type || 'settlement',
      lat: bestModern.lat,
      lon: bestModern.lon,
      modernName: bestModern.name && bestModern.name !== cleanName ? bestModern.name : undefined,
      confidence,
      comment: comment || undefined,
      verseCount: parsedVerses.length,
      sampleRefs: parsedVerses.slice(0, 8).map((v) => v.ref),
    };

    for (const pv of parsedVerses) {
      bookSet.add(pv.bookSlug);
      if (!byChapterSets.has(pv.chapterId)) byChapterSets.set(pv.chapterId, new Set());
      byChapterSets.get(pv.chapterId).add(placeId);
      if (!byVerseSets.has(pv.verseKey)) byVerseSets.set(pv.verseKey, new Set());
      byVerseSets.get(pv.verseKey).add(placeId);
    }
  }

  const byChapter = {};
  for (const [ch, set] of byChapterSets.entries()) {
    byChapter[ch] = [...set].sort((a, b) => (places[b]?.verseCount || 0) - (places[a]?.verseCount || 0));
  }
  const byVerse = {};
  for (const [vk, set] of byVerseSets.entries()) {
    byVerse[vk] = [...set];
  }

  const payload = {
    version: 1,
    hash: '',
    stats: {
      places: Object.keys(places).length,
      books: bookSet.size,
      chapters: Object.keys(byChapter).length,
      verses: Object.keys(byVerse).length,
    },
    places,
    byChapter,
    byVerse,
  };
  const bodyForHash = JSON.stringify({ ...payload, hash: 'pending' });
  payload.hash = shaShort(bodyForHash);
  return payload;
}

function buildPeopleAndTimelineIndexes() {
  const versesRaw = JSON.parse(
    fs.readFileSync(path.join(CACHE_DIR, 'theographic-verses.json'), 'utf8'),
  );
  const verseByRecId = new Map();
  for (const rec of versesRaw) {
    const osis = rec?.fields?.osisRef;
    const parsed = parseOsis(osis);
    if (parsed) {
      verseByRecId.set(rec.id, {
        ...parsed,
        yearNum: Number.isFinite(Number(rec.fields?.yearNum)) ? Number(rec.fields.yearNum) : null,
      });
    }
  }

  // 1. People Profiles
  const peopleRaw = JSON.parse(fs.readFileSync(path.join(CACHE_DIR, 'people.json'), 'utf8'));
  const recIdToSlug = new Map();
  const excludedSlugs = new Set(['god_1324']);

  for (const rec of peopleRaw) {
    const f = rec?.fields || {};
    const slug = String(f.slug || f.personLookup || rec.id).trim();
    if (!slug || excludedSlugs.has(slug)) continue;
    if (!f.name || !f.verseCount) continue;
    recIdToSlug.set(rec.id, slug);
  }

  const people = {};
  const byChapterSets = new Map();
  const byVerseSets = new Map();
  const peopleBookSet = new Set();

  for (const rec of peopleRaw) {
    const f = rec?.fields || {};
    const slug = recIdToSlug.get(rec.id);
    if (!slug) continue;

    const verseIds = Array.isArray(f.verses) ? f.verses : [];
    const parsedVerses = [];
    const seenV = new Set();
    for (const vid of verseIds) {
      const pv = verseByRecId.get(vid);
      if (!pv || seenV.has(pv.verseKey)) continue;
      seenV.add(pv.verseKey);
      parsedVerses.push(pv);
    }
    if (parsedVerses.length === 0) continue;
    parsedVerses.sort((a, b) => a.sortKey - b.sortKey);

    const anchor = parsedVerses[0];
    const birthYear = formatBiblicalYear(f.birthYear);
    const deathYear = formatBiblicalYear(f.deathYear);
    const refYear = Number.isFinite(Number(f.birthYear))
      ? Number(f.birthYear)
      : Number.isFinite(Number(f.minYear))
        ? Number(f.minYear)
        : anchor.yearNum;
    const era = classifyEra(refYear, anchor.order);

    const rawBio =
      (typeof f.dictionaryText === 'string' && f.dictionaryText) ||
      (Array.isArray(f.dictText) && f.dictText[0]) ||
      '';
    const bio =
      cleanEastonsBio(rawBio, f.name) ||
      `${f.displayTitle || f.name} appears in ${parsedVerses.length} KJV verse${parsedVerses.length === 1 ? '' : 's'}, first mentioned in ${anchor.ref}.`;

    const fatherId = Array.isArray(f.father) ? recIdToSlug.get(f.father[0]) : undefined;
    const motherId = Array.isArray(f.mother) ? recIdToSlug.get(f.mother[0]) : undefined;
    const spouseIds = (Array.isArray(f.partners) ? f.partners : [])
      .map((id) => recIdToSlug.get(id))
      .filter(Boolean);
    const childIds = (Array.isArray(f.children) ? f.children : [])
      .map((id) => recIdToSlug.get(id))
      .filter(Boolean)
      .slice(0, 12);

    people[slug] = {
      id: slug,
      name: String(f.name).trim(),
      title:
        f.displayTitle && f.displayTitle !== f.name ? String(f.displayTitle).trim() : undefined,
      gender: f.gender === 'Male' || f.gender === 'Female' ? f.gender : undefined,
      era,
      birthYear: birthYear || undefined,
      deathYear: deathYear || undefined,
      anchorRef: anchor.ref,
      anchorChapterId: anchor.chapterId,
      anchorVerse: anchor.verse,
      bio,
      fatherId,
      motherId,
      spouseIds: spouseIds.length > 0 ? spouseIds : undefined,
      childIds: childIds.length > 0 ? childIds : undefined,
      verseCount: parsedVerses.length,
      keyRefs: parsedVerses.slice(0, 8).map((v) => v.ref),
    };

    for (const pv of parsedVerses) {
      peopleBookSet.add(pv.bookSlug);
      if (!byChapterSets.has(pv.chapterId)) byChapterSets.set(pv.chapterId, new Set());
      byChapterSets.get(pv.chapterId).add(slug);
      if (!byVerseSets.has(pv.verseKey)) byVerseSets.set(pv.verseKey, new Set());
      byVerseSets.get(pv.verseKey).add(slug);
    }
  }

  // Sort A–Z by display name, then higher prominence (verseCount) first for duplicate names
  const order = Object.keys(people).sort((a, b) => {
    const cmp = people[a].name.localeCompare(people[b].name);
    if (cmp !== 0) return cmp;
    return people[b].verseCount - people[a].verseCount;
  });

  const peopleByChapter = {};
  for (const [ch, set] of byChapterSets.entries()) {
    peopleByChapter[ch] = [...set]
      .sort((a, b) => (people[b]?.verseCount || 0) - (people[a]?.verseCount || 0))
      .slice(0, 18);
  }
  const peopleByVerse = {};
  for (const [vk, set] of byVerseSets.entries()) {
    peopleByVerse[vk] = [...set]
      .sort((a, b) => (people[b]?.verseCount || 0) - (people[a]?.verseCount || 0))
      .slice(0, 8);
  }

  const peoplePayload = {
    version: 1,
    hash: '',
    stats: {
      people: order.length,
      books: peopleBookSet.size,
      chapters: Object.keys(peopleByChapter).length,
      verses: Object.keys(peopleByVerse).length,
    },
    order,
    people,
    byChapter: peopleByChapter,
    byVerse: peopleByVerse,
  };
  peoplePayload.hash = shaShort(JSON.stringify({ ...peoplePayload, hash: 'pending' }));

  // 2. Timeline Events
  const eventsRaw = JSON.parse(fs.readFileSync(path.join(CACHE_DIR, 'events.json'), 'utf8'));
  const events = [];
  const byBookSets = new Map();
  const byEventChapterSets = new Map();

  for (const rec of eventsRaw) {
    const f = rec?.fields || {};
    const title = stripTags(f.title || '');
    if (!title) continue;
    const verseIds = Array.isArray(f.verses) ? f.verses : [];
    const parsedVerses = [];
    const seenV = new Set();
    for (const vid of verseIds) {
      const pv = verseByRecId.get(vid);
      if (!pv || seenV.has(pv.verseKey)) continue;
      seenV.add(pv.verseKey);
      parsedVerses.push(pv);
    }
    if (parsedVerses.length === 0) continue;
    parsedVerses.sort((a, b) => a.sortKey - b.sortKey);

    const anchor = parsedVerses[0];
    const yearNum = Number.isFinite(Number(f.startDate)) ? Number(f.startDate) : null;
    const yearLabel = formatBiblicalYear(yearNum) || 'Biblical Era';
    const era = classifyEra(yearNum, anchor.order);
    const chapters = [...new Set(parsedVerses.map((v) => v.chapterId))];
    const books = [...new Set(parsedVerses.map((v) => v.bookSlug))];

    // Condense sample refs cleanly
    const refs = [];
    const seenChapters = new Set();
    for (const pv of parsedVerses) {
      if (refs.length >= 4) break;
      if (seenChapters.has(pv.chapterId)) continue;
      seenChapters.add(pv.chapterId);
      const sameCh = parsedVerses.filter((x) => x.chapterId === pv.chapterId);
      if (sameCh.length === 1) {
        refs.push(pv.ref);
      } else {
        refs.push(`${pv.bookName} ${pv.chapter}:${sameCh[0].verse}-${sameCh[sameCh.length - 1].verse}`);
      }
    }

    const id = `evt-${f.eventID || events.length + 1}`;
    events.push({
      id,
      title,
      year: yearNum,
      yearLabel,
      duration: f.duration ? String(f.duration) : undefined,
      era,
      anchorRef: anchor.ref,
      anchorChapterId: anchor.chapterId,
      anchorVerse: anchor.verse,
      refs,
      chapters,
    });

    for (const b of books) {
      if (!byBookSets.has(b)) byBookSets.set(b, new Set());
      byBookSets.get(b).add(id);
    }
    for (const ch of chapters) {
      if (!byEventChapterSets.has(ch)) byEventChapterSets.set(ch, new Set());
      byEventChapterSets.get(ch).add(id);
    }
  }

  events.sort((a, b) => {
    const ya = a.year ?? 9999;
    const yb = b.year ?? 9999;
    if (ya !== yb) return ya - yb;
    return a.id.localeCompare(b.id);
  });

  const byBook = {};
  for (const [b, set] of byBookSets.entries()) byBook[b] = [...set];
  const byEventChapter = {};
  for (const [ch, set] of byEventChapterSets.entries()) byEventChapter[ch] = [...set];

  const timelinePayload = {
    version: 1,
    hash: '',
    stats: {
      events: events.length,
      books: Object.keys(byBook).length,
      chapters: Object.keys(byEventChapter).length,
    },
    events,
    byBook,
    byChapter: byEventChapter,
  };
  timelinePayload.hash = shaShort(JSON.stringify({ ...timelinePayload, hash: 'pending' }));

  return { peoplePayload, timelinePayload };
}

async function main() {
  await ensureSources();
  fs.mkdirSync(PUBLIC_BIBLE_DIR, { recursive: true });
  fs.mkdirSync(EXTRACTED_DIR, { recursive: true });

  const geoPayload = buildGeoIndex();
  const { peoplePayload, timelinePayload } = buildPeopleAndTimelineIndexes();

  const geoPath = path.join(PUBLIC_BIBLE_DIR, 'geo-index.json');
  const peoplePath = path.join(PUBLIC_BIBLE_DIR, 'people-index.json');
  const timelinePath = path.join(PUBLIC_BIBLE_DIR, 'timeline-index.json');

  fs.writeFileSync(geoPath, JSON.stringify(geoPayload));
  fs.writeFileSync(peoplePath, JSON.stringify(peoplePayload));
  fs.writeFileSync(timelinePath, JSON.stringify(timelinePayload));

  // Build compact synchronous map for zero-latency chapter/verse visual badges
  const geoChapters = {};
  for (const [ch, ids] of Object.entries(geoPayload.byChapter)) {
    geoChapters[ch] = ids.length;
  }
  const geoVerses = {};
  for (const [vk, ids] of Object.entries(geoPayload.byVerse)) {
    geoVerses[vk] = ids.length;
  }
  const peopleChapters = {};
  for (const [ch, ids] of Object.entries(peoplePayload.byChapter)) {
    peopleChapters[ch] = ids.length;
  }
  const timelineChapters = {};
  for (const [ch, ids] of Object.entries(timelinePayload.byChapter)) {
    timelineChapters[ch] = ids.length;
  }

  const compactMap = {
    version: 1,
    hashes: {
      geo: geoPayload.hash,
      people: peoplePayload.hash,
      timeline: timelinePayload.hash,
    },
    stats: {
      places: geoPayload.stats.places,
      people: peoplePayload.stats.people,
      events: timelinePayload.stats.events,
      geoChapters: geoPayload.stats.chapters,
      peopleChapters: peoplePayload.stats.chapters,
      timelineChapters: timelinePayload.stats.chapters,
    },
    geoChapters,
    peopleChapters,
    timelineChapters,
  };

  const compactPath = path.join(EXTRACTED_DIR, 'bible-resources-map.json');
  fs.writeFileSync(compactPath, JSON.stringify(compactMap));

  const kb = (p) => `${(fs.statSync(p).size / 1024).toFixed(1)} KB`;
  console.log('Compiled Study Bible Open Reference Indexes:');
  console.log(
    `- Geo (OpenBible.info CC BY 4.0):     ${geoPayload.stats.places} places · ${geoPayload.stats.books} books · ${geoPayload.stats.chapters} chapters · ${geoPayload.stats.verses} verses (${kb(geoPath)})`,
  );
  console.log(
    `- People (Theographic CC BY-SA/PD):   ${peoplePayload.stats.people} profiles · ${peoplePayload.stats.books} books · ${peoplePayload.stats.chapters} chapters · ${peoplePayload.stats.verses} verses (${kb(peoplePath)})`,
  );
  console.log(
    `- Timeline (Theographic CC BY-SA):    ${timelinePayload.stats.events} events · ${timelinePayload.stats.books} books · ${timelinePayload.stats.chapters} chapters (${kb(timelinePath)})`,
  );
  console.log(`- Compact sync badge map:             ${kb(compactPath)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
