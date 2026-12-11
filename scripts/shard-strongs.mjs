#!/usr/bin/env node
/**
 * Shard public/data/strongs/{hebrew,greek}.json into 500-entry bucket files:
 *   public/data/strongs/hebrew/H0000.json, H0500.json, ...
 *   public/data/strongs/greek/G0000.json, G0500.json, ...
 *
 * Original monolithic hebrew.json / greek.json files are kept untouched as
 * fallback for verification scripts and tests.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const STRONGS_DIR = path.join(ROOT, 'public', 'data', 'strongs');
const BUCKET_SIZE = 500;

const LEXICONS = [
  { lang: 'hebrew', prefix: 'H' },
  { lang: 'greek', prefix: 'G' },
];

for (const { lang, prefix } of LEXICONS) {
  const srcPath = path.join(STRONGS_DIR, `${lang}.json`);
  if (!fs.existsSync(srcPath)) {
    console.error(`[shard-strongs] Missing source file: ${srcPath}`);
    process.exit(1);
  }

  const raw = JSON.parse(fs.readFileSync(srcPath, 'utf8'));
  const buckets = new Map();

  for (const [key, entry] of Object.entries(raw)) {
    const match = /^([HG])(\d+)$/i.exec(key);
    if (!match) continue;
    const num = Number.parseInt(match[2], 10);
    const bucketStart = Math.floor(num / BUCKET_SIZE) * BUCKET_SIZE;
    const bucketKey = `${prefix}${String(bucketStart).padStart(4, '0')}`;
    if (!buckets.has(bucketKey)) {
      buckets.set(bucketKey, {});
    }
    buckets.get(bucketKey)[key] = entry;
  }

  const outDir = path.join(STRONGS_DIR, lang);
  fs.mkdirSync(outDir, { recursive: true });

  // Remove any stale shard files before writing current shards
  for (const existing of fs.readdirSync(outDir)) {
    if (existing.endsWith('.json')) {
      fs.unlinkSync(path.join(outDir, existing));
    }
  }

  let totalEntries = 0;
  let maxBytes = 0;
  const sortedBuckets = [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b));
  for (const [bucketKey, entries] of sortedBuckets) {
    const outPath = path.join(outDir, `${bucketKey}.json`);
    const json = JSON.stringify(entries);
    fs.writeFileSync(outPath, json, 'utf8');
    const bytes = Buffer.byteLength(json, 'utf8');
    if (bytes > maxBytes) maxBytes = bytes;
    totalEntries += Object.keys(entries).length;
  }

  console.log(
    `[shard-strongs] ${lang}: wrote ${sortedBuckets.length} shards (${totalEntries} entries, max shard ${(maxBytes / 1024).toFixed(1)} KB) -> public/data/strongs/${lang}/`,
  );
}
