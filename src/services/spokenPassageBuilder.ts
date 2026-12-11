import type {
  ChatMessage,
  DevotionItem,
  Lesson,
  SpokenPassageAudioSource,
  SpokenPassageTurn,
} from '../data/types';
import { stripAiTokensForPlainText } from './aiInlineParser';

/**
 * Strips residual markdown syntax (headings, bold/italic markers, bullet prefixes,
 * code ticks, blockquotes) after `stripAiTokensForPlainText` so TTS reads natural prose.
 */
function cleanMarkdownForSpeech(raw: string): string {
  return stripAiTokensForPlainText(raw)
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^\s*[-*+•]\s+/gm, '')
    .replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Splits a long single sentence along clause punctuation or word boundaries
 * without ever dropping words.
 */
function splitOversizedSentence(sentence: string, maxChars: number): string[] {
  const trimmed = sentence.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) return [trimmed];

  const words = trimmed.split(/\s+/);
  const chunks: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      chunks.push(current);
      current = word;
    }
  }
  if (current) {
    chunks.push(current);
  }
  return chunks;
}

/**
 * Splits text into TTS-friendly chunks along sentence boundaries (`.!?`)
 * while preserving every word cleanly.
 */
export function splitTextForTts(text: string, maxChars = 340): string[] {
  const normalized = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return [];

  const limit = Math.max(40, Math.floor(maxChars));
  if (normalized.length <= limit) return [normalized];

  // Match sentences ending with . ! ? (optionally followed by closing quotes/parens)
  const sentenceMatches = normalized.match(/[^.!?]+(?:[.!?]+["'”’)\]]*|$)/g);
  const sentences = (sentenceMatches ?? [normalized])
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buffer = '';

  const flush = () => {
    if (buffer.trim()) {
      chunks.push(buffer.trim());
      buffer = '';
    }
  };

  for (const sentence of sentences) {
    if (sentence.length > limit) {
      flush();
      const parts = splitOversizedSentence(sentence, limit);
      chunks.push(...parts);
      continue;
    }

    if (!buffer) {
      buffer = sentence;
    } else if (buffer.length + 1 + sentence.length <= limit) {
      buffer = `${buffer} ${sentence}`;
    } else {
      flush();
      buffer = sentence;
    }
  }
  flush();

  return chunks;
}

/**
 * Builds a structured spoken passage queue for a Daily Devotion.
 */
export function buildDevotionAudioSource(
  devotion: DevotionItem,
  isoDate: string,
): SpokenPassageAudioSource {
  const turns: SpokenPassageTurn[] = [];
  let seq = 0;

  const pushChunks = (
    sectionKey: string,
    label: string,
    speaker: string,
    role: SpokenPassageTurn['role'],
    rawText: string,
    pauseAfterMs: number,
  ) => {
    const chunks = splitTextForTts(rawText);
    chunks.forEach((chunk, cIdx) => {
      seq += 1;
      turns.push({
        id: `${sectionKey}-${cIdx}-${seq}`,
        sectionKey,
        label,
        speaker,
        role,
        text: chunk,
        pauseAfterMs: cIdx === chunks.length - 1 ? pauseAfterMs : 220,
      });
    });
  };

  // 1. Anchor KJV verse
  const anchorText = `${devotion.verseText} — ${devotion.scriptureRef}.`;
  pushChunks('verse', devotion.scriptureRef, 'KJV Scripture', 'lord', anchorText, 420);

  // 2. Meditation paragraphs
  (devotion.paragraphs || []).forEach((para, idx) => {
    const clean = cleanMarkdownForSpeech(para);
    if (!clean) return;
    pushChunks(
      `para-${idx}`,
      `Meditation ${idx + 1}`,
      'Devotional Narrator',
      'narrator',
      clean,
      320,
    );
  });

  // 3. Optional sermon clip quote
  if (devotion.clip?.quote && devotion.clip.quote.trim()) {
    const teacher = devotion.clip.teacher || 'Teacher';
    pushChunks('quote', teacher, teacher, 'apostle', devotion.clip.quote.trim(), 380);
  }

  // 4. Closing reflection prompt
  if (devotion.thinkPrompt && devotion.thinkPrompt.trim()) {
    pushChunks(
      'prompt',
      'Think about it',
      'Devotional Narrator',
      'narrator',
      `Think about it. ${devotion.thinkPrompt.trim()}`,
      500,
    );
  }

  const devotionId = (devotion as { id?: string }).id ?? `${devotion.dayIndex}-${isoDate}`;

  return {
    kind: 'spoken-passage',
    id: `devotion-${devotionId}`,
    surface: 'devotion',
    title: devotion.title,
    subtitle: `${devotion.scriptureRef} · Today’s Word`,
    turns,
    recommendedMood: 'sanctuary-strings',
    returnRoute: `/devotion/${isoDate}`,
  };
}

function isQuotedScriptureParagraph(rawPara: string, cleanedPara: string): boolean {
  const tRaw = rawPara.trim();
  const tClean = cleanedPara.trim();
  if (!tClean) return false;
  if (tRaw.startsWith('>') || tClean.startsWith('"') || tClean.startsWith('“')) {
    return true;
  }
  // Predominantly enclosed in quotation marks
  const quoted = tClean.match(/["“][^"”]{24,}["”]/);
  if (quoted && quoted[0].length >= tClean.length * 0.65) {
    return true;
  }
  return false;
}

/**
 * Builds a structured spoken passage queue for an Ask Teachers assistant answer.
 */
export function buildAskAnswerAudioSource(
  message: ChatMessage,
  sessionId: string,
  sessionTitle?: string,
): SpokenPassageAudioSource {
  const turns: SpokenPassageTurn[] = [];
  let seq = 0;

  // Strip [[clip:N]] and [[Ref]] tokens first while preserving paragraph breaks
  const stripped = stripAiTokensForPlainText(message.text || '');
  const rawParagraphs = stripped
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  rawParagraphs.forEach((rawPara, pIdx) => {
    const cleaned = cleanMarkdownForSpeech(rawPara);
    if (!cleaned) return;
    const isQuote = isQuotedScriptureParagraph(rawPara, cleaned);
    const speaker = isQuote ? 'Scripture' : 'Study Narrator';
    const role: SpokenPassageTurn['role'] = isQuote ? 'lord' : 'narrator';
    const chunks = splitTextForTts(cleaned);

    chunks.forEach((chunk, cIdx) => {
      seq += 1;
      turns.push({
        id: `para-${pIdx}-${cIdx}-${seq}`,
        sectionKey: `para-${pIdx}`,
        label: isQuote ? 'Scripture' : `Paragraph ${pIdx + 1}`,
        speaker,
        role,
        text: chunk,
        pauseAfterMs: cIdx === chunks.length - 1 ? 320 : 210,
      });
    });
  });

  return {
    kind: 'spoken-passage',
    id: `ask-${message.id}`,
    surface: 'ask',
    title: sessionTitle || 'Ask Teachers',
    subtitle: message.modeLabel || 'Ask Teachers Answer',
    turns,
    recommendedMood: 'epistles-piano',
    returnRoute: `/ask/${sessionId}`,
  };
}

/**
 * Builds a structured spoken passage queue for a Study Lesson briefing.
 */
export function buildLessonAudioSource(
  lesson: Lesson,
  pathId: string,
): SpokenPassageAudioSource {
  const turns: SpokenPassageTurn[] = [];
  let seq = 0;

  const pushSection = (
    sectionKey: string,
    label: string,
    rawText: string,
    pauseAfterMs: number,
  ) => {
    const cleaned = cleanMarkdownForSpeech(rawText);
    if (!cleaned) return;
    const chunks = splitTextForTts(cleaned);
    chunks.forEach((chunk, cIdx) => {
      seq += 1;
      turns.push({
        id: `${sectionKey}-${cIdx}-${seq}`,
        sectionKey,
        label,
        speaker: 'Study Narrator',
        role: 'narrator',
        text: chunk,
        pauseAfterMs: cIdx === chunks.length - 1 ? pauseAfterMs : 220,
      });
    });
  };

  // 1. Key Idea
  if (lesson.keyIdea && lesson.keyIdea.trim()) {
    pushSection('key-idea', 'Key Idea', `Key Idea. ${lesson.keyIdea.trim()}`, 400);
  }

  // 2. Learn sections
  (lesson.learnSections || []).forEach((sec, idx) => {
    const body = stripAiTokensForPlainText(sec.body || '');
    const heading = (sec.heading || '').trim();
    const combined = heading ? `${heading}. ${body}` : body;
    pushSection(`sec-${idx}`, heading || `Section ${idx + 1}`, combined, 380);
  });

  return {
    kind: 'spoken-passage',
    id: `lesson-${lesson.id}`,
    surface: 'lesson',
    title: lesson.title,
    subtitle: `${lesson.teacherFull} · Lesson Briefing`,
    turns,
    recommendedMood: 'epistles-piano',
    returnRoute: `/paths/${pathId}/lesson/${lesson.id}`,
  };
}
