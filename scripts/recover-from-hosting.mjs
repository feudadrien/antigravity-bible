#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';

const ORIGIN = 'https://antigravity-68c54.web.app';
const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');
const EXTRACTED_DIR = path.join(ROOT, 'src', 'data', 'extracted');

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return res.text();
}

async function fetchBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Extracts a balanced JS literal ([...] or {...}) starting at openIdx.
 * Properly skips single-quoted, double-quoted, and backtick template strings
 * (including ${...} expressions inside template literals).
 */
function extractBalanced(src, openIdx) {
  const openChar = src[openIdx];
  const closeChar = openChar === '[' ? ']' : openChar === '{' ? '}' : null;
  if (!closeChar) throw new Error(`Expected '[' or '{' at ${openIdx}, got '${openChar}'`);

  let i = openIdx;
  let depth = 0;

  function skipString(quote) {
    i++; // move past opening quote
    while (i < src.length) {
      const ch = src[i];
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (quote === '`' && ch === '$' && src[i + 1] === '{') {
        i += 2;
        let tmplDepth = 1;
        while (i < src.length && tmplDepth > 0) {
          const tc = src[i];
          if (tc === "'" || tc === '"' || tc === '`') {
            skipString(tc);
            continue;
          }
          if (tc === '{') tmplDepth++;
          else if (tc === '}') tmplDepth--;
          i++;
        }
        continue;
      }
      if (ch === quote) {
        i++;
        return;
      }
      i++;
    }
    throw new Error(`Unterminated string (${quote}) inside literal starting at ${openIdx}`);
  }

  while (i < src.length) {
    const ch = src[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      skipString(ch);
      continue;
    }
    if (ch === openChar) depth++;
    else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        return src.slice(openIdx, i + 1);
      }
    }
    i++;
  }
  throw new Error(`Unbalanced ${openChar} starting at ${openIdx}`);
}

function findAndEval(js, anchor, openerOffset, extraContext = {}) {
  const idx = js.indexOf(anchor);
  if (idx === -1) throw new Error(`Anchor not found in bundle: ${anchor}`);
  const openIdx = idx + openerOffset;
  const expr = extractBalanced(js, openIdx);
  return vm.runInNewContext(`(${expr})`, { ...extraContext });
}

async function downloadStaticAssets() {
  console.log('1. Downloading static public assets from', ORIGIN);
  await ensureDir(path.join(PUBLIC_DIR, 'data', 'bible', 'books'));
  await ensureDir(path.join(PUBLIC_DIR, 'data', 'strongs'));

  const directFiles = [
    'favicon.svg',
    'icons.svg',
    'manifest.webmanifest',
    'data/bible/manifest.json',
    'data/bible/search-index.json',
    'data/strongs/greek.json',
    'data/strongs/hebrew.json',
  ];

  for (const rel of directFiles) {
    const buf = await fetchBuffer(`${ORIGIN}/${rel}`);
    await fs.writeFile(path.join(PUBLIC_DIR, rel), buf);
  }

  const manifest = JSON.parse(await fs.readFile(path.join(PUBLIC_DIR, 'data/bible/manifest.json'), 'utf8'));
  const books = Array.isArray(manifest) ? manifest : manifest.books;
  if (!Array.isArray(books) || books.length !== 66) {
    throw new Error(`Expected 66 books in manifest.json, got ${books?.length}`);
  }

  for (let i = 0; i < books.length; i += 11) {
    const chunk = books.slice(i, i + 11);
    await Promise.all(
      chunk.map(async (b) => {
        const slug = b.slug || b.id;
        const buf = await fetchBuffer(`${ORIGIN}/data/bible/books/${slug}.json`);
        await fs.writeFile(path.join(PUBLIC_DIR, 'data', 'bible', 'books', `${slug}.json`), buf);
      }),
    );
  }

  console.log(`   Downloaded ${books.length} Bible book JSONs + manifest, search-index, Strong's H/G, icons & webmanifest.`);
  return books;
}

async function extractBundleDatasets() {
  console.log('2. Discovering active JS bundle from index.html...');
  const html = await fetchText(`${ORIGIN}/index.html`);
  const scriptMatch = html.match(/src="(\/assets\/index-[^"]+\.js)"/);
  if (!scriptMatch) throw new Error('Could not locate main bundle <script> in index.html');

  const bundleUrl = `${ORIGIN}${scriptMatch[1]}`;
  console.log('   Fetching bundle in memory:', bundleUrl);
  const js = await fetchText(bundleUrl);

  const K = (e, t, n, r, i, a, o, s, c = 55) => ({
    id: `moment-${e}-${String(t).padStart(2, '0')}`,
    videoId: e,
    seconds: n,
    clipEnd: n + c,
    title: r,
    summary: i,
    kind: a,
    scriptures: o,
    themes: s,
  });

  const paths = findAndEval(js, 'var Gt=[{', 'var Gt='.length);
  const expandedLessons = findAndEval(js, ',Kt=[{', ',Kt='.length);
  const qt = findAndEval(js, ',qt={', ',qt='.length);
  const jt = findAndEval(js, ',Jt={', ',Jt='.length);
  const coreLessons = { ...qt, ...jt };
  const bibleBooks = findAndEval(js, 'var nn=[{', 'var nn='.length);
  const bibleTeachings = findAndEval(js, 'var cn={', 'var cn='.length);
  const wellKnownPassages = findAndEval(js, ',un=[{', ',un='.length);
  const somMeta = findAndEval(js, 'var Vn={', 'var Vn='.length);
  const somFaculty = findAndEval(js, ',Hn=[{', ',Hn='.length);
  const somDays = findAndEval(js, ',Un=[{', ',Un='.length);
  const somModules = findAndEval(js, ',Wn=[{', ',Wn='.length);
  const devotions = findAndEval(js, ',Gn=[{', ',Gn='.length);
  const moments = findAndEval(js, 'var Qn={', 'var Qn='.length, { K });
  const teachers = findAndEval(js, 'var or=[', 'var or='.length);
  const mostTaughtPassages = findAndEval(js, ',cr=[{', ',cr='.length);

  const srMatch = js.match(/,sr=`([^`]+)`\.split\(`\s*\.\s*`\)/);
  if (!srMatch) throw new Error('Could not extract themes string sr');
  const themes = srMatch[1].split('.');

  await ensureDir(EXTRACTED_DIR);

  const outputs = {
    'paths.json': paths,
    'expanded-lessons.json': expandedLessons,
    'core-lessons.json': coreLessons,
    'bible-books.json': bibleBooks,
    'bible-teachings.json': bibleTeachings,
    'well-known-passages.json': wellKnownPassages,
    'som-2026.json': { meta: somMeta, faculty: somFaculty, days: somDays, modules: somModules },
    'devotions.json': devotions,
    'moments.json': moments,
    'themes-passages.json': { teachers, themes, mostTaughtPassages },
  };

  for (const [filename, payload] of Object.entries(outputs)) {
    await fs.writeFile(
      path.join(EXTRACTED_DIR, filename),
      `${JSON.stringify(payload, null, 2)}\n`,
      'utf8',
    );
  }

  return {
    pathsCount: paths.length,
    expandedLessonsCount: expandedLessons.length,
    coreLessonsCount: Object.keys(coreLessons).length,
    bibleBooksCount: bibleBooks.length,
    bibleTeachingsCount: Object.keys(bibleTeachings).length,
    wellKnownPassagesCount: wellKnownPassages.length,
    somDaysCount: somDays.length,
    somModulesCount: somModules.length,
    devotionsCount: devotions.length,
    momentsVideoCount: Object.keys(moments).length,
    curatedMomentsCount: Object.values(moments).reduce((acc, arr) => acc + arr.length, 0),
    themesCount: themes.length,
    mostTaughtPassagesCount: mostTaughtPassages.length,
  };
}

async function verifyCounts(summary) {
  const greek = JSON.parse(await fs.readFile(path.join(PUBLIC_DIR, 'data/strongs/greek.json'), 'utf8'));
  const hebrew = JSON.parse(await fs.readFile(path.join(PUBLIC_DIR, 'data/strongs/hebrew.json'), 'utf8'));
  const bookFiles = await fs.readdir(path.join(PUBLIC_DIR, 'data/bible/books'));

  const fullSummary = {
    ...summary,
    bookJsonFiles: bookFiles.length,
    greekStrongsCount: Object.keys(greek).length,
    hebrewStrongsCount: Object.keys(hebrew).length,
  };

  console.log('3. Recovery verification summary:', JSON.stringify(fullSummary, null, 2));

  if (fullSummary.bookJsonFiles !== 66) throw new Error('Expected 66 book JSON files');
  if (fullSummary.greekStrongsCount < 5500) throw new Error('Greek Strongs count too low');
  if (fullSummary.hebrewStrongsCount < 8600) throw new Error('Hebrew Strongs count too low');
  if (fullSummary.pathsCount !== 10) throw new Error('Expected 10 learning paths');
  if (fullSummary.coreLessonsCount !== 49) throw new Error('Expected 49 core lessons');
  if (fullSummary.expandedLessonsCount < 10) throw new Error('Expected >= 10 expanded lessons');
  if (fullSummary.somDaysCount !== 12) throw new Error('Expected 12 SOM days');
  if (fullSummary.devotionsCount !== 7) throw new Error('Expected 7 devotions');
  if (fullSummary.curatedMomentsCount < 150) throw new Error('Curated moments count unexpectedly low');
  if (fullSummary.themesCount < 100) throw new Error('Expected >= 100 themes');
}

async function main() {
  await downloadStaticAssets();
  const summary = await extractBundleDatasets();
  await verifyCounts(summary);
  console.log('Recovery complete.');
}

main().catch((err) => {
  console.error('Recovery failed:', err);
  process.exit(1);
});
