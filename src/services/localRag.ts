import {
  ALL_LESSONS,
  ALL_MOMENTS,
  expandQueryTerms,
  formatSeconds,
  getAllSearchableTeachingChunks,
  getLessonById,
} from '../data';
import { chapterIdFromRef } from '../data/bibleLoader';
import type { ChatMessage, ScriptureRefItem } from '../data/types';

export type AskModeId =
  | 'simple'
  | 'group-study'
  | 'weekly-life'
  | 'check-understanding'
  | 'connect-teachings';

export interface AskStarterPrompt {
  id: string;
  mode: AskModeId;
  kind: string;
  title: string;
  prompt: string;
  fillOnly: boolean;
}

export const ASK_STARTERS: AskStarterPrompt[] = [
  {
    id: 'starter-simple',
    mode: 'simple',
    kind: 'ASK A SIMPLE QUESTION',
    title: 'Hearing God & Offense',
    prompt: 'How do preferred interpretation and offense hinder hearing God clearly?',
    fillOnly: false,
  },
  {
    id: 'starter-group-study',
    mode: 'group-study',
    kind: 'PREPARE A GROUP STUDY',
    title: 'Obadiah 1:17 Deliverance',
    prompt:
      'Prepare a 30-minute small-group study on Obadiah 1:17 total deliverance and guarding against idle words.',
    fillOnly: false,
  },
  {
    id: 'starter-week',
    mode: 'weekly-life',
    kind: 'BRING YOUR WEEK TO IT',
    title: 'Feeling Spiritually Tired',
    prompt:
      'I feel spiritually tired and faint in prayer this week—what do Luke 18:1 and Acts 6:4 teach me to do?',
    fillOnly: false,
  },
  {
    id: 'starter-check',
    mode: 'check-understanding',
    kind: 'CHECK YOUR UNDERSTANDING · FILL IN',
    title: 'Test Your Understanding',
    prompt:
      "Here's how I understand consecration vs. salvation: ... Is that what the teachers teach, and what am I missing?",
    fillOnly: true,
  },
  {
    id: 'starter-connect',
    mode: 'connect-teachings',
    kind: 'CONNECT TWO TEACHINGS',
    title: 'Spiritual Mapping & Quarry Site',
    prompt:
      'Connect Ezekiel 8 spiritual mapping with the Quarry Site warfare teaching—how do they fit together?',
    fillOnly: false,
  },
];

export function detectAskMode(question: string, explicitMode?: AskModeId): AskModeId {
  if (explicitMode) return explicitMode;
  const q = question.toLowerCase();
  if (/group study|small-group|small group|\d+\s*-?\s*min(ute)?s?\s+study|outline.*discussion/.test(q)) {
    return 'group-study';
  }
  if (/here'?s how i understand|is that what|am i missing/.test(q)) {
    return 'check-understanding';
  }
  if (/connect\b|how do .* fit together|relate to/.test(q)) {
    return 'connect-teachings';
  }
  if (/this week|i feel|struggl|fading|tired|tempt|facing/.test(q)) {
    return 'weekly-life';
  }
  return 'simple';
}

export function extractRequestedMinutes(question: string): number {
  const m = question.match(/\b(\d{1,3})\s*-?\s*min(?:ute)?s?\b/i);
  if (!m) return 30;
  const val = Number(m[1]);
  return Number.isFinite(val) && val >= 5 && val <= 180 ? val : 30;
}

export function getModeLabel(mode: AskModeId, question = ''): string {
  switch (mode) {
    case 'group-study': {
      const mins = extractRequestedMinutes(question);
      return `${mins}-Min Group Study`;
    }
    case 'weekly-life':
      return 'Pastoral Week Counsel';
    case 'check-understanding':
      return 'Understanding Check';
    case 'connect-teachings':
      return 'Two-Teaching Synthesis';
    default:
      return 'Grounded Q&A';
  }
}

export interface RetrievedSegment {
  id: string;
  teacher: string;
  teacherFull: string;
  title: string;
  topic: string;
  videoId: string;
  startSeconds: number;
  clipEnd: number;
  scriptures: string;
  excerpt: string;
  lessonId?: string | null;
  score: number;
}

export function retrieveTeachingSegments(
  question: string,
  teacherScope = 'All Teachers',
  limit = 7,
): RetrievedSegment[] {
  const chunks = getAllSearchableTeachingChunks(teacherScope);
  const qLower = question.toLowerCase();
  const baseWords = qLower
    .replace(/[^\w\s:.-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const synonyms = expandQueryTerms(question);

  const scored: RetrievedSegment[] = chunks.map((ch) => {
    const hay = `${ch.title} ${ch.topic} ${ch.scriptures} ${ch.excerpt} ${ch.teacherFull}`.toLowerCase();
    let score = 0;
    if (hay.includes(qLower)) score += 16;
    for (const w of baseWords) {
      if (ch.title.toLowerCase().includes(w)) score += 6;
      else if (ch.scriptures.toLowerCase().includes(w)) score += 6;
      else if (hay.includes(w)) score += 3;
    }
    for (const s of synonyms) {
      if (hay.includes(s)) score += 2;
    }
    return { ...ch, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const top = scored.filter((s) => s.score > 0).slice(0, limit);
  if (top.length > 0) return top;
  return scored.slice(0, Math.min(limit, 4));
}

function cleanFollowUpLabel(raw: string): string {
  return raw
    .replace(/^\d+\.\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function generateLocalRagReply(
  question: string,
  modeInput?: AskModeId,
  teacherScope = 'All Teachers',
): Omit<ChatMessage, 'id' | 'role' | 'createdAt'> {
  const mode = detectAskMode(question, modeInput);
  const modeLabel = getModeLabel(mode, question);
  const segments = retrieveTeachingSegments(question, teacherScope, 7);

  // Deduplicate distinct videos/titles for clips and synthesis
  const uniqueByVideo: RetrievedSegment[] = [];
  const seenVideos = new Set<string>();
  for (const seg of segments) {
    const key = `${seg.videoId}-${seg.startSeconds}`;
    if (!seenVideos.has(key)) {
      seenVideos.add(key);
      uniqueByVideo.push(seg);
    }
  }

  const primary = uniqueByVideo[0];
  const secondary =
    uniqueByVideo.find((s) => s.title !== primary?.title) ?? uniqueByVideo[1] ?? primary;

  const scriptureSet = new Set<string>();
  for (const s of segments) {
    for (const part of s.scriptures.split(/[,;]/)) {
      const clean = part.trim();
      if (/\d/.test(clean)) scriptureSet.add(clean);
    }
  }
  const citedScriptures: ScriptureRefItem[] = [...scriptureSet].slice(0, 8).map((ref) => ({
    ref,
    chapterId: chapterIdFromRef(ref),
  }));

  const citedClips = uniqueByVideo.slice(0, 6).map((s) => ({
    videoId: s.videoId,
    seconds: s.startSeconds,
    clipEnd: s.clipEnd,
    teacher: s.teacherFull,
    title: s.title,
    lessonId: s.lessonId ?? null,
  }));

  let markdown = '';
  const mins = extractRequestedMinutes(question);

  if (mode === 'group-study') {
    const discussionPoints = uniqueByVideo.slice(0, 3);
    markdown = [
      `### Main Teaching Points (${mins}-Minute Study)`,
      ...discussionPoints.map(
        (s) =>
          `- **${s.teacherFull}** (*${s.title}*, ${formatSeconds(s.startSeconds)}): ${s.excerpt}`,
      ),
      '',
      '### Key Quotes & Illustrations',
      ...uniqueByVideo.slice(0, 2).map(
        (s) =>
          `- From *${s.title}* (${formatSeconds(s.startSeconds)}): "${s.excerpt.split('.')[0]}."`,
      ),
      '',
      '### Anchor KJV Passages',
      citedScriptures.length > 0
        ? citedScriptures
            .slice(0, 5)
            .map((s) => `- **${s.ref}**`)
            .join('\n')
        : '- **2 Timothy 2:15**',
      '',
      `### 3 Small-Group Discussion Questions (${mins} min)`,
      `1. Looking at **${citedScriptures[0]?.ref || 'Scripture'}**, what gap do we often confuse between initial spiritual desire and disciplined consecration?`,
      `2. How does ${primary?.teacherFull || 'the teaching'}'s point in *${primary?.title || 'this message'}* challenge the way our fellowship approaches ${primary?.topic?.split(',')[0] || 'daily obedience'}?`,
      `3. What concrete step of obedience or accountability will each person practice before next week's meeting?`,
    ].join('\n');
  } else if (mode === 'connect-teachings') {
    const firstTitle = primary?.title || 'Foundational Consecration';
    const secondTitle =
      secondary && secondary.title !== firstTitle
        ? secondary.title
        : ALL_LESSONS.find((l) => l.title !== firstTitle)?.title || 'Scriptural Warfare';
    markdown = [
      `### How Both Teachings Connect`,
      `Both **${firstTitle}** (${primary?.teacherFull || 'RCN Faculty'}, ${formatSeconds(primary?.startSeconds || 0)}) and **${secondTitle}** (${secondary?.teacherFull || 'RCN Faculty'}, ${formatSeconds(secondary?.startSeconds || 0)}) rest on a single covenant order: light and alignment always precede effective spiritual authority.`,
      '',
      '### Shared Biblical Thread',
      `- **First Pillar**: ${primary?.excerpt}`,
      secondary && secondary !== primary
        ? `- **Second Pillar**: ${secondary.excerpt}`
        : '- **Second Pillar**: Consistent prayer and renewed thinking seal what deliverance opens.',
      '',
      '### Combined Application',
      `Test every spiritual impression against **${citedScriptures[0]?.ref || 'Romans 12:1-2'}**, refuse shortcuts around consecration, and verify both clips below directly.`,
    ].join('\n');
  } else if (mode === 'weekly-life') {
    markdown = [
      `### What the Teaching Addresses`,
      `Your question speaks directly into what **${primary?.teacherFull || 'RCN Faculty'}** teaches in *${primary?.title || 'this message'}* (${formatSeconds(primary?.startSeconds || 0)}): ${primary?.excerpt}`,
      '',
      '### Step-by-Step Practical Alignment',
      `1. **Settle the Scriptural Standard**: Anchor your week in **${citedScriptures[0]?.ref || 'Luke 18:1'}** rather than fluctuating feelings.`,
      `2. **Re-establish the Watch**: Move from sporadic bursts to quiet, scheduled constancy—even fifteen unhurried minutes in prayer and Scripture.`,
      `3. **Verify & Journal**: Watch the ${formatSeconds(primary?.startSeconds || 0)} clip below and record one concrete action step in your Study Journal.`,
      '',
      '### Focused Prayer & Next Step',
      `Lord Jesus, guard my heart from weariness and subtle compromises this week. Anchor me in Your Word and strengthen my inner man to endure with joy. Amen.`,
    ].join('\n');
  } else if (mode === 'check-understanding') {
    markdown = [
      `### What Aligns Well`,
      `Checking your understanding against **${primary?.teacherFull || 'RCN Academy'}** (*${primary?.title || 'Core Curriculum'}*): sound discernment always starts by testing impressions against **${citedScriptures[0]?.ref || 'Scripture'}** rather than private preference.`,
      '',
      '### Nuances to Sharpen',
      `- ${primary?.excerpt}`,
      secondary && secondary !== primary ? `- ${secondary.excerpt}` : '',
      '',
      '### Verify in the Clips',
      `Open the timestamped clips below (${formatSeconds(primary?.startSeconds || 0)}${secondary ? ` and ${formatSeconds(secondary.startSeconds)}` : ''}) and read the cited KJV passages in context.`,
    ]
      .filter(Boolean)
      .join('\n');
  } else {
    markdown = [
      `### Core Teaching`,
      `${primary ? `In *${primary.title}* (${formatSeconds(primary.startSeconds)}), **${primary.teacherFull}** emphasizes: ` : ''}${primary?.excerpt || 'Scriptural clarity grows through disciplined obedience and careful attention to the Word.'}`,
      '',
      '### Key Insights from the Archive',
      ...uniqueByVideo.slice(0, 3).map(
        (s) =>
          `- **${s.teacherFull}** (*${s.title}* · ${formatSeconds(s.startSeconds)}): ${s.excerpt}`,
      ),
      '',
      '### Anchor Scriptures & Practical Takeaway',
      `Read **${citedScriptures.slice(0, 3).map((s) => s.ref).join(', ') || 'Romans 12:1-2'}** carefully in the Study Bible, watch the linked moment, and record your reflection so truth moves from hearing to obedience.`,
    ].join('\n');
  }

  // Build deduplicated, clean follow-ups without numeric prefixes or duplicate titles
  const followUpSet = new Set<string>();
  const cleanPrimaryTitle = cleanFollowUpLabel(primary?.title || 'this teaching');
  const cleanSecondaryTitle = cleanFollowUpLabel(secondary?.title || '');

  if (citedScriptures[0]) {
    followUpSet.add(`How does ${citedScriptures[0].ref} illuminate ${cleanPrimaryTitle}?`);
  }
  if (cleanSecondaryTitle && cleanSecondaryTitle !== cleanPrimaryTitle) {
    followUpSet.add(`Connect "${cleanPrimaryTitle}" with "${cleanSecondaryTitle}"`);
  }
  const matchingMoment = ALL_MOMENTS.find(
    (m) => m.lessonId && m.lessonId !== primary?.lessonId && m.title !== cleanPrimaryTitle,
  );
  if (matchingMoment) {
    followUpSet.add(
      `Prepare a 15-minute study outline on ${cleanFollowUpLabel(matchingMoment.title)}`,
    );
  }
  followUpSet.add(`What daily habit best guards "${cleanPrimaryTitle}" in practice?`);

  const lesson = primary?.lessonId ? getLessonById(primary.lessonId) : undefined;
  if (lesson && followUpSet.size < 3) {
    followUpSet.add(`Summarize the core lesson "${cleanFollowUpLabel(lesson.shortTitle || lesson.title)}"`);
  }

  return {
    text: markdown,
    mode,
    modeLabel,
    source: 'local-rag',
    citedScriptures,
    citedClips,
    followUps: [...followUpSet].slice(0, 3),
  };
}
