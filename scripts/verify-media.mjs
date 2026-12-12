#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const EXTRACTED = path.join(ROOT, 'src', 'data', 'extracted');
const PUBLIC_DATA = path.join(ROOT, 'public', 'data');

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, 'utf8'));
}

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

function parseScriptureRef(refStr, bookBySlug) {
  const first = String(refStr || '').split(';')[0].trim();
  const match = first.match(/^([1-3]?\s*[A-Za-z]+(?:\s+of\s+[A-Za-z]+)?)\s+(\d+)/);
  if (!match) return null;
  const rawBook = match[1].trim().toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
  const slug = BOOK_ALIASES[rawBook];
  const chapter = Number(match[2]);
  if (!slug) return null;
  const book = bookBySlug.get(slug);
  if (!book || chapter < 1 || chapter > book.chapters) return null;
  return { slug, chapter };
}

async function main() {
  const [
    paths,
    expandedLessonsRaw,
    somLessonsRaw,
    coreLessons,
    bibleBooks,
    bibleTeachings,
    som,
    devotions,
    moments,
    themesPassages,
    greek,
    hebrew,
  ] = await Promise.all([
    readJson(path.join(EXTRACTED, 'paths.json')),
    readJson(path.join(EXTRACTED, 'expanded-lessons.json')),
    readJson(path.join(EXTRACTED, 'som-lessons.json')),
    readJson(path.join(EXTRACTED, 'core-lessons.json')),
    readJson(path.join(EXTRACTED, 'bible-books.json')),
    readJson(path.join(EXTRACTED, 'bible-teachings.json')),
    readJson(path.join(EXTRACTED, 'som-2026.json')),
    readJson(path.join(EXTRACTED, 'devotions.json')),
    readJson(path.join(EXTRACTED, 'moments.json')),
    readJson(path.join(EXTRACTED, 'themes-passages.json')),
    readJson(path.join(PUBLIC_DATA, 'strongs', 'greek.json')),
    readJson(path.join(PUBLIC_DATA, 'strongs', 'hebrew.json')),
  ]);
  const expandedLessons = [...expandedLessonsRaw, ...somLessonsRaw];

  const errors = [];
  const bookBySlug = new Map(bibleBooks.map((b) => [b.slug, b]));

  // 1. Collect and verify all YouTube video IDs via oEmbed
  const videoIds = new Set();
  for (const p of paths) {
    for (const s of p.supplements || []) videoIds.add(s.videoId);
  }
  for (const l of expandedLessons) {
    if (l.videoId) videoIds.add(l.videoId);
  }
  for (const d of som.days || []) {
    for (const s of d.streams || []) if (s.videoId) videoIds.add(s.videoId);
  }
  for (const m of som.modules || []) {
    if (m.videoId) videoIds.add(m.videoId);
  }
  for (const d of devotions) {
    if (d.clip?.videoId) videoIds.add(d.clip.videoId);
  }
  for (const vid of Object.keys(moments)) {
    videoIds.add(vid);
  }
  for (const ch of Object.values(bibleTeachings)) {
    for (const entries of Object.values(ch.verses || {})) {
      for (const entry of entries) if (entry.videoId) videoIds.add(entry.videoId);
    }
  }

  const ids = [...videoIds].filter(Boolean);
  let ytOk = 0;
  for (let i = 0; i < ids.length; i += 10) {
    const chunk = ids.slice(i, i + 10);
    await Promise.all(
      chunk.map(async (id) => {
        try {
          const res = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`);
          if (res.ok) ytOk++;
          else errors.push(`YouTube oEmbed failed for ${id}: HTTP ${res.status}`);
        } catch (err) {
          errors.push(`YouTube oEmbed network error for ${id}: ${err.message}`);
        }
      }),
    );
  }

  // 2. Verify Path prerequisites & Lesson cross-links
  const pathIds = new Set(paths.map((p) => p.id));
  const lessonIds = new Set([
    ...Object.keys(coreLessons),
    ...expandedLessons.map((l) => l.id),
  ]);

  for (const p of paths) {
    for (const pre of p.prerequisites || []) {
      if (!pathIds.has(pre)) errors.push(`Path ${p.id} references unknown prerequisite ${pre}`);
    }
    for (const cl of p.coreLessons || []) {
      if (!coreLessons[cl.id]) errors.push(`Missing core lesson body for ${cl.id}`);
    }
    for (const s of p.supplements || []) {
      if (s.lessonId && !lessonIds.has(s.lessonId)) {
        errors.push(`Supplement ${s.id} references unknown lessonId ${s.lessonId}`);
      }
    }
  }
  for (const d of devotions) {
    if (d.deepLessonId && !lessonIds.has(d.deepLessonId)) {
      errors.push(`Devotion ${d.title} references unknown deepLessonId ${d.deepLessonId}`);
    }
  }
  for (const d of som.days || []) {
    if (!d.lessonId || !lessonIds.has(d.lessonId)) {
      errors.push(`SOM Day ${d.day} references missing or unknown lessonId "${d.lessonId}"`);
    }
    const primary = d.streams?.[0];
    if (!primary || !(primary.startSeconds > 0)) {
      errors.push(`SOM Day ${d.day} primary stream missing preselected startSeconds > 0`);
    } else if (!Array.isArray(moments[primary.videoId]) || moments[primary.videoId].length < 4) {
      errors.push(`SOM Day ${d.day} primary stream ${primary.videoId} must have >= 4 curated moments in moments.json`);
    }
  }
  for (const m of som.modules || []) {
    if (!m.lessonId || !lessonIds.has(m.lessonId)) {
      errors.push(`SOM module ${m.id} references missing or unknown lessonId "${m.lessonId}"`);
    }
    if (!(m.startSeconds > 0)) {
      errors.push(`SOM module ${m.id} missing preselected startSeconds > 0`);
    }
    if (!Array.isArray(moments[m.videoId]) || moments[m.videoId].length < 4) {
      errors.push(`SOM module ${m.id} video ${m.videoId} must have >= 4 curated moments in moments.json`);
    }
  }
  const somDayAndModuleIds = new Set([
    ...(som.days || []).map((d) => d.lessonId).filter(Boolean),
    ...(som.modules || []).map((m) => m.lessonId).filter(Boolean),
  ]);
  for (const l of expandedLessons) {
    if (somDayAndModuleIds.has(l.id)) {
      if (!Array.isArray(l.learnSections) || l.learnSections.length < 4) {
        errors.push(`SOM lesson ${l.id} must have >= 4 readable learnSections`);
      } else {
        l.learnSections.forEach((sec, idx) => {
          if (!String(sec.momentTitle || '').trim()) {
            errors.push(`SOM lesson ${l.id} section ${idx} missing momentTitle`);
          }
          if (!(sec.seconds > 0) || !(sec.clipEnd > sec.seconds)) {
            errors.push(`SOM lesson ${l.id} section ${idx} has invalid timestamp range (${sec.seconds}-${sec.clipEnd})`);
          }
        });
      }
      if (!Array.isArray(l.quiz) || l.quiz.length < 3) {
        errors.push(`SOM lesson ${l.id} must have >= 3 quiz questions`);
      }
      if (!Array.isArray(l.takeaways) || l.takeaways.length < 3) {
        errors.push(`SOM lesson ${l.id} must have >= 3 Ministerial Field Checklist takeaways`);
      }
    }
  }

  // 3. Verify Scripture references across devotions, lessons, and moments
  const refsToCheck = new Set();
  for (const d of devotions) refsToCheck.add(d.scriptureRef);
  for (const p of themesPassages.mostTaughtPassages || []) refsToCheck.add(p.ref);
  for (const l of Object.values(coreLessons)) {
    for (const s of l.scriptures || []) refsToCheck.add(s.ref);
  }
  for (const l of expandedLessons) {
    for (const s of l.scriptures || []) refsToCheck.add(s.ref);
  }
  for (const list of Object.values(moments)) {
    for (const m of list) {
      for (const ref of m.scriptures || []) refsToCheck.add(ref);
    }
  }

  let refsVerified = 0;
  for (const ref of refsToCheck) {
    const parsed = parseScriptureRef(ref, bookBySlug);
    if (!parsed) errors.push(`Unparseable or out-of-range scripture ref: "${ref}"`);
    else refsVerified++;
  }

  // 4. Verify compiled Study Bible teachings index (KJV verse bounds, lesson IDs, video IDs, coverage)
  const [compiledTeachings, compactTeachingsMap] = await Promise.all([
    readJson(path.join(PUBLIC_DATA, 'bible', 'teachings-index.json')),
    readJson(path.join(EXTRACTED, 'bible-teachings-map.json')),
  ]);

  const maxVerseByChapter = new Map();
  await Promise.all(
    bibleBooks.map(async (b) => {
      const bookJson = await readJson(path.join(PUBLIC_DATA, 'bible', 'books', `${b.slug}.json`));
      for (const [chStr, vList] of Object.entries(bookJson.chapters || {})) {
        const maxV = vList.reduce((acc, v) => Math.max(acc, Number(v.v) || 0), 0);
        maxVerseByChapter.set(`${b.slug}-${chStr}`, maxV);
      }
    }),
  );

  let compiledPassagesChecked = 0;
  for (const [chId, chData] of Object.entries(compiledTeachings.chapters || {})) {
    const maxV = maxVerseByChapter.get(chId);
    if (!maxV) {
      errors.push(`Compiled teachings index contains unknown chapterId: ${chId}`);
      continue;
    }
    for (const p of chData.passages || []) {
      compiledPassagesChecked++;
      if (p.verseStart != null) {
        const vEnd = p.verseEnd ?? p.verseStart;
        if (p.verseStart < 1 || p.verseStart > maxV || vEnd < p.verseStart || vEnd > maxV) {
          errors.push(`Out-of-bounds compiled passage ${p.id}: ${chId}:${p.verseStart}-${vEnd} (max ${maxV})`);
        }
      }
      if (p.lessonId && !lessonIds.has(p.lessonId)) {
        errors.push(`Compiled passage ${p.id} references unknown lessonId: ${p.lessonId}`);
      }
      if (p.videoId && !videoIds.has(p.videoId)) {
        errors.push(`Compiled passage ${p.id} references unverified videoId: ${p.videoId}`);
      }
    }
  }

  const cStats = compiledTeachings.stats || {};
  if ((cStats.books || 0) < 48) errors.push(`Compiled Bible index books below threshold: ${cStats.books}`);
  if ((cStats.chapters || 0) < 230) errors.push(`Compiled Bible index chapters below threshold: ${cStats.chapters}`);
  if ((cStats.distinctVerses || 0) < 700) errors.push(`Compiled Bible index distinctVerses below threshold: ${cStats.distinctVerses}`);
  if ((cStats.byTeacher?.['Arome Osayi'] || 0) < 300) {
    errors.push(`Compiled Bible index Apostle Arome Osayi passages below threshold: ${cStats.byTeacher?.['Arome Osayi']}`);
  }
  if (Object.keys(compactTeachingsMap.chapters || {}).length !== Object.keys(compiledTeachings.chapters || {}).length) {
    errors.push('Compact bible-teachings-map.json is out of sync with public/data/bible/teachings-index.json');
  }

  // 5. Verify inline Strong's codes mentioned in devotions and bible annotations
  const strongsIds = new Set();
  const extractStrongs = (text) => {
    for (const m of String(text || '').matchAll(/\b([GH]\d{1,5})\b/g)) {
      strongsIds.add(m[1]);
    }
  };
  for (const d of devotions) {
    for (const p of d.paragraphs || []) extractStrongs(p);
  }
  for (const ch of Object.values(bibleTeachings)) {
    for (const entries of Object.values(ch.verses || {})) {
      for (const entry of entries) extractStrongs(entry.summary);
    }
  }
  let strongsVerified = 0;
  for (const code of strongsIds) {
    const dict = code.startsWith('G') ? greek : hebrew;
    if (!dict[code]) errors.push(`Missing Strong's entry cited in prose: ${code}`);
    else strongsVerified++;
  }

  // 6. Verify Study Bible Visual Reference indexes & museum plate assets
  const [geoIndex, peopleIndex, timelineIndex, resourcesMap, curatedSource] = await Promise.all([
    readJson(path.join(PUBLIC_DATA, 'bible', 'geo-index.json')),
    readJson(path.join(PUBLIC_DATA, 'bible', 'people-index.json')),
    readJson(path.join(PUBLIC_DATA, 'bible', 'timeline-index.json')),
    readJson(path.join(EXTRACTED, 'bible-resources-map.json')),
    fs.readFile(path.join(ROOT, 'src', 'data', 'curatedStudyResources.ts'), 'utf8'),
  ]);

  const placeCount = Object.keys(geoIndex.places || {}).length;
  const peopleCount = Object.keys(peopleIndex.people || {}).length;
  const eventCount = (timelineIndex.events || []).length;
  if (placeCount < 1200) errors.push(`geo-index.json places below threshold: ${placeCount}`);
  if (peopleCount < 3000) errors.push(`people-index.json profiles below threshold: ${peopleCount}`);
  if (eventCount < 450) errors.push(`timeline-index.json events below threshold: ${eventCount}`);
  if ((resourcesMap.stats?.places || 0) !== placeCount) {
    errors.push('bible-resources-map.json place count is out of sync with geo-index.json');
  }
  if ((resourcesMap.stats?.people || 0) !== peopleCount) {
    errors.push('bible-resources-map.json people count is out of sync with people-index.json');
  }

  const plateMatches = [...curatedSource.matchAll(/imageSrc:\s*'(\/assets\/study-plates\/[^']+)'/g)].map(
    (m) => m[1],
  );
  let platesVerified = 0;
  for (const rel of plateMatches) {
    const cleanRel = rel.split('?')[0].replace(/^\//, '');
    const abs = path.join(ROOT, 'public', cleanRel);
    try {
      const st = await fs.stat(abs);
      if (st.size < 4096) errors.push(`Study plate asset too small (${st.size}B): ${rel}`);
      else platesVerified++;
    } catch {
      errors.push(`Missing study plate asset referenced in curatedStudyResources.ts: ${rel}`);
    }
  }

  // 7. Verify bundled offline Audio Bible instrumental score beds
  const expectedScores = [
    'psalms-harp.mp3',
    'gospels-levantine.mp3',
    'prophecy-cinematic.mp3',
    'epistles-piano.mp3',
    'sanctuary-strings.mp3',
  ];
  let scoresVerified = 0;
  for (const filename of expectedScores) {
    const abs = path.join(ROOT, 'public', 'assets', 'audio', 'scores', filename);
    try {
      const st = await fs.stat(abs);
      if (st.size < 100000) errors.push(`Audio score bed too small (${st.size}B): ${filename}`);
      else scoresVerified++;
    } catch {
      errors.push(`Missing offline Audio Bible score bed: /assets/audio/scores/${filename}`);
    }
  }

  console.log('Media & Curriculum Integrity Report:');
  console.log(`- YouTube videos verified via oEmbed: ${ytOk}/${ids.length}`);
  console.log(`- Paths: ${paths.length}, Core Lessons: ${Object.keys(coreLessons).length}, Expanded Lessons: ${expandedLessons.length}`);
  console.log(`- Scripture references verified: ${refsVerified}/${refsToCheck.size}`);
  console.log(`- Compiled Bible index verified: ${compiledPassagesChecked} passages across ${cStats.books} books / ${cStats.chapters} chapters / ${cStats.distinctVerses} distinct verses`);
  console.log(`- Strong's citations verified: ${strongsVerified}/${strongsIds.size}`);
  console.log(`- Study Bible Resources verified: ${placeCount} places, ${peopleCount} profiles, ${eventCount} timeline events, ${platesVerified}/${plateMatches.length} WebP plates`);
  console.log(`- Audio Bible offline score beds verified: ${scoresVerified}/${expectedScores.length} seamless MP3 loops`);

  if (errors.length > 0) {
    console.error('\nVerification errors:');
    for (const e of errors) console.error('  -', e);
    process.exit(1);
  }
  console.log('All media, scripture, and cross-reference checks PASSED.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
