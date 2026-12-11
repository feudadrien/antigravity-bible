import { formatSeconds } from '../data';
import {
  BOOK_ALIASES,
  parseAllScriptureRefs,
  parseScriptureRef,
} from '../data/bibleLoader';
import type { ChatMessage, ScriptureRefItem } from '../data/types';

export type CitedClipRef = NonNullable<ChatMessage['citedClips']>[number];

export type InlineAiToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; children: InlineAiToken[] }
  | { type: 'italic'; children: InlineAiToken[] }
  | { type: 'scripture'; ref: string; display: string }
  | { type: 'clip'; clipIndex: number; label: string };

// Build canonical book-name pattern sorted longest-first so "1 Corinthians" matches before "Cor"
const SORTED_BOOK_PATTERNS = [...new Set(Object.keys(BOOK_ALIASES))]
  .sort((a, b) => b.length - a.length)
  .map((name) => name.replace(/\s+/g, '\\s+'));

// Plain-text Bible reference regex requiring explicit chapter:verse (prevents English false positives like "Acts of kindness", "Mark 2 points", "Job 3")
const PLAIN_SCRIPTURE_BODY = `(?:${SORTED_BOOK_PATTERNS.join('|')})\\.?\\s+\\d+:\\d+(?:\\s*[-–—]\\s*\\d+)?(?:\\s*,\\s*\\d+(?:\\s*[-–—]\\s*\\d+)?)*`;

// Combined leaf tokenizer:
// 1. Explicit [[clip:N]] or [[clip:N|Custom Label]]
// 2. Explicit [[Scripture Ref]]
// 3. Validated plain-text Book Chapter:Verse(-End)
// 4. Parenthesized timestamp like (9:00) or (1:22:31) matched against citedClips
const LEAF_TOKEN_REGEX = new RegExp(
  `(\\[\\[clip:(\\d+)(?:\\|([^\\]]+))?\\]\\]|\\[\\[([^\\]]+)\\]\\]|\\b(${PLAIN_SCRIPTURE_BODY})\\b|\\((\\d{1,2}:\\d{2}(?::\\d{2})?)\\))`,
  'gi',
);

export function parseTimestampToSeconds(ts: string): number | null {
  const parts = String(ts || '')
    .trim()
    .split(':')
    .map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function findMatchingClipIndex(
  seconds: number,
  citedClips: CitedClipRef[] | undefined,
): number {
  if (!citedClips || citedClips.length === 0) return -1;
  // Prefer exact match, then within ±5s tolerance
  const exact = citedClips.findIndex((c) => Math.abs(c.seconds - seconds) === 0);
  if (exact >= 0) return exact;
  return citedClips.findIndex((c) => Math.abs(c.seconds - seconds) <= 5);
}

function buildCompactClipLabel(clip: CitedClipRef, customLabel?: string): string {
  if (customLabel && customLabel.trim()) return customLabel.trim();
  const ts = formatSeconds(clip.seconds);
  const shortTitle =
    clip.title.length > 34 ? `${clip.title.slice(0, 32).trimEnd()}…` : clip.title;
  return `${ts} · ${shortTitle}`;
}

function tokenizeLeafSegment(
  segment: string,
  citedClips?: CitedClipRef[],
): InlineAiToken[] {
  if (!segment) return [];
  const out: InlineAiToken[] = [];
  const rx = new RegExp(LEAF_TOKEN_REGEX.source, 'gi');
  let cursor = 0;
  let m: RegExpExecArray | null;

  while ((m = rx.exec(segment)) !== null) {
    if (m.index > cursor) {
      out.push({ type: 'text', value: segment.slice(cursor, m.index) });
    }

    const full = m[0];
    const clipNumStr = m[2];
    const clipCustomLabel = m[3];
    const bracketedRef = m[4];
    const plainRef = m[5];
    const parenTs = m[6];

    if (clipNumStr) {
      const idx = Number(clipNumStr) - 1;
      const clip = citedClips && idx >= 0 && idx < citedClips.length ? citedClips[idx] : undefined;
      if (clip) {
        out.push({
          type: 'clip',
          clipIndex: idx,
          label: buildCompactClipLabel(clip, clipCustomLabel),
        });
      }
      // Hallucinated / out-of-range [[clip:99]] is stripped silently so broken links never render
    } else if (bracketedRef) {
      const cleanRef = bracketedRef.trim();
      if (cleanRef.includes(';')) {
        const segments = cleanRef.split(';');
        const subTokens: InlineAiToken[] = [];
        let anyValid = false;
        segments.forEach((seg, sIdx) => {
          const trimmedSeg = seg.trim();
          if (sIdx > 0) subTokens.push({ type: 'text', value: '; ' });
          if (trimmedSeg && parseScriptureRef(trimmedSeg)) {
            anyValid = true;
            subTokens.push({ type: 'scripture', ref: trimmedSeg, display: trimmedSeg });
          } else if (trimmedSeg) {
            subTokens.push({ type: 'text', value: trimmedSeg });
          }
        });
        if (anyValid) {
          out.push(...subTokens);
        } else {
          out.push({ type: 'text', value: cleanRef });
        }
      } else {
        const parsed = parseScriptureRef(cleanRef);
        if (parsed) {
          out.push({ type: 'scripture', ref: cleanRef, display: cleanRef });
        } else {
          out.push({ type: 'text', value: cleanRef });
        }
      }
    } else if (plainRef) {
      const cleanRef = plainRef.trim();
      const parsed = parseScriptureRef(cleanRef);
      if (parsed) {
        out.push({ type: 'scripture', ref: cleanRef, display: cleanRef });
      } else {
        out.push({ type: 'text', value: full });
      }
    } else if (parenTs) {
      const sec = parseTimestampToSeconds(parenTs);
      const matchIdx = sec !== null ? findMatchingClipIndex(sec, citedClips) : -1;
      if (matchIdx >= 0 && citedClips) {
        out.push({
          type: 'clip',
          clipIndex: matchIdx,
          label: formatSeconds(citedClips[matchIdx].seconds),
        });
      } else {
        out.push({ type: 'text', value: full });
      }
    } else {
      out.push({ type: 'text', value: full });
    }

    cursor = rx.lastIndex;
  }

  if (cursor < segment.length) {
    out.push({ type: 'text', value: segment.slice(cursor) });
  }
  return out;
}

/**
 * Parses a single markdown line into inline tokens supporting ***bold-italic***, **bold**, *italic*,
 * grounded [[clip:N]] video deep links, explicit [[Book Ch:V]] refs, validated
 * plain-text KJV refs (e.g. Romans 12:1-2), and grounded (mm:ss) timestamps.
 * Safe during live streaming even with incomplete trailing bracket tokens.
 */
export function parseInlineAiTokens(
  line: string,
  citedClips?: CitedClipRef[],
): InlineAiToken[] {
  const input = String(line || '');
  if (!input) return [];

  const out: InlineAiToken[] = [];
  const mdRx = /(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let idx = 0;
  let m: RegExpExecArray | null;

  while ((m = mdRx.exec(input)) !== null) {
    if (m.index > idx) {
      out.push(...tokenizeLeafSegment(input.slice(idx, m.index), citedClips));
    }
    const tok = m[0];
    if (tok.startsWith('***') && tok.endsWith('***')) {
      out.push({
        type: 'bold',
        children: [
          {
            type: 'italic',
            children: tokenizeLeafSegment(tok.slice(3, -3), citedClips),
          },
        ],
      });
    } else if (tok.startsWith('**') && tok.endsWith('**')) {
      out.push({
        type: 'bold',
        children: tokenizeLeafSegment(tok.slice(2, -2), citedClips),
      });
    } else {
      out.push({
        type: 'italic',
        children: tokenizeLeafSegment(tok.slice(1, -1), citedClips),
      });
    }
    idx = mdRx.lastIndex;
  }

  if (idx < input.length) {
    out.push(...tokenizeLeafSegment(input.slice(idx), citedClips));
  }

  return out;
}

/**
 * Converts AI markdown with [[clip:N]] and [[Scripture]] markers into clean
 * human-readable plain text suitable for Copy to Clipboard and Study Journal saves.
 */
export function stripAiTokensForPlainText(
  markdown: string,
  citedClips?: CitedClipRef[],
): string {
  return String(markdown || '')
    .replace(/\[\[clip:(\d+)(?:\|([^\]]+))?\]\]/gi, (_full, numStr: string, custom?: string) => {
      const idx = Number(numStr) - 1;
      const clip = citedClips && idx >= 0 && idx < citedClips.length ? citedClips[idx] : undefined;
      if (!clip) return '';
      if (custom && custom.trim()) return `(${custom.trim()})`;
      return `(${formatSeconds(clip.seconds)} · ${clip.title})`;
    })
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Extracts all unique, validated KJV Scripture references cited anywhere in an AI response
 * (both explicit [[Ref]] tags—including multi-ref brackets—and plain-text Book Chapter:Verse citations).
 */
export function extractScripturesFromMarkdown(markdown: string): ScriptureRefItem[] {
  const seen = new Set<string>();
  const out: ScriptureRefItem[] = [];
  const text = String(markdown || '');
  const rx = new RegExp(
    `\\[\\[(?!clip:)([^\\]]+)\\]\\]|\\b(${PLAIN_SCRIPTURE_BODY})\\b`,
    'gi',
  );
  let m: RegExpExecArray | null;

  while ((m = rx.exec(text)) !== null) {
    const raw = (m[1] || m[2] || '').trim();
    if (!raw) continue;
    const parsedList = parseAllScriptureRefs(raw);
    for (const parsed of parsedList) {
      const key = `${parsed.bookSlug}-${parsed.chapter}:${parsed.verseStart ?? 'ch'}-${parsed.verseEnd ?? 'ch'}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        ref: parsed.ref,
        chapterId: `${parsed.bookSlug}-${parsed.chapter}`,
      });
    }
  }

  return out;
}
