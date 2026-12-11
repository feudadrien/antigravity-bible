import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  ResponseModality,
  Schema,
  type Part,
} from 'firebase/ai';
import type {
  BiblePassageTeaching,
  BibleVerse,
  BibleVisualPanel,
  VisualArtStyle,
  VisualAspectRatio,
} from '../data/types';
import { base64ToBlob, saveVisualBlob } from '../state/mediaStore';
import {
  buildImageModelCandidates,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_IMAGE_DAILY_LIMIT,
  extractImageInlinePart,
  formatFirebaseAiError,
  getFirebaseAiRuntime,
  type ImageGenerationConfig,
} from './firebaseAi';

export type BibleBookGenre = 'narrative' | 'epistle' | 'poetry' | 'prophecy';

export interface VisualStyleMeta {
  id: Exclude<VisualArtStyle, 'editorial-card'>;
  label: string;
  shortLabel: string;
  badge: string;
  description: string;
  mediumDirective: string;
}

export const VISUAL_STYLE_CATALOG: VisualStyleMeta[] = [
  {
    id: 'editorial-wash',
    label: 'Editorial Ink & Wash',
    shortLabel: 'Ink & Wash',
    badge: 'Epistles & Psalms',
    description:
      'Refined illustrated Study Bible artwork: archival pen-and-ink linework with warm parchment, ochre, forest teal, and muted gold watercolor wash.',
    mediumDirective:
      'Classical fine-edition Study Bible illustration in archival sepia pen-and-ink linework and delicate translucent watercolor washes (warm vellum parchment, olive earth, muted forest teal, antique gold ochre). Editorial gallery quality, restrained brushwork, calm scholarly dignity.',
  },
  {
    id: 'historical-oil',
    label: 'Historical Biblical Realism',
    shortLabel: 'Historical Realism',
    badge: 'Gospels & Narrative',
    description:
      'Museum-grade painterly realism grounded in Ancient Near Eastern & 1st-century Levantine archaeology, textiles, architecture, and topography.',
    mediumDirective:
      'Museum-grade classical oil-on-linen historical Study Bible painting in the tradition of scholarly biblical archaeology plates. Natural golden Mediterranean and Judean sunlight, rich tactile stone, woven wool and linen garments, terracotta, cedarwood, and grounded atmospheric perspective.',
  },
  {
    id: 'archival-plate',
    label: 'Study Bible Engraving',
    shortLabel: 'Archival Engraving',
    badge: 'Classic Folio Plate',
    description:
      'Crisp 19th-century archaeological folio engraving & tinted lithograph with fine crosshatching, architectural depth, and warm sepia chiaroscuro.',
    mediumDirective:
      'Fine 19th-century scholarly Study Bible folio plate in crisp copperplate engraving and softly tinted warm sepia-and-slate lithograph. Masterful chiaroscuro light, delicate crosshatching, authentic Levantine architectural and landscape fidelity.',
  },
  {
    id: 'symbolic-study',
    label: 'Symbolic Study Illustration',
    shortLabel: 'Symbolic Study',
    badge: 'Doctrinal & Poetic',
    description:
      'Reverent typological Study Bible emblems—vine & branches, bronze altar, shepherd staff, lampstand, Mount Zion, parchment scroll—for doctrinal passages.',
    mediumDirective:
      'Reverent, museum-quality typological Study Bible still-life and symbolic landscape illustration. Expresses theological meaning through grounded biblical emblems (olive vine, stone altar, brass lampstand, shepherd staff, clay vessel, Mount Zion light) in warm parchment, deep indigo-teal, and burnished gold tones without literal modern clutter.',
  },
];

export const REFINEMENT_CHIPS: string[] = [
  'Soft dawn light',
  'Wider geographical landscape',
  'Closer contemplative detail',
  'Warmer museum earth tones',
  'Purely symbolic & landscape focus',
];

const NARRATIVE_SLUGS = new Set([
  'genesis',
  'exodus',
  'leviticus',
  'numbers',
  'deuteronomy',
  'joshua',
  'judges',
  'ruth',
  '1-samuel',
  '2-samuel',
  '1-kings',
  '2-kings',
  '1-chronicles',
  '2-chronicles',
  'ezra',
  'nehemiah',
  'esther',
  'jonah',
  'daniel',
  'matthew',
  'mark',
  'luke',
  'john',
  'acts',
]);

const POETRY_SLUGS = new Set([
  'job',
  'psalms',
  'proverbs',
  'ecclesiastes',
  'song-of-solomon',
  'lamentations',
]);

const EPISTLE_SLUGS = new Set([
  'romans',
  '1-corinthians',
  '2-corinthians',
  'galatians',
  'ephesians',
  'philippians',
  'colossians',
  '1-thessalonians',
  '2-thessalonians',
  '1-timothy',
  '2-timothy',
  'titus',
  'philemon',
  'hebrews',
  'james',
  '1-peter',
  '2-peter',
  '1-john',
  '2-john',
  '3-john',
  'jude',
]);

export function classifyBibleBookGenre(bookSlug: string): BibleBookGenre {
  const norm = bookSlug.toLowerCase().trim();
  if (NARRATIVE_SLUGS.has(norm)) return 'narrative';
  if (POETRY_SLUGS.has(norm)) return 'poetry';
  if (EPISTLE_SLUGS.has(norm)) return 'epistle';
  return 'prophecy';
}

export function getRecommendedVisualStyle(
  bookSlug: string,
): Exclude<VisualArtStyle, 'editorial-card'> {
  const genre = classifyBibleBookGenre(bookSlug);
  return genre === 'narrative' ? 'historical-oil' : 'editorial-wash';
}

export function getVisualStyleMeta(
  style: VisualArtStyle,
): VisualStyleMeta {
  return (
    VISUAL_STYLE_CATALOG.find((s) => s.id === style) ||
    VISUAL_STYLE_CATALOG[0]
  );
}

export function formatPassageRef(
  bookName: string,
  chapter: number,
  verseStart: number,
  verseEnd: number,
  isWholeChapter = false,
): string {
  if (isWholeChapter) {
    return `${bookName} ${chapter}`;
  }
  if (verseStart === verseEnd) {
    return `${bookName} ${chapter}:${verseStart}`;
  }
  return `${bookName} ${chapter}:${verseStart}-${verseEnd}`;
}

export function buildGlobalArtGuardrails(
  style: Exclude<VisualArtStyle, 'editorial-card'>,
  aspectRatio: VisualAspectRatio,
): string {
  const meta = getVisualStyleMeta(style);
  const framingNote =
    aspectRatio === '9:16'
      ? 'Vertical 9:16 portrait composition with generous breathing room near the lower edge for quiet atmospheric foreground.'
      : aspectRatio === '16:9'
        ? 'Wide 16:9 horizontal folio composition with balanced panoramic depth.'
        : 'Balanced 1:1 square museum plate composition with clean visual focus.';

  return [
    `MEDIUM & STUDY BIBLE STANDARD: ${meta.mediumDirective}`,
    `COMPOSITION & RATIO: ${framingNote}`,
    'STRICT ART-ONLY RULE: Render PURE ARTWORK ONLY. ZERO text, ZERO letters, ZERO numbers, ZERO captions, ZERO scripture labels, ZERO speech bubbles, ZERO comic panels, ZERO borders or picture frames, ZERO signatures or watermarks anywhere inside the image.',
    'STYLE PROHIBITIONS: NO manga, NO anime, NO comic-book halftones, NO cartoon exaggeration, NO neon sci-fi glow, NO modern clothing, NO glossy CGI fantasy armor.',
    'HISTORICAL & CULTURAL FIDELITY: Depict people, architecture, textiles, pottery, flora, and landscapes with grounded Ancient Near Eastern, Mediterranean, and 1st-century Levantine accuracy (authentic Semitic/Middle Eastern complexions, unbleached woven wool and linen, rough-hewn limestone and mudbrick, Judean hills, olive groves, arid valleys, oil lamps).',
    'THEOLOGICAL REVERENCE: Never depict God the Father or the Holy Spirit as an anthropomorphic human figure. Convey divine presence, glory, providence, or anointing through reverent natural and biblical symbolism—radiant shafts of morning light, cloud and fire, golden lampstand glow, still waters, sanctuary architecture, or serene atmospheric awe.',
  ].join('\n');
}

export interface VisualSpecInput {
  bookSlug: string;
  bookName: string;
  chapter: number;
  verses: BibleVerse[];
  mode: 'passage' | 'storyboard';
  verseStart: number;
  verseEnd: number;
  style: Exclude<VisualArtStyle, 'editorial-card'>;
  aspectRatio: VisualAspectRatio;
  chapterSummary?: string;
  teachings?: BiblePassageTeaching[];
  userRefinement?: string;
}

export interface VisualSpecDraft {
  chapterTitle: string;
  historicalSetting: string;
  visualContinuityGuide: string;
  panels: Omit<BibleVisualPanel, 'mediaKey'>[];
  usedAiDirector: boolean;
}

function clampVerseRange(verses: BibleVerse[], start: number, end: number): [number, number] {
  if (verses.length === 0) return [Math.max(1, start), Math.max(1, end)];
  const minV = verses[0].v;
  const maxV = verses[verses.length - 1].v;
  const s = Math.min(Math.max(minV, start), maxV);
  const e = Math.min(Math.max(s, end), maxV);
  return [s, e];
}

function joinVersesText(verses: BibleVerse[], start: number, end: number): string {
  return verses
    .filter((v) => v.v >= start && v.v <= end)
    .map((v) => (start === end ? v.text : `${v.v} ${v.text}`))
    .join(' ')
    .trim();
}

export function buildLocalVisualSpec(input: VisualSpecInput): VisualSpecDraft {
  const {
    bookSlug,
    bookName,
    chapter,
    verses,
    mode,
    style,
    aspectRatio,
    chapterSummary,
    teachings,
    userRefinement,
  } = input;

  const genre = classifyBibleBookGenre(bookSlug);
  const guardrails = buildGlobalArtGuardrails(style, aspectRatio);
  const [safeStart, safeEnd] = clampVerseRange(verses, input.verseStart, input.verseEnd);
  const teachingNote = teachings?.[0]
    ? `Theological emphasis from RCN Academy (${teachings[0].teacherFull}): ${teachings[0].title} — ${teachings[0].summary}`
    : chapterSummary || '';

  const historicalSetting =
    genre === 'narrative'
      ? `Ancient Levantine / Biblical historical setting for ${bookName} ${chapter}, rendered with archaeological fidelity to period terrain, stone architecture, and woven garments.`
      : genre === 'poetry'
        ? `Contemplative biblical landscape and sanctuary atmosphere evoking the Hebrew poetic imagery of ${bookName} ${chapter}.`
        : genre === 'epistle'
          ? `1st-century Mediterranean & biblical typological visual setting translating the apostolic doctrine of ${bookName} ${chapter} into grounded, reverent imagery.`
          : `Solemn Ancient Near Eastern prophetic vision grounded in classical Study Bible visual symbolism for ${bookName} ${chapter}.`;

  const visualContinuityGuide = `Consistent ${getVisualStyleMeta(style).label} brushwork, harmonious warm parchment/earth/gold palette, natural golden-hour light, and authentic historical textiles across every plate.`;

  if (mode === 'passage' || verses.length < 4) {
    const verseText = joinVersesText(verses, safeStart, safeEnd);
    const ref = formatPassageRef(bookName, chapter, safeStart, safeEnd);
    const caption =
      teachings?.[0]?.title
        ? `${ref} — ${teachings[0].title}`
        : `Study Plate for ${ref}`;

    const sceneBrief = [
      `Illustrate the biblical passage ${ref} ("${verseText.slice(0, 420)}") as a single refined Study Bible plate.`,
      `Setting: ${historicalSetting}`,
      teachingNote ? `Context: ${teachingNote.slice(0, 260)}` : '',
      userRefinement?.trim() ? `Reader art direction: ${userRefinement.trim()}` : '',
      guardrails,
    ]
      .filter(Boolean)
      .join('\n\n');

    return {
      chapterTitle: `${ref} · Study Plate`,
      historicalSetting,
      visualContinuityGuide,
      panels: [
        {
          index: 0,
          verseStart: safeStart,
          verseEnd: safeEnd,
          verseRef: ref,
          verseText,
          caption,
          sceneBrief,
        },
      ],
      usedAiDirector: false,
    };
  }

  // Chronological 4-plate Study Bible sequence across the whole chapter
  const panelCount = 4;
  const total = verses.length;
  const panels: Omit<BibleVisualPanel, 'mediaKey'>[] = [];
  const beatLabels = [
    'Opening Setting & Call',
    'Unfolding Movement',
    'Turning Point & Illumination',
    'Resolution & Promise',
  ];

  for (let i = 0; i < panelCount; i += 1) {
    const startIdx = Math.floor((i * total) / panelCount);
    const endIdx = Math.max(startIdx, Math.floor(((i + 1) * total) / panelCount) - 1);
    const slice = verses.slice(startIdx, endIdx + 1);
    const vStart = slice[0]?.v ?? 1;
    const vEnd = slice[slice.length - 1]?.v ?? vStart;
    const ref = formatPassageRef(bookName, chapter, vStart, vEnd);
    const fullText = slice.map((v) => `${v.v} ${v.text}`).join(' ');
    const excerpt = slice
      .slice(0, 3)
      .map((v) => v.text)
      .join(' ')
      .slice(0, 340);

    panels.push({
      index: i,
      verseStart: vStart,
      verseEnd: vEnd,
      verseRef: ref,
      verseText: fullText.length > 420 ? `${fullText.slice(0, 417).trimEnd()}…` : fullText,
      caption: `Plate ${i + 1}: ${beatLabels[i]} (${ref})`,
      sceneBrief: [
        `Study Bible Chapter Storyboard — Plate ${i + 1} of 4 (${beatLabels[i]}) for ${ref}.`,
        `Scripture beat: "${excerpt}"`,
        `Historical setting: ${historicalSetting}`,
        `Continuity guide: ${visualContinuityGuide}`,
        teachingNote && i === 0 ? `Chapter context: ${teachingNote.slice(0, 220)}` : '',
        userRefinement?.trim() ? `Reader art direction: ${userRefinement.trim()}` : '',
        guardrails,
      ]
        .filter(Boolean)
        .join('\n\n'),
    });
  }

  return {
    chapterTitle: `${bookName} ${chapter} · Illustrated Study Sequence`,
    historicalSetting,
    visualContinuityGuide,
    panels,
    usedAiDirector: false,
  };
}

const SCENE_DIRECTOR_SCHEMA = Schema.object({
  properties: {
    chapterTitle: Schema.string({
      description: 'Dignified 3 to 7 word Study Bible plate title.',
    }),
    historicalSetting: Schema.string({
      description: 'Concise 1-2 sentence historical, geographical, and cultural setting.',
    }),
    visualContinuityGuide: Schema.string({
      description:
        'Consistent palette, natural lighting, period garments, and visual motifs shared across panels.',
    }),
    panels: Schema.array({
      items: Schema.object({
        properties: {
          verseStart: Schema.integer(),
          verseEnd: Schema.integer(),
          caption: Schema.string({
            description: 'Short scholarly Study Bible caption (5 to 12 words).',
          }),
          sceneBrief: Schema.string({
            description:
              'Rich purely visual art-direction prompt describing subject, environment, period attire/objects, lighting, mood, and framing with ZERO text or labels.',
          }),
        },
      }),
    }),
  },
});

export async function draftVisualSpec(input: VisualSpecInput): Promise<VisualSpecDraft> {
  const localSpec = buildLocalVisualSpec(input);
  const runtime = await getFirebaseAiRuntime();
  if (!runtime.ready || !runtime.app) {
    return localSpec;
  }

  try {
    const ai = getAI(runtime.app, { backend: new GoogleAIBackend() });
    const textModel = runtime.model || DEFAULT_GEMINI_MODEL;
    const model = getGenerativeModel(ai, {
      model: textModel,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: SCENE_DIRECTOR_SCHEMA,
        maxOutputTokens: 1800,
      },
    });

    const [safeStart, safeEnd] = clampVerseRange(input.verses, input.verseStart, input.verseEnd);
    const panelTargetCount = input.mode === 'storyboard' ? 4 : 1;
    const genre = classifyBibleBookGenre(input.bookSlug);
    const styleMeta = getVisualStyleMeta(input.style);

    const kjvSource =
      input.mode === 'storyboard'
        ? input.verses.map((v) => `v.${v.v} ${v.text}`).join('\n').slice(0, 6000)
        : input.verses
            .filter((v) => v.v >= safeStart && v.v <= safeEnd)
            .map((v) => `v.${v.v} ${v.text}`)
            .join('\n');

    const teachingNotes = (input.teachings || [])
      .slice(0, 2)
      .map((t) => `- ${t.teacherFull} on "${t.title}": ${t.summary}`)
      .join('\n');

    const directorPrompt = [
      'You are the Senior Art Director for a prestigious illustrated Study Bible edition (grounded historical archaeology, classical museum painting, fine pen-and-ink wash, and reverent biblical symbolism — NEVER manga, anime, or cartoons).',
      `Book & Chapter: ${input.bookName} ${input.chapter} (Genre: ${genre}).`,
      `Target Scope: ${
        input.mode === 'storyboard'
          ? `Whole chapter broken into EXACTLY 4 chronological visual Study Bible plates covering verses ${input.verses[0]?.v ?? 1}–${input.verses[input.verses.length - 1]?.v ?? 1}.`
          : `Single Study Bible plate for ${formatPassageRef(input.bookName, input.chapter, safeStart, safeEnd)} (EXACTLY 1 panel).`
      }`,
      `Chosen Visual Medium: ${styleMeta.label} — ${styleMeta.mediumDirective}`,
      input.chapterSummary ? `Chapter Overview: ${input.chapterSummary}` : '',
      teachingNotes ? `RCN Academy Study Notes:\n${teachingNotes}` : '',
      input.userRefinement?.trim() ? `Reader Direction: ${input.userRefinement.trim()}` : '',
      '',
      'KJV SCRIPTURE TEXT:',
      kjvSource,
      '',
      'REQUIREMENTS:',
      `1. Return EXACTLY ${panelTargetCount} item(s) in "panels".`,
      '2. Every sceneBrief must describe ONLY visual imagery (never ask for text, letters, banners, speech bubbles, verse numbers, or frames inside the image).',
      '3. Maintain authentic Ancient Near Eastern / Levantine historical fidelity (realistic Middle Eastern skin tones, woven wool/linen robes, stone/mudbrick architecture, Mediterranean/Judean flora & geography).',
      '4. For epistles, psalms, or unseen divine action, translate theological metaphors into dignified biblical emblems, landscapes, or contemplative 1st-century study/sanctuary scenes—never depict God the Father or the Holy Spirit anthropomorphically.',
      '5. For 4-panel chapter storyboards, keep protagonist appearance, garments, lighting mood, and palette cohesive in visualContinuityGuide and every sceneBrief.',
    ]
      .filter(Boolean)
      .join('\n');

    const res = await model.generateContent(directorPrompt);
    const rawJson = res.response.text();
    const parsed = JSON.parse(rawJson) as {
      chapterTitle?: string;
      historicalSetting?: string;
      visualContinuityGuide?: string;
      panels?: {
        verseStart?: number;
        verseEnd?: number;
        caption?: string;
        sceneBrief?: string;
      }[];
    };

    if (!parsed?.panels || !Array.isArray(parsed.panels) || parsed.panels.length === 0) {
      return localSpec;
    }

    const guardrails = buildGlobalArtGuardrails(input.style, input.aspectRatio);
    const continuity = parsed.visualContinuityGuide?.trim() || localSpec.visualContinuityGuide;
    const setting = parsed.historicalSetting?.trim() || localSpec.historicalSetting;

    const normalizedPanels: Omit<BibleVisualPanel, 'mediaKey'>[] = parsed.panels
      .slice(0, panelTargetCount)
      .map((p, idx) => {
        const fallbackPanel = localSpec.panels[idx] || localSpec.panels[0];
        const [vStart, vEnd] =
          input.mode === 'passage'
            ? [safeStart, safeEnd]
            : clampVerseRange(
                input.verses,
                Number(p.verseStart) || fallbackPanel.verseStart,
                Number(p.verseEnd) || fallbackPanel.verseEnd,
              );
        const verseRef = formatPassageRef(input.bookName, input.chapter, vStart, vEnd);
        const rawVerseText = joinVersesText(input.verses, vStart, vEnd);
        const verseText =
          input.mode === 'storyboard' && rawVerseText.length > 420
            ? `${rawVerseText.slice(0, 417).trimEnd()}…`
            : rawVerseText || fallbackPanel.verseText;

        const refinedBrief = [
          (p.sceneBrief || fallbackPanel.sceneBrief).trim(),
          `Historical Setting: ${setting}`,
          `Series Continuity: ${continuity}`,
          input.userRefinement?.trim() ? `Additional Direction: ${input.userRefinement.trim()}` : '',
          guardrails,
        ]
          .filter(Boolean)
          .join('\n\n');

        return {
          index: idx,
          verseStart: vStart,
          verseEnd: vEnd,
          verseRef,
          verseText,
          caption: (p.caption || fallbackPanel.caption).trim(),
          sceneBrief: refinedBrief,
        };
      });

    return {
      chapterTitle: parsed.chapterTitle?.trim() || localSpec.chapterTitle,
      historicalSetting: setting,
      visualContinuityGuide: continuity,
      panels: normalizedPanels,
      usedAiDirector: true,
    };
  } catch {
    return localSpec;
  }
}

// Gentle per-browser daily usage counter (high default for solo study, easily resettable)
const QUOTA_STORAGE_KEY = 'rcn_visual_daily_quota_v1';

interface QuotaRecord {
  date: string;
  count: number;
}

function todayLocalKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getDailyVisualQuota(limit = DEFAULT_IMAGE_DAILY_LIMIT): {
  used: number;
  limit: number;
  remaining: number;
} {
  const today = todayLocalKey();
  try {
    const raw = localStorage.getItem(QUOTA_STORAGE_KEY);
    if (!raw) return { used: 0, limit, remaining: limit };
    const parsed = JSON.parse(raw) as QuotaRecord;
    if (parsed.date !== today || !Number.isFinite(parsed.count)) {
      return { used: 0, limit, remaining: limit };
    }
    const used = Math.max(0, Math.floor(parsed.count));
    return { used, limit, remaining: Math.max(0, limit - used) };
  } catch {
    return { used: 0, limit, remaining: limit };
  }
}

export function incrementDailyVisualQuota(panelsGenerated = 1): void {
  const today = todayLocalKey();
  const current = getDailyVisualQuota(9999);
  const next: QuotaRecord = { date: today, count: current.used + Math.max(1, panelsGenerated) };
  try {
    localStorage.setItem(QUOTA_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function resetDailyVisualQuota(): void {
  try {
    localStorage.removeItem(QUOTA_STORAGE_KEY);
  } catch {
    // ignore
  }
}

async function compressImageBlob(rawBlob: Blob): Promise<Blob> {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return rawBlob;
  }
  const objectUrl = URL.createObjectURL(rawBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawBlob;
    ctx.drawImage(img, 0, 0, w, h);

    const compressed = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (b) => resolve(b),
        'image/webp',
        0.86,
      );
    });
    if (compressed && compressed.size > 0 && compressed.size < rawBlob.size) {
      return compressed;
    }
    return rawBlob;
  } catch {
    return rawBlob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface GeneratedVisualResult {
  spec: VisualSpecDraft;
  panels: BibleVisualPanel[];
  modelUsed: string;
}

export interface GenerateVisualProgress {
  stage: 'directing' | 'illustrating';
  panelIndex: number;
  panelTotal: number;
  message: string;
}

export async function generateBibleVisualPanels(
  input: VisualSpecInput,
  options?: {
    onProgress?: (progress: GenerateVisualProgress) => void;
    signal?: AbortSignal;
  },
): Promise<GeneratedVisualResult> {
  const runtime = await getFirebaseAiRuntime();
  if (!runtime.ready || !runtime.app) {
    throw new Error(
      runtime.reason === 'offline'
        ? 'You are currently offline. Switch to the Instant Editorial Card studio (works 100% offline) or reconnect to generate AI Study Bible illustrations.'
        : 'Live Firebase AI is not configured in this local preview. Deploy to Firebase Hosting or use Instant Editorial Card mode right now.',
    );
  }

  if (!runtime.imageGenEnabled) {
    throw new Error(
      'AI Illustration generation is paused in Remote Config. You can still design and export Instant Editorial Verse Cards offline.',
    );
  }

  const neededPanels = input.mode === 'storyboard' ? 4 : 1;
  const quota = getDailyVisualQuota(runtime.imageDailyLimit);
  if (quota.remaining < neededPanels) {
    throw new Error(
      `Daily study plate counter reached (${quota.used}/${quota.limit}). Reset your local daily counter or switch to Instant Editorial Card mode.`,
    );
  }

  options?.onProgress?.({
    stage: 'directing',
    panelIndex: 0,
    panelTotal: neededPanels,
    message:
      input.mode === 'storyboard'
        ? `Drafting 4-plate historical Study Bible sequence for ${input.bookName} ${input.chapter}…`
        : `Drafting grounded Study Bible scene brief for ${formatPassageRef(input.bookName, input.chapter, input.verseStart, input.verseEnd)}…`,
  });

  const spec = await draftVisualSpec(input);
  if (options?.signal?.aborted) {
    throw new Error('Generation cancelled.');
  }

  const ai = getAI(runtime.app, { backend: new GoogleAIBackend() });
  const imageCandidates = buildImageModelCandidates(runtime.imageModel);
  // Lock 1K resolution (~$0.0336/img) & user-selected aspectRatio natively so
  // gemini-nano-banana-3 honors 1:1, 9:16, and 16:9 instead of defaulting to 16:9.
  const panelGenerationConfig: ImageGenerationConfig = {
    responseModalities: [ResponseModality.IMAGE],
    imageConfig: {
      aspectRatio: input.aspectRatio,
      imageSize: '1K',
    },
  };

  let activeImageModelName = imageCandidates[0];
  const outputPanels: BibleVisualPanel[] = [];
  let referenceInlinePart: { data: string; mimeType: string } | null = null;
  const batchStamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  for (let i = 0; i < spec.panels.length; i += 1) {
    if (options?.signal?.aborted) {
      throw new Error('Generation cancelled.');
    }

    const panel = spec.panels[i];
    options?.onProgress?.({
      stage: 'illustrating',
      panelIndex: i + 1,
      panelTotal: spec.panels.length,
      message:
        spec.panels.length > 1
          ? i === 0
            ? `Illustrating Plate 1 of ${spec.panels.length} (establishing Study Bible palette)…`
            : `Illustrating Plate ${i + 1} of ${spec.panels.length} (matching Plate 1 continuity)…`
          : `Illustrating Study Bible plate (${getVisualStyleMeta(input.style).shortLabel})…`,
    });

    const parts: Part[] = [];
    if (referenceInlinePart && i > 0) {
      parts.push({
        inlineData: {
          data: referenceInlinePart.data,
          mimeType: referenceInlinePart.mimeType,
        },
      });
      parts.push({
        text: [
          'VISUAL CONTINUITY REFERENCE: The attached image is Plate 1 from this exact Study Bible chapter sequence.',
          'Preserve the exact same painting/ink-and-wash medium, color temperature, brushwork, lighting mood, architectural stonework, and any recurring biblical figures/garments while illustrating the next verse beat below.',
          '',
          panel.sceneBrief,
        ].join('\n'),
      });
    } else {
      parts.push({ text: panel.sceneBrief });
    }

    // Try fallback candidates on Panel 1, then lock the winning model across Panels 2-4 for cohesive style
    const candidatesForPanel = i === 0 ? imageCandidates : [activeImageModelName];
    let imgPart: { data: string; mimeType: string } | null = null;
    const panelAttempts: string[] = [];

    for (const candidate of candidatesForPanel) {
      try {
        const imageModel = getGenerativeModel(ai, {
          model: candidate,
          generationConfig: panelGenerationConfig,
        });
        const result = await imageModel.generateContent({
          contents: [{ role: 'user', parts }],
        });
        const extracted = extractImageInlinePart(result.response);
        if (extracted.inlineData) {
          imgPart = extracted.inlineData;
          activeImageModelName = candidate;
          break;
        }
        panelAttempts.push(`${candidate}: ${extracted.noImageReason || 'No inline image returned.'}`);
      } catch (err) {
        const info = formatFirebaseAiError(err);
        if (info.isAppCheck) {
          throw new Error(
            `Firebase App Check verification blocked this browser session. Reload in a standard browser and try again. ${info.summary}`,
          );
        }
        if (info.isBillingOrQuota) {
          throw new Error(
            `AI image model (${candidate}) returned a billing or quota error. Confirm Firebase Blaze billing and AI Studio prepayment credits on antigravity-68c54, or use Instant Editorial Card mode offline. ${info.summary}`,
          );
        }
        if (info.isPermission) {
          throw new Error(
            `AI image model (${candidate}) denied access for this project configuration. ${info.summary}`,
          );
        }
        panelAttempts.push(`${candidate}: ${info.summary}`);
      }
    }

    if (!imgPart) {
      throw new Error(
        panelAttempts.length > 0
          ? `Could not generate Plate ${i + 1}: ${panelAttempts.join(' | ')}`
          : `The image model did not return artwork for Plate ${i + 1}. Try adjusting the style or switching to Symbolic Study Illustration.`,
      );
    }

    if (i === 0) {
      referenceInlinePart = imgPart;
    }

    const rawBlob = base64ToBlob(imgPart.data, imgPart.mimeType);
    const storedBlob = await compressImageBlob(rawBlob);
    const mediaKey = `vis-${input.bookSlug}-${input.chapter}-${batchStamp}-p${i}`;
    await saveVisualBlob(mediaKey, storedBlob);
    incrementDailyVisualQuota(1);

    outputPanels.push({
      ...panel,
      mediaKey,
    });
  }

  return {
    spec,
    panels: outputPanels,
    modelUsed: activeImageModelName,
  };
}
