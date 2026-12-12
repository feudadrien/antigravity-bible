#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const EXTRACTED = path.join(ROOT, 'src', 'data', 'extracted');
const PUBLIC_BIBLE_DIR = path.join(ROOT, 'public', 'data', 'bible');
const PUBLIC_BOOKS_DIR = path.join(PUBLIC_BIBLE_DIR, 'books');

const BOOK_ALIASES = {
  gen: 'genesis', genesis: 'genesis',
  ex: 'exodus', exod: 'exodus', exodus: 'exodus',
  lev: 'leviticus', leviticus: 'leviticus',
  num: 'numbers', numbers: 'numbers',
  deut: 'deuteronomy', deutero: 'deuteronomy', deuteronomy: 'deuteronomy',
  josh: 'joshua', joshua: 'joshua',
  judg: 'judges', judges: 'judges',
  ruth: 'ruth',
  '1 sam': '1-samuel', '1 samuel': '1-samuel', '1sam': '1-samuel',
  '2 sam': '2-samuel', '2 samuel': '2-samuel', '2sam': '2-samuel',
  '1 kgs': '1-kings', '1 kings': '1-kings', '1ki': '1-kings',
  '2 kgs': '2-kings', '2 kings': '2-kings', '2ki': '2-kings',
  '1 chr': '1-chronicles', '1 chron': '1-chronicles', '1 chronicles': '1-chronicles',
  '2 chr': '2-chronicles', '2 chron': '2-chronicles', '2 chronicles': '2-chronicles',
  ezra: 'ezra', neh: 'nehemiah', nehemiah: 'nehemiah', est: 'esther', esther: 'esther',
  job: 'job', ps: 'psalms', psa: 'psalms', psalm: 'psalms', psalms: 'psalms',
  prov: 'proverbs', proverbs: 'proverbs', eccl: 'ecclesiastes', ecclesiastes: 'ecclesiastes',
  song: 'song-of-solomon', 'song of solomon': 'song-of-solomon', sos: 'song-of-solomon',
  isa: 'isaiah', isaiah: 'isaiah', jer: 'jeremiah', jeremiah: 'jeremiah',
  lam: 'lamentations', lamentations: 'lamentations',
  ezek: 'ezekiel', ezekiel: 'ezekiel', dan: 'daniel', daniel: 'daniel',
  hos: 'hosea', hosea: 'hosea', joel: 'joel', amos: 'amos',
  obad: 'obadiah', obadiah: 'obadiah', jonah: 'jonah', mic: 'micah', micah: 'micah',
  nah: 'nahum', nahum: 'nahum', hab: 'habakkuk', habakkuk: 'habakkuk',
  zeph: 'zephaniah', zephaniah: 'zephaniah', hag: 'haggai', haggai: 'haggai',
  zech: 'zechariah', zechariah: 'zechariah', mal: 'malachi', malachi: 'malachi',
  matt: 'matthew', mat: 'matthew', matthew: 'matthew',
  mark: 'mark', mk: 'mark', luke: 'luke', lk: 'luke', john: 'john', jn: 'john',
  acts: 'acts', rom: 'romans', romans: 'romans',
  '1 cor': '1-corinthians', '1 corinthians': '1-corinthians',
  '2 cor': '2-corinthians', '2 corinthians': '2-corinthians',
  gal: 'galatians', galatians: 'galatians',
  eph: 'ephesians', ephesians: 'ephesians',
  phil: 'philippians', philippians: 'philippians',
  col: 'colossians', colossians: 'colossians',
  '1 thess': '1-thessalonians', '1 thessalonians': '1-thessalonians',
  '2 thess': '2-thessalonians', '2 thessalonians': '2-thessalonians',
  '1 tim': '1-timothy', '1 timothy': '1-timothy',
  '2 tim': '2-timothy', '2 timothy': '2-timothy',
  titus: 'titus', philem: 'philemon', philemon: 'philemon',
  heb: 'hebrews', hebrews: 'hebrews', jas: 'james', james: 'james',
  '1 pet': '1-peter', '1 peter': '1-peter',
  '2 pet': '2-peter', '2 peter': '2-peter',
  '1 jn': '1-john', '1 john': '1-john',
  '2 jn': '2-john', '2 john': '2-john',
  '3 jn': '3-john', '3 john': '3-john',
  jude: 'jude', rev: 'revelation', revelation: 'revelation',
};

const SOURCE_PRIORITY = {
  curated: 1,
  moment: 2,
  devotion: 3,
  'expanded-lesson': 4,
  'core-lesson': 5,
  supplement: 6,
};

const SOURCE_LABELS = {
  curated: 'Curated Study Note',
  moment: 'Sermon Moment',
  devotion: 'Daily Devotion',
  'expanded-lesson': 'Expanded Lesson',
  'core-lesson': 'Core Track',
  supplement: 'Sermon Teaching',
};

const TEACHER_HONORIFICS = {
  'arome osayi': { teacher: 'Arome Osayi', teacherFull: 'Apostle Arome Osayi' },
  'gideon odoma': { teacher: 'Gideon Odoma', teacherFull: 'Apostle Gideon Odoma' },
  'daniel ogidi': { teacher: 'Daniel Ogidi', teacherFull: 'Apostle Daniel Ogidi' },
  'tolu agboola': { teacher: 'Tolu Agboola', teacherFull: 'Apostle Tolu Agboola' },
  'ezekiel oiganji': { teacher: 'Ezekiel Oiganji', teacherFull: 'Prophet Ezekiel Oiganji' },
  'kolawole balogun': { teacher: 'Kolawole Balogun', teacherFull: 'Pastor Kolawole Balogun' },
  'tony george audu': { teacher: 'Tony George Audu', teacherFull: 'Rev. Tony George Audu' },
};

function normalizeTeacher(rawTeacher, rawTeacherFull) {
  const cleaned = String(rawTeacher || rawTeacherFull || 'RCN Faculty')
    .replace(/^(Apostle|Prophet|Pastor|Rev\.?|Dr\.?|Minister)\s+/i, '')
    .replace(/\s*\(Core Track\)\s*$/i, '')
    .trim();
  const key = cleaned.toLowerCase();
  if (TEACHER_HONORIFICS[key]) return TEACHER_HONORIFICS[key];
  const full = String(rawTeacherFull || rawTeacher || cleaned)
    .replace(/\s*\(Core Track\)\s*$/i, '')
    .trim();
  return { teacher: cleaned || 'RCN Faculty', teacherFull: full || cleaned || 'RCN Faculty' };
}

function stripBracketRefs(text = '') {
  return String(text).replace(/\[\[([^\]]+)\]\]/g, '$1');
}

function parseDurationSeconds(durationStr = '') {
  const s = String(durationStr).toLowerCase();
  const h = s.match(/(\d+)\s*h/);
  const m = s.match(/(\d+)\s*m/);
  let total = 0;
  if (h) total += Number(h[1]) * 3600;
  if (m) total += Number(m[1]) * 60;
  return total > 0 ? total : 2700;
}

function parseSingleSegment(segment, bookBySlug) {
  const text = String(segment || '').trim();
  if (!text) return [];

  const match = text.match(
    /^([1-3]?\s*[A-Za-z]+(?:\s+of\s+[A-Za-z]+)?)\s+(\d+)(?::([\d,\s\-–—]+))?$/,
  );
  if (match) {
    const rawBook = match[1].trim().toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
    const slug = BOOK_ALIASES[rawBook];
    if (!slug) return [];
    const book = bookBySlug.get(slug);
    if (!book) return [];

    const rawNum = Number(match[2]);
    const verseSpec = match[3]?.trim();

    if (!verseSpec && book.chapters === 1 && rawNum > 1) {
      return [{ bookSlug: slug, bookName: book.name, chapter: 1, verseStart: rawNum, verseEnd: rawNum }];
    }
    if (rawNum < 1 || rawNum > book.chapters) return [];
    if (!verseSpec) {
      return [{ bookSlug: slug, bookName: book.name, chapter: rawNum, verseStart: null, verseEnd: null }];
    }

    const out = [];
    for (const part of verseSpec.split(',')) {
      const cleanPart = part.trim();
      if (!cleanPart) continue;
      const rangeMatch = cleanPart.match(/^(\d+)(?:\s*[-–—]\s*(\d+))?$/);
      if (!rangeMatch) continue;
      const vStart = Number(rangeMatch[1]);
      const vEnd = rangeMatch[2] ? Math.max(vStart, Number(rangeMatch[2])) : vStart;
      out.push({ bookSlug: slug, bookName: book.name, chapter: rawNum, verseStart: vStart, verseEnd: vEnd });
    }
    return out;
  }

  const prefixMatch = text.match(
    /^([1-3]?\s*[A-Za-z]+(?:\s+of\s+[A-Za-z]+)?)\s+(\d+)(?::(\d+)(?:\s*[-–—]\s*(\d+))?)?/,
  );
  if (prefixMatch) {
    const rawBook = prefixMatch[1].trim().toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
    const slug = BOOK_ALIASES[rawBook];
    if (!slug) return [];
    const book = bookBySlug.get(slug);
    if (!book) return [];
    const rawNum = Number(prefixMatch[2]);
    if (!prefixMatch[3] && book.chapters === 1 && rawNum > 1) {
      return [{ bookSlug: slug, bookName: book.name, chapter: 1, verseStart: rawNum, verseEnd: rawNum }];
    }
    if (rawNum < 1 || rawNum > book.chapters) return [];
    const vStart = prefixMatch[3] ? Number(prefixMatch[3]) : null;
    const vEnd = prefixMatch[4] ? Math.max(vStart ?? 1, Number(prefixMatch[4])) : vStart;
    return [{ bookSlug: slug, bookName: book.name, chapter: rawNum, verseStart: vStart, verseEnd: vEnd }];
  }

  return [];
}

function parseAllRefs(rawInput, bookBySlug) {
  if (!rawInput) return [];
  const results = [];
  for (const seg of String(rawInput).split(';')) {
    results.push(...parseSingleSegment(seg, bookBySlug));
  }
  return results;
}

function splitSentencesWithOffsets(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return [];
  const sentences = [];
  let start = 0;
  // Split after . ! ? followed by whitespace and a capital letter, quote, or [[
  const regex = /([.!?]["”’']?)\s+(?=[A-Z“"'\[]|\d)/g;
  let m;
  while ((m = regex.exec(text)) !== null) {
    const end = m.index + m[1].length;
    const chunk = text.slice(start, end);
    // Avoid splitting on common Bible abbreviations like "1 Cor." or "St."
    if (/(?:^|\s)(?:Gen|Ex|Exod|Lev|Num|Deut|Josh|Judg|Sam|Kgs|Chr|Chron|Neh|Est|Ps|Psa|Prov|Eccl|Isa|Jer|Lam|Ezek|Dan|Hos|Obad|Mic|Nah|Hab|Zeph|Hag|Zech|Mal|Matt|Mk|Lk|Jn|Rom|Cor|Gal|Eph|Phil|Col|Thess|Tim|Philem|Heb|Jas|Pet|Rev|St|Mr|Mrs|Dr|v|vv|cf)\.$/i.test(chunk)) {
      continue;
    }
    sentences.push({ start, end, text: chunk.trim() });
    start = m.index + m[0].length;
  }
  if (start < text.length) {
    sentences.push({ start, end: text.length, text: text.slice(start).trim() });
  }
  return sentences;
}

function extractContextAroundMatch(body, matchIndex) {
  const sentences = splitSentencesWithOffsets(body);
  if (sentences.length === 0) return stripBracketRefs(body).trim();

  let idx = sentences.findIndex((s) => matchIndex >= s.start && matchIndex < s.end);
  if (idx === -1) idx = sentences.findIndex((s) => matchIndex <= s.end);
  if (idx === -1) idx = 0;

  let excerpt = stripBracketRefs(sentences[idx].text);
  if (excerpt.length < 130 && idx + 1 < sentences.length) {
    const next = stripBracketRefs(sentences[idx + 1].text);
    if (excerpt.length + next.length + 1 <= 420) {
      excerpt = `${excerpt} ${next}`;
    }
  } else if (excerpt.length < 110 && idx > 0) {
    const prev = stripBracketRefs(sentences[idx - 1].text);
    if (prev.length + excerpt.length + 1 <= 420) {
      excerpt = `${prev} ${excerpt}`;
    }
  }

  return excerpt.replace(/\s+/g, ' ').trim();
}

function formatPassageLabel(chapter, verseStart, verseEnd) {
  if (verseStart == null) return 'Whole chapter';
  if (verseEnd != null && verseEnd > verseStart) return `${chapter}:${verseStart}-${verseEnd}`;
  return `${chapter}:${verseStart}`;
}

function rangesOverlap(aStart, aEnd, bStart, bEnd) {
  if (aStart == null && bStart == null) return true;
  if (aStart == null || bStart == null) return false;
  const ae = aEnd ?? aStart;
  const be = bEnd ?? bStart;
  return aStart <= be && bStart <= ae;
}

function makeFallbackTimestamps(sermon, sectionCount) {
  const totalSec = parseDurationSeconds(sermon.duration);
  const clipLen = totalSec <= 180 ? 35 : 55;
  const baseStart = 180;
  const maxStart = Math.max(baseStart + 360, totalSec - 240);
  const count = Math.max(3, sectionCount);
  const points = [];
  for (let i = 0; i < count; i++) {
    const ratio = count === 1 ? 0 : i / (count - 1);
    const sec = Math.round(baseStart + (maxStart - baseStart) * ratio);
    points.push({ seconds: sec, clipEnd: sec + clipLen });
  }
  return points;
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, 'utf8'));
}

async function main() {
  const [
    bibleBooks,
    curatedBibleTeachings,
    coreLessonsRaw,
    expandedLessonsRaw,
    somLessonsRaw,
    momentsByVideo,
    devotions,
    paths,
    som,
  ] = await Promise.all([
    readJson(path.join(EXTRACTED, 'bible-books.json')),
    readJson(path.join(EXTRACTED, 'bible-teachings.json')),
    readJson(path.join(EXTRACTED, 'core-lessons.json')),
    readJson(path.join(EXTRACTED, 'expanded-lessons.json')),
    readJson(path.join(EXTRACTED, 'som-lessons.json')),
    readJson(path.join(EXTRACTED, 'moments.json')),
    readJson(path.join(EXTRACTED, 'devotions.json')),
    readJson(path.join(EXTRACTED, 'paths.json')),
    readJson(path.join(EXTRACTED, 'som-2026.json')),
  ]);
  const expandedLessons = [...expandedLessonsRaw, ...somLessonsRaw];

  const bookBySlug = new Map(bibleBooks.map((b) => [b.slug, b]));

  // Load actual KJV max verse count for every chapter across all 66 books
  const maxVerseByChapter = new Map();
  await Promise.all(
    bibleBooks.map(async (b) => {
      const bookJson = await readJson(path.join(PUBLIC_BOOKS_DIR, `${b.slug}.json`));
      for (const [chStr, verses] of Object.entries(bookJson.chapters || {})) {
        const maxV = verses.reduce((acc, v) => Math.max(acc, Number(v.v) || 0), 0);
        maxVerseByChapter.set(`${b.slug}-${chStr}`, maxV);
      }
    }),
  );

  // Build videoId -> sermon metadata lookup
  const sermonByVideo = new Map();
  for (const p of paths) {
    for (const s of p.supplements || []) {
      if (!sermonByVideo.has(s.videoId)) {
        sermonByVideo.set(s.videoId, {
          ...normalizeTeacher(s.teacher, s.teacherFull),
          title: s.title,
          lessonId: s.lessonId ?? undefined,
          pathId: p.id,
          duration: s.duration,
          groupLabel: p.title,
        });
      }
    }
  }
  for (const m of som.modules || []) {
    if (!sermonByVideo.has(m.videoId)) {
      sermonByVideo.set(m.videoId, {
        ...normalizeTeacher(m.teacher, m.teacherFull),
        title: m.title,
        lessonId: m.lessonId ?? undefined,
        pathId: 'som-2026',
        duration: m.duration,
        groupLabel: 'School of Ministry 2026',
      });
    }
  }
  for (const d of som.days || []) {
    for (const st of d.streams || []) {
      if (!sermonByVideo.has(st.videoId)) {
        sermonByVideo.set(st.videoId, {
          ...normalizeTeacher(st.teacher, st.teacher),
          title: `${d.title} — ${st.label}`,
          lessonId: d.lessonId ?? undefined,
          pathId: 'som-2026',
          duration: st.duration,
          groupLabel: `SOM 2026 · ${d.date}`,
        });
      }
    }
  }
  const lessonPathMap = new Map();
  for (const p of paths) {
    for (const cl of p.coreLessons || []) lessonPathMap.set(cl.id, p.id);
  }
  for (const l of expandedLessons) {
    lessonPathMap.set(l.id, l.pathId);
    if (l.videoId && !sermonByVideo.has(l.videoId)) {
      sermonByVideo.set(l.videoId, {
        ...normalizeTeacher(l.teacher, l.teacherFull),
        title: l.title,
        lessonId: l.id,
        pathId: l.pathId,
        duration: l.duration,
        groupLabel: l.parentLabel,
      });
    } else if (l.videoId && sermonByVideo.has(l.videoId) && !sermonByVideo.get(l.videoId).lessonId) {
      sermonByVideo.get(l.videoId).lessonId = l.id;
    }
  }

  const chapterPassages = new Map();
  const warnings = [];
  let seq = 0;

  function validateAndNormalizeRange(bookSlug, chapter, verseStart, verseEnd, originDesc) {
    const chapterId = `${bookSlug}-${chapter}`;
    const maxV = maxVerseByChapter.get(chapterId);
    if (!maxV) {
      warnings.push(`Unknown chapter ${chapterId} from ${originDesc}`);
      return null;
    }
    if (verseStart == null) {
      return { chapterId, verseStart: null, verseEnd: null };
    }
    if (verseStart < 1 || verseStart > maxV) {
      warnings.push(`Out-of-bounds verse ${chapterId}:${verseStart} (max ${maxV}) from ${originDesc}`);
      return null;
    }
    let safeEnd = verseEnd ?? verseStart;
    if (safeEnd < verseStart) safeEnd = verseStart;
    if (safeEnd > maxV) {
      warnings.push(`Clamped range ${chapterId}:${verseStart}-${safeEnd} -> ${maxV} from ${originDesc}`);
      safeEnd = maxV;
    }
    return { chapterId, verseStart, verseEnd: safeEnd };
  }

  function addPassage(entry) {
    const list = chapterPassages.get(entry.chapterId) ?? [];
    const cleaned = {
      ...entry,
      summary: String(entry.summary || '').replace(/\s+/g, ' ').trim(),
      themes: entry.themes ? [...new Set(entry.themes.filter(Boolean))] : undefined,
    };
    if (!cleaned.summary) return;
    list.push(cleaned);
    chapterPassages.set(entry.chapterId, list);
  }

  // ---------------------------------------------------------
  // SOURCE 1: Hand-curated bible-teachings.json (Priority 1)
  // ---------------------------------------------------------
  for (const [chapterId, chData] of Object.entries(curatedBibleTeachings)) {
    const lastDash = chapterId.lastIndexOf('-');
    const bookSlug = chapterId.slice(0, lastDash);
    const chNum = Number(chapterId.slice(lastDash + 1));
    for (const [vStr, entries] of Object.entries(chData.verses || {})) {
      const vNum = Number(vStr);
      const norm = validateAndNormalizeRange(bookSlug, chNum, vNum, vNum, `curated:${chapterId}:${vStr}`);
      if (!norm) continue;
      for (const e of entries) {
        const who = normalizeTeacher(e.teacher);
        addPassage({
          id: `curated-${chapterId}-${vNum}-${++seq}`,
          chapterId: norm.chapterId,
          verseStart: norm.verseStart,
          verseEnd: norm.verseEnd,
          label: formatPassageLabel(chNum, norm.verseStart, norm.verseEnd),
          sourceKind: 'curated',
          sourceLabel: SOURCE_LABELS.curated,
          teacher: who.teacher,
          teacherFull: who.teacherFull,
          title: e.title,
          summary: e.summary,
          videoId: e.videoId || undefined,
          startSeconds: Number.isFinite(e.startSeconds) ? e.startSeconds : undefined,
          clipEnd: Number.isFinite(e.clipEnd) ? e.clipEnd : undefined,
          lessonId: e.lessonId || undefined,
          pathId: e.lessonId ? lessonPathMap.get(e.lessonId) : undefined,
          themes: e.themes,
        });
      }
    }
  }

  // ---------------------------------------------------------
  // SOURCE 2: Curated Sermon Moments (Priority 2)
  // ---------------------------------------------------------
  for (const [videoId, moments] of Object.entries(momentsByVideo)) {
    const meta = sermonByVideo.get(videoId) || {
      teacher: 'RCN Faculty',
      teacherFull: 'RCN Faculty',
      title: 'RCN Teaching',
    };
    for (const m of moments) {
      for (const rawRef of m.scriptures || []) {
        const parsedList = parseAllRefs(rawRef, bookBySlug);
        for (const p of parsedList) {
          const norm = validateAndNormalizeRange(
            p.bookSlug,
            p.chapter,
            p.verseStart,
            p.verseEnd,
            `moment:${m.id}:${rawRef}`,
          );
          if (!norm) continue;
          addPassage({
            id: `moment-${m.id}-${norm.chapterId}-${norm.verseStart ?? 'ch'}-${norm.verseEnd ?? 'ch'}`,
            chapterId: norm.chapterId,
            verseStart: norm.verseStart,
            verseEnd: norm.verseEnd,
            label: formatPassageLabel(p.chapter, norm.verseStart, norm.verseEnd),
            sourceKind: 'moment',
            sourceLabel: SOURCE_LABELS.moment,
            teacher: meta.teacher,
            teacherFull: meta.teacherFull,
            title: m.title,
            summary: m.summary,
            videoId,
            startSeconds: m.seconds,
            clipEnd: m.clipEnd,
            lessonId: meta.lessonId,
            pathId: meta.pathId,
            themes: m.themes,
          });
        }
      }
    }
  }

  // ---------------------------------------------------------
  // SOURCE 3: Daily Devotions (Priority 3)
  // ---------------------------------------------------------
  for (const d of devotions) {
    const parsedList = parseAllRefs(d.scriptureRef, bookBySlug);
    const who = normalizeTeacher(d.clip?.teacher);
    const devotionSummary = [d.hook, d.paragraphs?.[0]].filter(Boolean).join(' ');
    for (const p of parsedList) {
      const norm = validateAndNormalizeRange(
        p.bookSlug,
        p.chapter,
        p.verseStart,
        p.verseEnd,
        `devotion:${d.title}:${d.scriptureRef}`,
      );
      if (!norm) continue;
      addPassage({
        id: `devotion-day${d.dayIndex}-${norm.chapterId}-${norm.verseStart ?? 'ch'}-${norm.verseEnd ?? 'ch'}`,
        chapterId: norm.chapterId,
        verseStart: norm.verseStart,
        verseEnd: norm.verseEnd,
        label: formatPassageLabel(p.chapter, norm.verseStart, norm.verseEnd),
        sourceKind: 'devotion',
        sourceLabel: SOURCE_LABELS.devotion,
        teacher: who.teacher,
        teacherFull: who.teacherFull,
        title: `${d.dayLabel} Devotion: ${d.title}`,
        summary: devotionSummary,
        quote: d.clip?.quote || undefined,
        videoId: d.clip?.videoId || undefined,
        startSeconds: Number.isFinite(d.clip?.startSeconds) ? d.clip.startSeconds : undefined,
        clipEnd: Number.isFinite(d.clip?.startSeconds) ? d.clip.startSeconds + 55 : undefined,
        lessonId: d.deepLessonId || undefined,
        pathId: d.deepLessonId ? lessonPathMap.get(d.deepLessonId) : undefined,
      });
    }
  }

  // ---------------------------------------------------------
  // SOURCE 4: Expanded Video Lessons (Priority 4)
  // ---------------------------------------------------------
  for (const l of expandedLessons) {
    const who = normalizeTeacher(l.teacher, l.teacherFull);
    const seenInlineKeys = new Set();

    // 4a. Inline [[Ref]] citations in learnSections
    for (const sec of l.learnSections || []) {
      const body = String(sec.body || '');
      for (const m of body.matchAll(/\[\[([^\]]+)\]\]/g)) {
        const rawRef = m[1].trim();
        const excerpt = extractContextAroundMatch(body, m.index ?? 0);
        for (const p of parseAllRefs(rawRef, bookBySlug)) {
          const norm = validateAndNormalizeRange(
            p.bookSlug,
            p.chapter,
            p.verseStart,
            p.verseEnd,
            `expanded-inline:${l.id}:${rawRef}`,
          );
          if (!norm) continue;
          const key = `${norm.chapterId}:${norm.verseStart ?? 'ch'}:${norm.verseEnd ?? 'ch'}`;
          seenInlineKeys.add(key);
          addPassage({
            id: `expanded-${l.id}-${norm.chapterId}-${norm.verseStart ?? 'ch'}-${norm.verseEnd ?? 'ch'}-${++seq}`,
            chapterId: norm.chapterId,
            verseStart: norm.verseStart,
            verseEnd: norm.verseEnd,
            label: formatPassageLabel(p.chapter, norm.verseStart, norm.verseEnd),
            sourceKind: 'expanded-lesson',
            sourceLabel: SOURCE_LABELS['expanded-lesson'],
            teacher: who.teacher,
            teacherFull: who.teacherFull,
            title: `${l.title} — ${sec.heading.replace(/^\d+\.\s*/, '')}`,
            summary: excerpt,
            videoId: l.videoId || undefined,
            startSeconds: Number.isFinite(sec.seconds) ? sec.seconds : l.defaultStart,
            clipEnd: Number.isFinite(sec.clipEnd) ? sec.clipEnd : (sec.seconds ?? l.defaultStart ?? 0) + 55,
            lessonId: l.id,
            pathId: l.pathId,
          });
        }
      }
    }

    // 4b. Lesson metadata scriptures (if not already captured inline)
    for (const s of l.scriptures || []) {
      for (const p of parseAllRefs(s.ref, bookBySlug)) {
        const norm = validateAndNormalizeRange(
          p.bookSlug,
          p.chapter,
          p.verseStart,
          p.verseEnd,
          `expanded-meta:${l.id}:${s.ref}`,
        );
        if (!norm) continue;
        const key = `${norm.chapterId}:${norm.verseStart ?? 'ch'}:${norm.verseEnd ?? 'ch'}`;
        if (seenInlineKeys.has(key)) continue;
        addPassage({
          id: `expanded-meta-${l.id}-${norm.chapterId}-${norm.verseStart ?? 'ch'}-${norm.verseEnd ?? 'ch'}`,
          chapterId: norm.chapterId,
          verseStart: norm.verseStart,
          verseEnd: norm.verseEnd,
          label: formatPassageLabel(p.chapter, norm.verseStart, norm.verseEnd),
          sourceKind: 'expanded-lesson',
          sourceLabel: SOURCE_LABELS['expanded-lesson'],
          teacher: who.teacher,
          teacherFull: who.teacherFull,
          title: l.title,
          summary: stripBracketRefs(l.keyIdea),
          quote: l.quoteCards?.[0]?.quote || undefined,
          videoId: l.videoId || undefined,
          startSeconds: l.defaultStart ?? 0,
          clipEnd: l.clipEnd ?? (l.defaultStart ?? 0) + 55,
          lessonId: l.id,
          pathId: l.pathId,
          _isMetaFallback: true,
        });
      }
    }
  }

  // ---------------------------------------------------------
  // SOURCE 5: Apostle Arome Osayi Core Track Lessons (Priority 5)
  // ---------------------------------------------------------
  const arome = normalizeTeacher('Arome Osayi', 'Apostle Arome Osayi');

  for (const pathObj of paths) {
    const coreList = pathObj.coreLessons || [];
    for (let idx = 0; idx < coreList.length; idx++) {
      const refItem = coreList[idx];
      const raw = coreLessonsRaw[refItem.id];
      if (!raw) continue;

      const companion =
        pathObj.supplements?.[idx % pathObj.supplements.length] || pathObj.supplements?.[0];
      const curatedCompMoments = companion ? momentsByVideo[companion.videoId] : null;
      const compMoments =
        curatedCompMoments && curatedCompMoments.length >= 4
          ? curatedCompMoments
          : companion
            ? makeFallbackTimestamps(companion, (raw.sections || []).length)
            : [];

      const seenLessonChapterRanges = [];
      const primaryRefStrings = new Set(
        parseAllRefs(refItem.ref, bookBySlug).map(
          (p) => `${p.bookSlug}-${p.chapter}:${p.verseStart ?? 'ch'}:${p.verseEnd ?? 'ch'}`,
        ),
      );

      // 5a. Inline [[Ref]] doctrinal excerpts from each section body
      const sections = raw.sections || [];
      for (let sIdx = 0; sIdx < sections.length; sIdx++) {
        const sec = sections[sIdx];
        const body = String(sec.body || '');
        const pickedMoment = compMoments[sIdx % Math.max(1, compMoments.length)];
        const startSec = Number.isFinite(sec.seconds)
          ? sec.seconds
          : pickedMoment?.seconds ?? raw.clipStart ?? 180;
        const endSec = Number.isFinite(sec.clipEnd)
          ? sec.clipEnd
          : pickedMoment?.clipEnd ?? startSec + 55;

        for (const m of body.matchAll(/\[\[([^\]]+)\]\]/g)) {
          const rawRef = m[1].trim();
          const excerpt = extractContextAroundMatch(body, m.index ?? 0);
          for (const p of parseAllRefs(rawRef, bookBySlug)) {
            const norm = validateAndNormalizeRange(
              p.bookSlug,
              p.chapter,
              p.verseStart,
              p.verseEnd,
              `core-inline:${refItem.id}:${rawRef}`,
            );
            if (!norm) continue;
            seenLessonChapterRanges.push(norm);
            const rKey = `${norm.chapterId}:${norm.verseStart ?? 'ch'}:${norm.verseEnd ?? 'ch'}`;
            addPassage({
              id: `core-${refItem.id}-${norm.chapterId}-${norm.verseStart ?? 'ch'}-${norm.verseEnd ?? 'ch'}-${++seq}`,
              chapterId: norm.chapterId,
              verseStart: norm.verseStart,
              verseEnd: norm.verseEnd,
              label: formatPassageLabel(p.chapter, norm.verseStart, norm.verseEnd),
              sourceKind: 'core-lesson',
              sourceLabel: SOURCE_LABELS['core-lesson'],
              teacher: arome.teacher,
              teacherFull: arome.teacherFull,
              title: `${refItem.title} — ${sec.heading}`,
              summary: excerpt,
              quote: primaryRefStrings.has(rKey) && raw.quote ? raw.quote : undefined,
              videoId: companion?.videoId || undefined,
              startSeconds: startSec,
              clipEnd: endSec,
              isCompanionClip: Boolean(companion?.videoId),
              companionTeacher: companion ? normalizeTeacher(companion.teacher, companion.teacherFull).teacherFull : undefined,
              companionTitle: companion?.title || undefined,
              lessonId: refItem.id,
              pathId: pathObj.id,
              themes: [pathObj.title],
            });
          }
        }
      }

      // 5b. Core Lesson metadata scriptures & primary ref (only if not already fully covered inline for this lesson)
      const metaRefs = [
        ...(raw.scriptures || []).map((s) => s.ref),
        refItem.ref,
      ].filter(Boolean);
      const baseStart = Number.isFinite(raw.clipStart) ? raw.clipStart : 180;
      const baseEnd = Number.isFinite(raw.clipEnd) && raw.clipEnd > baseStart ? raw.clipEnd : baseStart + 55;

      for (const rawRef of metaRefs) {
        for (const p of parseAllRefs(rawRef, bookBySlug)) {
          const norm = validateAndNormalizeRange(
            p.bookSlug,
            p.chapter,
            p.verseStart,
            p.verseEnd,
            `core-meta:${refItem.id}:${rawRef}`,
          );
          if (!norm) continue;
          const alreadyCovered = seenLessonChapterRanges.some((r) => {
            if (r.chapterId !== norm.chapterId) return false;
            if (r.verseStart == null && norm.verseStart == null) return true;
            if (r.verseStart == null || norm.verseStart == null) return false;
            return r.verseStart <= norm.verseStart && (r.verseEnd ?? r.verseStart) >= (norm.verseEnd ?? norm.verseStart);
          });
          if (alreadyCovered) continue;
          seenLessonChapterRanges.push(norm);
          addPassage({
            id: `core-meta-${refItem.id}-${norm.chapterId}-${norm.verseStart ?? 'ch'}-${norm.verseEnd ?? 'ch'}-${++seq}`,
            chapterId: norm.chapterId,
            verseStart: norm.verseStart,
            verseEnd: norm.verseEnd,
            label: formatPassageLabel(p.chapter, norm.verseStart, norm.verseEnd),
            sourceKind: 'core-lesson',
            sourceLabel: SOURCE_LABELS['core-lesson'],
            teacher: arome.teacher,
            teacherFull: arome.teacherFull,
            title: `${refItem.num}. ${refItem.title}`,
            summary: stripBracketRefs(raw.keyIdea),
            quote: raw.quote || undefined,
            videoId: companion?.videoId || undefined,
            startSeconds: baseStart,
            clipEnd: baseEnd,
            isCompanionClip: Boolean(companion?.videoId),
            companionTeacher: companion ? normalizeTeacher(companion.teacher, companion.teacherFull).teacherFull : undefined,
            companionTitle: companion?.title || undefined,
            lessonId: refItem.id,
            pathId: pathObj.id,
            themes: [pathObj.title],
          });
        }
      }
    }
  }

  // ---------------------------------------------------------
  // SOURCE 6: Path Supplements & SOM Modules (Priority 6)
  // ---------------------------------------------------------
  const supplementSources = [
    ...paths.flatMap((p) =>
      (p.supplements || []).map((s) => ({
        ...s,
        pathId: p.id,
        theme: p.title,
      })),
    ),
    ...(som.modules || []).map((m) => ({
      ...m,
      pathId: 'som-2026',
      theme: 'School of Ministry 2026',
    })),
  ];

  for (const sup of supplementSources) {
    const who = normalizeTeacher(sup.teacher, sup.teacherFull);
    for (const p of parseAllRefs(sup.scripture, bookBySlug)) {
      const norm = validateAndNormalizeRange(
        p.bookSlug,
        p.chapter,
        p.verseStart,
        p.verseEnd,
        `supplement:${sup.id}:${sup.scripture}`,
      );
      if (!norm) continue;
      addPassage({
        id: `supp-${sup.id}-${norm.chapterId}-${norm.verseStart ?? 'ch'}-${norm.verseEnd ?? 'ch'}`,
        chapterId: norm.chapterId,
        verseStart: norm.verseStart,
        verseEnd: norm.verseEnd,
        label: formatPassageLabel(p.chapter, norm.verseStart, norm.verseEnd),
        sourceKind: 'supplement',
        sourceLabel: SOURCE_LABELS.supplement,
        teacher: who.teacher,
        teacherFull: who.teacherFull,
        title: sup.title,
        summary: sup.summary,
        videoId: sup.videoId || undefined,
        startSeconds: 0,
        clipEnd: 55,
        lessonId: sup.lessonId || undefined,
        pathId: sup.pathId,
        themes: [sup.theme],
      });
    }
  }

  // ---------------------------------------------------------
  // DEDUPLICATION, SORTING & CHAPTER SUMMARY SYNTHESIS
  // ---------------------------------------------------------
  const bookOrder = new Map(bibleBooks.map((b, i) => [b.slug, i]));
  const sortedChapterIds = [...chapterPassages.keys()].sort((a, b) => {
    const aDash = a.lastIndexOf('-');
    const bDash = b.lastIndexOf('-');
    const aSlug = a.slice(0, aDash);
    const bSlug = b.slice(0, bDash);
    const aBookIdx = bookOrder.get(aSlug) ?? 999;
    const bBookIdx = bookOrder.get(bSlug) ?? 999;
    if (aBookIdx !== bBookIdx) return aBookIdx - bBookIdx;
    return Number(a.slice(aDash + 1)) - Number(b.slice(bDash + 1));
  });

  const finalChapters = {};
  const compactBooks = {};
  const compactChapters = {};

  const distinctVerseKeys = new Set();
  const byTeacher = {};
  const bySource = {
    curated: 0,
    moment: 0,
    devotion: 0,
    'expanded-lesson': 0,
    'core-lesson': 0,
    supplement: 0,
  };
  let totalPassages = 0;
  let rangePassages = 0;
  let wholeChapterPassages = 0;

  for (const chapterId of sortedChapterIds) {
    const rawList = chapterPassages.get(chapterId) || [];

    // Sort by priority first so deduplication always keeps highest-priority entry
    rawList.sort((a, b) => {
      const pa = SOURCE_PRIORITY[a.sourceKind] ?? 99;
      const pb = SOURCE_PRIORITY[b.sourceKind] ?? 99;
      if (pa !== pb) return pa - pb;
      const sa = a.verseStart ?? 0;
      const sb = b.verseStart ?? 0;
      if (sa !== sb) return sa - sb;
      return a.id.localeCompare(b.id);
    });

    const deduped = [];
    for (const item of rawList) {
      const dupIdx = deduped.findIndex((existing) => {
        const sameRange =
          existing.verseStart === item.verseStart && existing.verseEnd === item.verseEnd;
        const overlapping = rangesOverlap(
          existing.verseStart,
          existing.verseEnd,
          item.verseStart,
          item.verseEnd,
        );

        // Never drop Daily Devotions — each is a standalone devotional reflection
        if (item.sourceKind === 'devotion' || existing.sourceKind === 'devotion') {
          return false;
        }

        // 1. Same lesson + same sourceKind + same exact range (e.g. verse cited twice in same lesson)
        if (
          sameRange &&
          existing.lessonId &&
          item.lessonId &&
          existing.lessonId === item.lessonId &&
          existing.sourceKind === item.sourceKind
        ) {
          return true;
        }

        // 2. Direct video teaching duplicate: same videoId + overlapping range
        if (
          !existing.isCompanionClip &&
          !item.isCompanionClip &&
          existing.videoId &&
          item.videoId &&
          existing.videoId === item.videoId &&
          overlapping
        ) {
          // Drop generic supplement or expanded-lesson metadata fallbacks already covered by curated/moment
          if (item.sourceKind === 'supplement' || item._isMetaFallback) {
            return true;
          }
          // For expanded-lesson inline doctrinal excerpts, keep them unless exact same curated/moment timestamp AND exact same range
          if (item.sourceKind === 'expanded-lesson') {
            return false;
          }
          const tDiff = Math.abs((existing.startSeconds ?? 0) - (item.startSeconds ?? 0));
          if (tDiff <= 45) return true;
        }

        return false;
      });

      if (dupIdx >= 0) {
        const existing = deduped[dupIdx];
        // Merge themes and enrich missing fields
        if (item.themes && item.themes.length > 0) {
          existing.themes = [...new Set([...(existing.themes || []), ...item.themes])];
        }
        if (!existing.lessonId && item.lessonId) {
          existing.lessonId = item.lessonId;
          existing.pathId = item.pathId;
        }
        if (!existing.quote && item.quote) {
          existing.quote = item.quote;
        }
        if (
          existing.sourceKind === item.sourceKind &&
          existing.lessonId === item.lessonId &&
          item.summary.length > existing.summary.length
        ) {
          existing.summary = item.summary;
        }
      } else {
        const cleanItem = { ...item };
        delete cleanItem._isMetaFallback;
        deduped.push(cleanItem);
      }
    }

    // Final presentation sort: verseStart ascending (whole chapter first), then priority
    deduped.sort((a, b) => {
      const sa = a.verseStart ?? 0;
      const sb = b.verseStart ?? 0;
      if (sa !== sb) return sa - sb;
      const ea = a.verseEnd ?? 0;
      const eb = b.verseEnd ?? 0;
      if (ea !== eb) return ea - eb;
      const pa = SOURCE_PRIORITY[a.sourceKind] ?? 99;
      const pb = SOURCE_PRIORITY[b.sourceKind] ?? 99;
      if (pa !== pb) return pa - pb;
      return a.teacher.localeCompare(b.teacher);
    });

    // Synthesize clean chapter summary
    const curatedSummary = curatedBibleTeachings[chapterId]?.summary?.trim();
    let chapterSummary = curatedSummary;
    if (!chapterSummary) {
      const teachersInCh = [...new Set(deduped.map((p) => p.teacher))];
      const themesInCh = [...new Set(deduped.flatMap((p) => p.themes || []))].slice(0, 3);
      const teacherText =
        teachersInCh.length <= 2
          ? teachersInCh.join(' & ')
          : `${teachersInCh.slice(0, 2).join(', ')} +${teachersInCh.length - 2}`;
      if (themesInCh.length > 0) {
        chapterSummary = `Taught across ${deduped.length} ${deduped.length === 1 ? 'passage' : 'passages'} (${themesInCh.join(' · ')}) by ${teacherText}.`;
      } else {
        chapterSummary = `Taught across ${deduped.length} ${deduped.length === 1 ? 'passage' : 'passages'} by ${teacherText}.`;
      }
    }

    finalChapters[chapterId] = {
      summary: chapterSummary,
      passages: deduped,
    };

    // Update compact map & stats
    const lastDash = chapterId.lastIndexOf('-');
    const bookSlug = chapterId.slice(0, lastDash);
    const chNum = Number(chapterId.slice(lastDash + 1));

    if (!compactBooks[bookSlug]) {
      compactBooks[bookSlug] = { chapters: [], passageCount: 0 };
    }
    compactBooks[bookSlug].chapters.push(chNum);
    compactBooks[bookSlug].passageCount += deduped.length;

    const rawRanges = [];
    let hasWholeChapter = false;

    for (const p of deduped) {
      totalPassages++;
      byTeacher[p.teacher] = (byTeacher[p.teacher] || 0) + 1;
      bySource[p.sourceKind] = (bySource[p.sourceKind] || 0) + 1;

      if (p.verseStart == null) {
        wholeChapterPassages++;
        hasWholeChapter = true;
      } else {
        const vEnd = p.verseEnd ?? p.verseStart;
        if (vEnd > p.verseStart) rangePassages++;
        rawRanges.push([p.verseStart, vEnd]);
        for (let v = p.verseStart; v <= vEnd; v++) {
          distinctVerseKeys.add(`${chapterId}:${v}`);
        }
      }
    }

    // Merge overlapping/adjacent ranges for compact lookup map
    rawRanges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const mergedRanges = [];
    for (const r of rawRanges) {
      const prev = mergedRanges[mergedRanges.length - 1];
      if (!prev || r[0] > prev[1] + 1) {
        mergedRanges.push([r[0], r[1]]);
      } else {
        prev[1] = Math.max(prev[1], r[1]);
      }
    }

    compactChapters[chapterId] = {
      summary: chapterSummary,
      count: deduped.length,
      wholeChapter: hasWholeChapter,
      ranges: mergedRanges,
    };
  }

  for (const bookEntry of Object.values(compactBooks)) {
    bookEntry.chapters.sort((a, b) => a - b);
  }

  const stats = {
    books: Object.keys(compactBooks).length,
    chapters: Object.keys(finalChapters).length,
    distinctVerses: distinctVerseKeys.size,
    passages: totalPassages,
    rangePassages,
    wholeChapterPassages,
    byTeacher,
    bySource,
  };

  const contentHash = crypto
    .createHash('sha256')
    .update(JSON.stringify({ stats, chapters: finalChapters }))
    .digest('hex')
    .slice(0, 10);

  const indexPayload = {
    version: 1,
    hash: contentHash,
    stats,
    chapters: finalChapters,
  };

  const compactMapPayload = {
    version: 1,
    hash: contentHash,
    stats,
    books: compactBooks,
    chapters: compactChapters,
  };

  await fs.mkdir(PUBLIC_BIBLE_DIR, { recursive: true });
  await fs.writeFile(
    path.join(PUBLIC_BIBLE_DIR, 'teachings-index.json'),
    JSON.stringify(indexPayload, null, 2) + '\n',
    'utf8',
  );
  await fs.writeFile(
    path.join(EXTRACTED, 'bible-teachings-map.json'),
    JSON.stringify(compactMapPayload, null, 2) + '\n',
    'utf8',
  );

  const indexBytes = Buffer.byteLength(JSON.stringify(indexPayload), 'utf8');
  const mapBytes = Buffer.byteLength(JSON.stringify(compactMapPayload), 'utf8');

  console.log('Compiled Study Bible Teachings Index:');
  console.log(`- Books covered:          ${stats.books} / 66`);
  console.log(`- Chapters covered:       ${stats.chapters}`);
  console.log(`- Distinct verses taught: ${stats.distinctVerses}`);
  console.log(`- Total passage notes:    ${stats.passages} (${stats.rangePassages} multi-verse ranges, ${stats.wholeChapterPassages} whole-chapter)`);
  console.log(`- By source:              ${JSON.stringify(stats.bySource)}`);
  console.log(`- By teacher:             ${JSON.stringify(stats.byTeacher)}`);
  console.log(`- Output sizes:           teachings-index.json=${(indexBytes / 1024).toFixed(1)} KB, bible-teachings-map.json=${(mapBytes / 1024).toFixed(1)} KB`);

  if (warnings.length > 0) {
    console.warn(`\nWarnings (${warnings.length}):`);
    for (const w of warnings) console.warn('  -', w);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
