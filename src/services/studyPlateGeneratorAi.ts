import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  ResponseModality,
  Schema,
  type Part,
} from 'firebase/ai';
import { parseScriptureRef } from '../data/bibleLoader';
import type {
  BiblePassageTeaching,
  BibleVerse,
  BiblicalPersonProfile,
  BiblicalPlaceRecord,
  CustomStudyResourceRecord,
  StudyChartRow,
  StudyDiagramHotspot,
  StudyPlateFinish,
  StudyPlateFormat,
  StudyResourceAnchor,
} from '../data/types';
import {
  base64ToBlob,
  blobToDataUrl,
  loadVisualBlob,
} from '../state/mediaStore';
import {
  classifyBibleBookGenre,
  formatPassageRef,
  getDailyVisualQuota,
  incrementDailyVisualQuota,
} from './bibleVisualizerAi';
import {
  buildImageModelCandidates,
  DEFAULT_GEMINI_MODEL,
  extractImageInlinePart,
  FALLBACK_GEMINI_MODELS,
  formatFirebaseAiError,
  getFirebaseAiRuntime,
  type ImageGenerationConfig,
} from './firebaseAi';
import {
  buildCanonicalPlateId,
  fetchSharedStudyPlateById,
  loadStudyPlateImageUrl,
  mediaKeyForPlate,
  publishSharedStudyPlate,
  updateSharedStudyPlate,
} from './sharedStudyPlateStore';

export interface StudyPlateFormatMeta {
  id: StudyPlateFormat;
  label: string;
  shortLabel: string;
  badge: string;
  description: string;
  usesImageModel: boolean;
}

export const STUDY_PLATE_FORMATS: StudyPlateFormatMeta[] = [
  {
    id: 'artifact',
    label: 'Museum Artifact Plate',
    shortLabel: 'Artifact Plate',
    badge: 'White-Ground Object',
    description:
      'Crisp isolated museum study plate of a biblical object, garment, vessel, weapon, or furnishing with dimensions & craft notes.',
    usesImageModel: true,
  },
  {
    id: 'annotated-diagram',
    label: 'Annotated Study Diagram',
    shortLabel: 'Annotated Diagram',
    badge: 'Numbered Hotspots',
    description:
      'Clean zero-text architectural or visionary cutaway plate enhanced with clickable numbered hotspots & KJV cross-references.',
    usesImageModel: true,
  },
  {
    id: 'historical-scene',
    label: 'Historical / Biblical Scene',
    shortLabel: 'Historical Scene',
    badge: 'Archaeological Plate',
    description:
      'Grounded Ancient Near Eastern or 1st-century Levantine museum painting or ink-and-wash study illustration of a passage.',
    usesImageModel: true,
  },
  {
    id: 'study-chart',
    label: 'Interactive Study Chart',
    shortLabel: 'Study Chart',
    badge: 'Fast · Zero Image Cost',
    description:
      'Structured comparison table or chronological sequence with live clickable KJV verse links (ideal for epistles & lists).',
    usesImageModel: false,
  },
];

export interface StudyPlateFinishMeta {
  id: StudyPlateFinish;
  label: string;
  directive: string;
}

export const STUDY_PLATE_FINISHES: StudyPlateFinishMeta[] = [
  {
    id: 'museum-white',
    label: 'White-Ground Museum Plate',
    directive:
      'Museum-grade scholarly Study Bible technical illustration isolated cleanly on a pure solid white (#FFFFFF) background with subtle soft natural contact shadow beneath, fine archival ink linework with realistic hand-tinted watercolor/gouache shading (matching ESV Study Bible / National Geographic archaeological artifact plates).',
  },
  {
    id: 'editorial-wash',
    label: 'Editorial Ink & Wash',
    directive:
      'Classical illustrated Study Bible plate rendered in crisp archival sepia pen-and-ink linework and delicate translucent watercolor washes (warm vellum parchment, olive earth, muted forest teal, antique gold ochre). Calm scholarly dignity, restrained museum brushwork.',
  },
  {
    id: 'historical-oil',
    label: 'Historical Biblical Realism',
    directive:
      'Museum-grade classical oil-on-linen historical Study Bible painting grounded in Ancient Near Eastern & 1st-century Levantine archaeology, authentic Middle Eastern attire, limestone architecture, terracotta, cedarwood, and natural Mediterranean light.',
  },
  {
    id: 'archival-plate',
    label: 'Study Bible Engraving',
    directive:
      'Crisp 19th-century scholarly Study Bible folio copperplate engraving and softly tinted warm sepia-and-slate lithograph with architectural precision and balanced chiaroscuro shading.',
  },
];

export const PLATE_FOCUS_SUGGESTIONS: string[] = [
  'Pure white background, museum object focus',
  'Architectural cutaway showing interior detail',
  'Highlight prophetic symbolism reverently',
  'Wider historical Levantine setting',
];

const ARTIFACT_KEYWORDS =
  /\b(table|ark|lampstand|candlestick|altar|laver|ephod|breastplate|breastpiece|garment|robe|coat|scroll|book|harp|trumpet|shofar|sling|stones?|sword|shield|helmet|spear|bow|chariot|jar|pitcher|vessel|cup|bowl|lamp|oil|staff|rod|crown|ring|coin|shekel|denarius|talent|censer|incense|hyssop|scroll|tablet|stone|pillar|yoke|plough|sickle|net|boat|ship|alabaster|ointment|crown of thorns|cross|towel|basin|trowel|plumbline|basket|figs|olive|vine|fig tree|mustard|seed|pearl)\b/i;

const DIAGRAM_KEYWORDS =
  /\b(image|statue|head of fine gold|breast and his arms|belly and his thighs|legs of iron|wheels?|living creatures|cherubims?|seraphims?|temple|tabernacle|sanctuary|court|gate|wall|tower|cubits?|reeds?|length|breadth|height|story|stories|chambers?|city|foursquare|foundations?|twelve gates|throne|sea of glass|seven lamps|armor|armour|whole armour|beast|horns?|ten horns|vineyard|watchtower|winepress|ladder|vision)\b/i;

const CHART_KEYWORDS =
  /\b(blessed are|fruit of the spirit|works of the flesh|gifts|diversities|commandments?|beatitudes?|seven|genealogy|begat|generations?|covenant|contrast|neither|but the fruit|now the works|add to your faith|virtue|knowledge|temperance|patience|godliness|charity)\b/i;

export function recommendStudyPlateFormat(
  bookSlug: string,
  verseText: string,
): StudyPlateFormat {
  const genre = classifyBibleBookGenre(bookSlug);
  if (DIAGRAM_KEYWORDS.test(verseText)) return 'annotated-diagram';
  if (ARTIFACT_KEYWORDS.test(verseText)) return 'artifact';
  if (genre === 'epistle' || CHART_KEYWORDS.test(verseText)) return 'study-chart';
  return 'historical-scene';
}

export function defaultFinishForFormat(format: StudyPlateFormat): StudyPlateFinish {
  if (format === 'artifact' || format === 'annotated-diagram') return 'museum-white';
  if (format === 'historical-scene') return 'historical-oil';
  return 'editorial-wash';
}

function getFinishDirective(finish: StudyPlateFinish): string {
  return (
    STUDY_PLATE_FINISHES.find((f) => f.id === finish)?.directive ||
    STUDY_PLATE_FINISHES[0].directive
  );
}

export function buildStudyPlateArtGuardrails(
  format: StudyPlateFormat,
  finish: StudyPlateFinish,
): string {
  const formatSpecific =
    format === 'artifact'
      ? 'ISOLATED ARTIFACT FRAMING: Center the biblical object cleanly with generous pure white margin on all sides (no busy room backdrop, no modern museum stand, no human faces unless part of an archaeological garment display).'
      : format === 'annotated-diagram'
        ? 'CLEAR DIAGRAM COMPOSITION: Arrange the subject upright and unobstructed on a clean solid white or pale archival parchment ground with distinct, visually separated structural parts so numbered interactive callouts can be placed cleanly over each region.'
        : 'BALANCED STUDY PLATE FRAMING: Clean horizontal 4:3 museum plate composition with serene focal depth and authentic period setting.';

  return [
    `MEDIUM & FINISH: ${getFinishDirective(finish)}`,
    formatSpecific,
    'STRICT ZERO-TEXT RULE: Render PURE ARTWORK ONLY. ZERO text, ZERO letters, ZERO numbers, ZERO arrows, ZERO callout lines, ZERO captions, ZERO borders, ZERO watermarks anywhere inside the image. Our app renders all interactive numbered badges and scholarly labels cleanly over the artwork.',
    'STYLE PROHIBITIONS: NO manga, NO anime, NO comic halftones, NO cartoon exaggeration, NO neon sci-fi glow, NO modern clothing or plastics.',
    'HISTORICAL & THEOLOGICAL REVERENCE: Ground architecture, clothing, pottery, metalwork, and terrain in Ancient Near Eastern & 1st-century Levantine archaeology. Never depict God the Father or the Holy Spirit as an anthropomorphic human figure; represent divine glory or presence through reverent light, clouds, sanctuary radiance, or biblical symbolism.',
  ].join('\n');
}

export interface GenerateStudyPlateInput {
  bookSlug: string;
  bookName: string;
  chapter: number;
  verses: BibleVerse[];
  verseStart: number;
  verseEnd: number;
  format: StudyPlateFormat;
  finish: StudyPlateFinish;
  userFocus?: string;
  chapterSummary?: string;
  teachings?: BiblePassageTeaching[];
  places?: BiblicalPlaceRecord[];
  people?: BiblicalPersonProfile[];
  forceRegenerate?: boolean;
}

export interface StudyPlateProgress {
  step: number;
  totalSteps: number;
  message: string;
}

export interface GenerateStudyPlateResult {
  record: CustomStudyResourceRecord;
  fromSharedCache: boolean;
  syncedToCloud: boolean;
}

const SCHOLARLY_DIRECTOR_SCHEMA = Schema.object({
  properties: {
    title: Schema.string({
      description: 'Scholarly Study Bible plate title (3 to 8 words, e.g. Nebuchadnezzar’s Four-Kingdom Statue).',
    }),
    subtitle: Schema.string({
      description: 'Concise subtitle naming historical/biblical setting (4 to 10 words).',
    }),
    summary: Schema.string({
      description:
        '2 to 4 concise scholarly Study Bible overview sentences grounded in KJV Scripture, including inline KJV references like Daniel 2:31-35 or Exodus 25:23.',
    }),
    dimensions: Schema.string({
      description: 'Optional biblical measurements or scale if mentioned in text, else empty string.',
    }),
    materialNote: Schema.string({
      description: 'Optional materials, craft, or composition details if mentioned in text, else empty string.',
    }),
    tags: Schema.array({
      items: Schema.string(),
      description: '4 to 8 lowercase search keywords.',
    }),
    relatedRefs: Schema.array({
      items: Schema.string(),
      description: '3 to 5 cross-reference KJV passages formatted as Book Chapter:Verse (e.g. Daniel 7:1-7).',
    }),
    artPrompt: Schema.string({
      description:
        'Pure visual art-direction prompt describing subject, materials, proportions, angle, and lighting with ZERO text, ZERO letters, and ZERO arrows.',
    }),
    hotspots: Schema.array({
      items: Schema.object({
        properties: {
          label: Schema.string({ description: 'Short 2 to 6 word feature name.' }),
          summary: Schema.string({ description: 'Concise 1-2 sentence biblical & historical explanation.' }),
          refs: Schema.array({ items: Schema.string() }),
          visualCue: Schema.string({
            description: 'Exact visible part in the artwork to locate this pin on (e.g. golden head at top of statue).',
          }),
        },
      }),
    }),
    chartLayout: Schema.string({
      description: 'Either "table" or "timeline" (used when format is study-chart).',
    }),
    chartColumns: Schema.array({
      items: Schema.string(),
      description: 'Exactly 3 short column headers when chartLayout is "table".',
    }),
    chartRows: Schema.array({
      items: Schema.object({
        properties: {
          period: Schema.string(),
          title: Schema.string(),
          detail: Schema.string(),
          refs: Schema.array({ items: Schema.string() }),
          badge: Schema.string(),
        },
      }),
    }),
  },
});

const VISION_GROUNDING_SCHEMA = Schema.object({
  properties: {
    points: Schema.array({
      items: Schema.object({
        properties: {
          index: Schema.integer({ description: '0-based index of the requested feature.' }),
          y: Schema.integer({ description: 'Vertical coordinate normalized 0..1000 (0=top, 1000=bottom).' }),
          x: Schema.integer({ description: 'Horizontal coordinate normalized 0..1000 (0=left, 1000=right).' }),
        },
      }),
    }),
  },
});

function validateRelatedAnchors(
  rawRefs: string[],
  primaryChapterId: string,
): StudyResourceAnchor[] {
  const out: StudyResourceAnchor[] = [];
  const seen = new Set<string>();
  for (const raw of rawRefs || []) {
    const parsed = parseScriptureRef(String(raw || '').trim());
    if (!parsed) continue;
    const chId = `${parsed.bookSlug}-${parsed.chapter}`;
    const key = `${chId}:${parsed.verseStart ?? 0}-${parsed.verseEnd ?? 0}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      chapterId: chId,
      verseStart: parsed.verseStart ?? undefined,
      verseEnd: parsed.verseEnd ?? parsed.verseStart ?? undefined,
      label: parsed.ref,
    });
    if (out.length >= 6) break;
  }
  return out.filter((a) => a.chapterId !== primaryChapterId || out.length <= 5);
}

function validateRefStrings(rawRefs: string[] | undefined, fallbackRef: string): string[] {
  const valid: string[] = [];
  for (const r of rawRefs || []) {
    const parsed = parseScriptureRef(String(r || '').trim());
    if (parsed && !valid.includes(parsed.ref)) valid.push(parsed.ref);
    if (valid.length >= 4) break;
  }
  return valid.length > 0 ? valid : [fallbackRef];
}

function clampCoord(n: number, fallback: number): number {
  if (!Number.isFinite(n)) return fallback;
  return Math.max(85, Math.min(915, Math.round(n)));
}

async function compressToWebp(rawBlob: Blob): Promise<Blob> {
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
    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawBlob;
    ctx.drawImage(img, 0, 0, w, h);
    const out = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', 0.84),
    );
    return out && out.size > 0 ? out : rawBlob;
  } catch {
    return rawBlob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function locateHotspotsWithVision(
  aiApp: NonNullable<Awaited<ReturnType<typeof getFirebaseAiRuntime>>['app']>,
  textModelName: string,
  imageBase64: string,
  imageMimeType: string,
  draftHotspots: { label: string; summary: string; refs: string[]; visualCue: string }[],
  fallbackRef: string,
): Promise<StudyDiagramHotspot[]> {
  // Deterministic well-spaced fallback layout if vision localization fails
  const defaultPoints = (idx: number, total: number): [number, number] => {
    const y = Math.round(160 + ((idx + 0.5) / Math.max(1, total)) * 680);
    const x = idx % 2 === 0 ? 440 : 560;
    return [x, y];
  };

  if (draftHotspots.length === 0) return [];

  try {
    const ai = getAI(aiApp, { backend: new GoogleAIBackend() });
    const model = getGenerativeModel(ai, {
      model: textModelName,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: VISION_GROUNDING_SCHEMA,
        maxOutputTokens: 700,
      },
    });

    const listText = draftHotspots
      .map((h, i) => `${i}: "${h.label}" — visual cue: ${h.visualCue || h.summary}`)
      .join('\n');

    const prompt = [
      'Locate each numbered feature on this Study Bible illustration.',
      'Return normalized [y, x] coordinates on a 0..1000 scale (y=0 top edge, y=1000 bottom edge; x=0 left edge, x=1000 right edge) pointing cleanly onto the center of each visual feature.',
      'Keep points comfortably inside the image (85..915) and separated so numbered badges do not stack directly on top of one another.',
      '',
      'FEATURES TO LOCATE:',
      listText,
    ].join('\n');

    const res = await model.generateContent({
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { data: imageBase64, mimeType: imageMimeType } },
            { text: prompt },
          ],
        },
      ],
    });

    const parsed = JSON.parse(res.response.text()) as {
      points?: { index?: number; x?: number; y?: number }[];
    };
    const byIdx = new Map<number, { x: number; y: number }>();
    for (const pt of parsed?.points || []) {
      if (typeof pt.index === 'number') {
        byIdx.set(pt.index, {
          x: Number(pt.x),
          y: Number(pt.y),
        });
      }
    }

    return draftHotspots.slice(0, 6).map((h, idx) => {
      const [fx, fy] = defaultPoints(idx, draftHotspots.length);
      const found = byIdx.get(idx);
      return {
        id: `hs-${idx + 1}`,
        num: idx + 1,
        label: h.label.slice(0, 80),
        summary: h.summary.slice(0, 320),
        refs: validateRefStrings(h.refs, fallbackRef),
        x: clampCoord(found?.x ?? fx, fx),
        y: clampCoord(found?.y ?? fy, fy),
      };
    });
  } catch {
    return draftHotspots.slice(0, 6).map((h, idx) => {
      const [fx, fy] = defaultPoints(idx, draftHotspots.length);
      return {
        id: `hs-${idx + 1}`,
        num: idx + 1,
        label: h.label.slice(0, 80),
        summary: h.summary.slice(0, 320),
        refs: validateRefStrings(h.refs, fallbackRef),
        x: fx,
        y: fy,
      };
    });
  }
}

export async function generateStudyPlateResource(
  input: GenerateStudyPlateInput,
  options?: {
    onProgress?: (p: StudyPlateProgress) => void;
    signal?: AbortSignal;
  },
): Promise<GenerateStudyPlateResult> {
  const chapterId = `${input.bookSlug}-${input.chapter}`;
  const minV = input.verses[0]?.v ?? 1;
  const maxV = input.verses[input.verses.length - 1]?.v ?? Math.max(1, input.verseEnd);
  const safeStart = Math.max(minV, Math.min(maxV, input.verseStart));
  const safeEnd = Math.max(safeStart, Math.min(maxV, input.verseEnd));
  const anchorLabel = formatPassageRef(input.bookName, input.chapter, safeStart, safeEnd);
  const canonicalId = buildCanonicalPlateId(chapterId, safeStart, safeEnd, input.format);

  const totalSteps =
    input.format === 'study-chart' ? 2 : input.format === 'annotated-diagram' ? 4 : 3;

  // Step 0: Check shared Firestore library FIRST for cross-reader consistency!
  if (!input.forceRegenerate && !input.userFocus?.trim()) {
    options?.onProgress?.({
      step: 1,
      totalSteps,
      message: `Checking shared Study Bible library for ${anchorLabel}…`,
    });
    const existingShared = await fetchSharedStudyPlateById(canonicalId);
    if (existingShared) {
      if (existingShared.hasImage) {
        // Pre-warm local IndexedDB cache immediately
        await loadStudyPlateImageUrl(existingShared);
      }
      return {
        record: existingShared,
        fromSharedCache: true,
        syncedToCloud: true,
      };
    }
  }

  const runtime = await getFirebaseAiRuntime();
  if (!runtime.ready || !runtime.app) {
    throw new Error(
      runtime.reason === 'offline'
        ? 'You are currently offline. Reconnect to generate a new Study Bible plate—any plates already viewed remain cached offline.'
        : 'Live Firebase AI is not configured in this local preview. Open the live Firebase app to generate new Study Bible plates.',
    );
  }

  const usesImage = input.format !== 'study-chart';
  if (usesImage) {
    if (!runtime.imageGenEnabled) {
      throw new Error(
        'AI Study Plate image generation is currently paused in Remote Config. You can still generate Interactive Study Charts.',
      );
    }
    const quota = getDailyVisualQuota(runtime.imageDailyLimit);
    if (quota.remaining < 1) {
      throw new Error(
        `Daily study plate counter reached (${quota.used}/${quota.limit}). Reset your counter or generate an Interactive Study Chart.`,
      );
    }
  }

  if (options?.signal?.aborted) throw new Error('Generation cancelled.');

  // Stage A: Scholarly Research & Art Direction (gemini-3.5-flash-lite structured JSON)
  options?.onProgress?.({
    step: 1,
    totalSteps,
    message: `Researching KJV context & historical details for ${anchorLabel}…`,
  });

  const targetVersesText = input.verses
    .filter((v) => v.v >= safeStart && v.v <= safeEnd)
    .map((v) => `v.${v.v} ${v.text}`)
    .join('\n');
  const surroundingContext = input.verses
    .filter((v) => v.v >= safeStart - 2 && v.v <= safeEnd + 2 && (v.v < safeStart || v.v > safeEnd))
    .map((v) => `v.${v.v} ${v.text}`)
    .join('\n');

  const teachingNotes = (input.teachings || [])
    .slice(0, 2)
    .map((t) => `- ${t.teacherFull}: ${t.title} — ${t.summary}`)
    .join('\n');
  const placesList = (input.places || []).slice(0, 6).map((p) => p.name).join(', ');
  const peopleList = (input.people || []).slice(0, 6).map((p) => p.name).join(', ');

  const ai = getAI(runtime.app, { backend: new GoogleAIBackend() });
  const textCandidates = [
    ...new Set([runtime.model || DEFAULT_GEMINI_MODEL, ...FALLBACK_GEMINI_MODELS]),
  ];

  const formatInstruction =
    input.format === 'artifact'
      ? 'FORMAT: Museum Artifact Plate — focus closely on the key physical biblical artifact, furnishing, garment, or object in the passage, isolated cleanly on pure white ground. Include accurate Dimensions & Materials/Craft notes if grounded in Scripture/archaeology. Return empty hotspots and empty chartRows.'
      : input.format === 'annotated-diagram'
        ? 'FORMAT: Annotated Study Diagram — design a crisp, unobstructed, zero-text visual cutaway or schematic of the structure, vision, or multi-part biblical subject, PLUS 4 to 6 structured hotspots (each with label, summary, KJV refs, and visualCue describing where that part appears on the plate). Return empty chartRows.'
        : input.format === 'study-chart'
          ? 'FORMAT: Interactive Study Chart — do NOT need artwork (leave artPrompt concise). Produce 4 to 10 structured chartRows (table or timeline layout) illuminating the passage with exact KJV cross-references in refs. Return empty hotspots.'
          : 'FORMAT: Historical / Biblical Scene — design a dignified museum-grade historical or geographical Study Bible illustration grounded in Ancient Near Eastern / Levantine archaeology. Return empty hotspots and empty chartRows.';

  const directorPrompt = [
    'You are the Senior Scholar & Art Director for an authoritative illustrated Study Bible (modeled on ESV Study Bible & Life Bible archaeological plates — NEVER comic/manga, NEVER decorative quote posters).',
    `Passage: ${anchorLabel} (Book genre: ${classifyBibleBookGenre(input.bookSlug)}).`,
    formatInstruction,
    input.chapterSummary ? `Chapter Overview: ${input.chapterSummary}` : '',
    placesList ? `Biblical Places Mentioned: ${placesList}` : '',
    peopleList ? `Biblical People Mentioned: ${peopleList}` : '',
    teachingNotes ? `RCN Academy Study Context:\n${teachingNotes}` : '',
    input.userFocus?.trim() ? `Reader Focus Request: ${input.userFocus.trim()}` : '',
    '',
    'PRIMARY KJV PASSAGE:',
    targetVersesText,
    surroundingContext ? `\nSURROUNDING CONTEXT:\n${surroundingContext}` : '',
    '',
    'RULES:',
    '1. Ground every scholarly statement in the KJV text and established biblical archaeology.',
    '2. In "summary", include 2–4 inline KJV citations (e.g. Daniel 2:31-35; Daniel 7:1-7) so our reader renders clickable KJV links.',
    '3. In "artPrompt", describe PURE VISUAL IMAGERY ONLY — never ask for text, labels, numbers, letters, banners, or arrows inside the image.',
    '4. Never depict God the Father or the Holy Spirit as an anthropomorphic human figure.',
  ]
    .filter(Boolean)
    .join('\n');

  let textModelName = textCandidates[0];
  let dirResText = '';
  const textAttempts: string[] = [];
  for (const candidate of textCandidates) {
    try {
      const directorModel = getGenerativeModel(ai, {
        model: candidate,
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: SCHOLARLY_DIRECTOR_SCHEMA,
          maxOutputTokens: 2000,
        },
      });
      const dirRes = await directorModel.generateContent(directorPrompt);
      dirResText = dirRes.response.text();
      textModelName = candidate;
      break;
    } catch (err) {
      const info = formatFirebaseAiError(err);
      if (info.isAppCheck) {
        throw new Error(
          `Firebase App Check verification blocked this browser session. Reload the page in a standard browser (without blocking Google reCAPTCHA) and try again. ${info.summary}`,
        );
      }
      if (info.isBillingOrQuota) {
        throw new Error(
          `AI study model (${candidate}) returned a billing or quota error. Confirm Firebase Blaze billing and AI Studio credits on antigravity-68c54. ${info.summary}`,
        );
      }
      if (info.isPermission) {
        throw new Error(
          `AI study model (${candidate}) denied access for this project configuration. ${info.summary}`,
        );
      }
      textAttempts.push(`${candidate}: ${info.summary}`);
    }
  }
  if (!dirResText) {
    throw new Error(
      `Could not draft scholarly Study Bible brief: ${textAttempts.join(' | ') || 'Unknown AI error'}`,
    );
  }

  const parsed = JSON.parse(dirResText) as {
    title?: string;
    subtitle?: string;
    summary?: string;
    dimensions?: string;
    materialNote?: string;
    tags?: string[];
    relatedRefs?: string[];
    artPrompt?: string;
    hotspots?: { label?: string; summary?: string; refs?: string[]; visualCue?: string }[];
    chartLayout?: string;
    chartColumns?: string[];
    chartRows?: {
      period?: string;
      title?: string;
      detail?: string;
      refs?: string[];
      badge?: string;
    }[];
  };

  if (options?.signal?.aborted) throw new Error('Generation cancelled.');

  const nowIso = new Date().toISOString();
  const title = (parsed.title || `Study Plate: ${anchorLabel}`).trim().slice(0, 140);
  const subtitle = (parsed.subtitle || `${input.bookName} ${input.chapter}`).trim().slice(0, 180);
  const summary = (
    parsed.summary ||
    `Scholarly Study Bible visual reference anchored to ${anchorLabel}.`
  )
    .trim()
    .slice(0, 2000);
  const relatedAnchors = validateRelatedAnchors(parsed.relatedRefs || [], chapterId);
  const tags = [
    ...new Set([
      input.bookName.toLowerCase(),
      input.format,
      ...(parsed.tags || []).map((t) => String(t).toLowerCase().trim()).filter(Boolean),
    ]),
  ].slice(0, 14);

  // Zero-Image-Cost Study Chart Path
  if (!usesImage) {
    const chartLayout: 'timeline' | 'table' =
      parsed.chartLayout === 'timeline' ? 'timeline' : 'table';
    const chartColumns =
      chartLayout === 'table' && parsed.chartColumns && parsed.chartColumns.length >= 3
        ? parsed.chartColumns.slice(0, 3).map((c) => String(c).slice(0, 40))
        : ['Key / Aspect', 'Biblical Element', 'Study Summary & KJV References'];
    const chartRows: StudyChartRow[] = (parsed.chartRows || []).slice(0, 20).map((r, i) => ({
      period: String(r.period || `#${i + 1}`).slice(0, 45),
      title: String(r.title || `Point ${i + 1}`).slice(0, 110),
      detail: String(r.detail || '').slice(0, 420),
      refs: validateRefStrings(r.refs, anchorLabel),
      badge: r.badge ? String(r.badge).slice(0, 32) : undefined,
    }));

    if (chartRows.length === 0) {
      throw new Error('Could not structure study chart rows for this passage. Please try again.');
    }

    options?.onProgress?.({
      step: 2,
      totalSteps,
      message: `Saving shared Study Chart for ${anchorLabel}…`,
    });

    const draftRecord: CustomStudyResourceRecord = {
      id: canonicalId,
      category: 'chart',
      plateFormat: 'study-chart',
      plateFinish: input.finish,
      title,
      subtitle,
      summary,
      anchor: { chapterId, verseStart: safeStart, verseEnd: safeEnd, label: anchorLabel },
      relatedAnchors,
      tags,
      chartLayout,
      chartColumns,
      chartRows,
      isCustom: true,
      hasImage: false,
      generatedModel: textModelName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const published = await publishSharedStudyPlate(draftRecord, null);
    return {
      record: published.record,
      fromSharedCache: false,
      syncedToCloud: published.syncedToCloud,
    };
  }

  // Stage B: Museum Plate Rendering via Nano Banana 3 (with fallback)
  options?.onProgress?.({
    step: 2,
    totalSteps,
    message:
      input.format === 'annotated-diagram'
        ? `Illustrating clean zero-text study diagram plate for ${anchorLabel}…`
        : `Illustrating museum Study Bible plate for ${anchorLabel}…`,
  });

  const guardrails = buildStudyPlateArtGuardrails(input.format, input.finish);
  const fullArtPrompt = [
    (parsed.artPrompt || `Scholarly Study Bible illustration for ${anchorLabel}: ${title}`).trim(),
    input.userFocus?.trim() ? `Reader focus: ${input.userFocus.trim()}` : '',
    guardrails,
  ]
    .filter(Boolean)
    .join('\n\n');

  const imageCandidates = buildImageModelCandidates(runtime.imageModel);
  // Lock 1K resolution (~$0.0336/img vs 2K ~$0.0504/img) & explicit aspectRatio so
  // gemini-nano-banana-3 (which defaults to 16:9) frames study plates accurately.
  const imageGenerationConfig: ImageGenerationConfig = {
    responseModalities: [ResponseModality.IMAGE],
    imageConfig: {
      aspectRatio: input.format === 'annotated-diagram' ? '1:1' : '4:3',
      imageSize: '1K',
    },
  };

  let imageModelName = imageCandidates[0];
  let imgData: { data: string; mimeType: string } | null = null;
  const imgAttempts: string[] = [];
  for (const candidate of imageCandidates) {
    try {
      const imageModel = getGenerativeModel(ai, {
        model: candidate,
        generationConfig: imageGenerationConfig,
      });
      const imgRes = await imageModel.generateContent({
        contents: [{ role: 'user', parts: [{ text: fullArtPrompt }] }],
      });
      const extracted = extractImageInlinePart(imgRes.response);
      if (extracted.inlineData) {
        imgData = extracted.inlineData;
        imageModelName = candidate;
        break;
      }
      imgAttempts.push(`${candidate}: ${extracted.noImageReason || 'No inline image returned.'}`);
    } catch (err) {
      const info = formatFirebaseAiError(err);
      if (info.isAppCheck) {
        throw new Error(
          `Firebase App Check verification blocked this browser session. Reload in a standard browser and try again. ${info.summary}`,
        );
      }
      if (info.isBillingOrQuota) {
        throw new Error(
          `AI image model (${candidate}) returned a billing or quota error. Confirm Firebase Blaze billing and AI Studio prepayment credits on antigravity-68c54, or switch to Interactive Study Chart (zero image cost). ${info.summary}`,
        );
      }
      if (info.isPermission) {
        throw new Error(
          `AI image model (${candidate}) denied access for this project configuration. ${info.summary}`,
        );
      }
      imgAttempts.push(`${candidate}: ${info.summary}`);
    }
  }

  if (!imgData) {
    throw new Error(
      imgAttempts.length > 0
        ? `Could not render Study Bible plate: ${imgAttempts.join(' | ')}`
        : 'The image model did not return artwork for this passage. Try switching to Interactive Study Chart or refining your focus note.',
    );
  }

  incrementDailyVisualQuota(1);

  if (options?.signal?.aborted) throw new Error('Generation cancelled.');

  const rawBlob = base64ToBlob(imgData.data, imgData.mimeType);
  const webpBlob = await compressToWebp(rawBlob);

  // Stage C: Vision Grounding for Annotated Study Diagrams
  let hotspots: StudyDiagramHotspot[] | undefined;
  if (input.format === 'annotated-diagram') {
    options?.onProgress?.({
      step: 3,
      totalSteps,
      message: `Locating interactive numbered hotspots on the rendered diagram…`,
    });
    const draftHotspots = (parsed.hotspots || [])
      .filter((h) => h.label && h.summary)
      .slice(0, 6)
      .map((h) => ({
        label: String(h.label).trim(),
        summary: String(h.summary).trim(),
        refs: (h.refs || []).map(String),
        visualCue: String(h.visualCue || h.label).trim(),
      }));

    const webpDataUrl = await blobToDataUrl(webpBlob);
    const base64Only = webpDataUrl.includes(',')
      ? webpDataUrl.slice(webpDataUrl.indexOf(',') + 1)
      : imgData.data;

    hotspots = await locateHotspotsWithVision(
      runtime.app,
      textModelName,
      base64Only,
      webpBlob.type || imgData.mimeType,
      draftHotspots,
      anchorLabel,
    );
  }

  options?.onProgress?.({
    step: totalSteps,
    totalSteps,
    message: `Publishing shared Study Bible plate for ${anchorLabel}…`,
  });

  const draftRecord: CustomStudyResourceRecord = {
    id: canonicalId,
    category: input.format === 'annotated-diagram' ? 'diagram' : 'illustration',
    plateFormat: input.format,
    plateFinish: input.finish,
    title,
    subtitle,
    summary,
    dimensions: parsed.dimensions?.trim() ? parsed.dimensions.trim().slice(0, 200) : undefined,
    materialNote: parsed.materialNote?.trim()
      ? parsed.materialNote.trim().slice(0, 240)
      : undefined,
    anchor: { chapterId, verseStart: safeStart, verseEnd: safeEnd, label: anchorLabel },
    relatedAnchors,
    tags,
    hotspots,
    isCustom: true,
    hasImage: true,
    mediaKey: mediaKeyForPlate(canonicalId),
    artPrompt: fullArtPrompt.slice(0, 3500),
    generatedModel: imageModelName,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const published = await publishSharedStudyPlate(draftRecord, webpBlob);
  return {
    record: published.record,
    fromSharedCache: false,
    syncedToCloud: published.syncedToCloud,
  };
}

/**
 * One-turn conversational image-to-image refinement on an existing custom Study Bible plate.
 */
export async function refineStudyPlateResource(
  existing: CustomStudyResourceRecord,
  refinementInstruction: string,
  options?: {
    onProgress?: (p: StudyPlateProgress) => void;
    signal?: AbortSignal;
  },
): Promise<{ record: CustomStudyResourceRecord; syncedToCloud: boolean }> {
  const cleanInstruction = refinementInstruction.trim();
  if (!cleanInstruction) {
    throw new Error('Describe what you would like to adjust on this Study Bible plate.');
  }
  if (!existing.hasImage) {
    throw new Error('Only illustrated Study Bible plates can be visually refined.');
  }

  const runtime = await getFirebaseAiRuntime();
  if (!runtime.ready || !runtime.app) {
    throw new Error('Reconnect to Firebase AI to refine this Study Bible plate.');
  }
  if (!runtime.imageGenEnabled) {
    throw new Error('On-demand AI image generation is currently paused by site configuration.');
  }

  const quota = getDailyVisualQuota(runtime.imageDailyLimit);
  if (quota.remaining < 1) {
    throw new Error(`Daily study plate counter reached (${quota.used}/${quota.limit}).`);
  }

  const totalSteps = existing.plateFormat === 'annotated-diagram' ? 3 : 2;
  options?.onProgress?.({
    step: 1,
    totalSteps,
    message: `Refining Study Bible plate with your adjustment…`,
  });

  // Load existing WebP from IndexedDB (hydrating from Firestore if needed)
  await loadStudyPlateImageUrl(existing);
  const key = existing.mediaKey || mediaKeyForPlate(existing.id);
  const currentBlob = await loadVisualBlob(key);

  const ai = getAI(runtime.app, { backend: new GoogleAIBackend() });
  const imageCandidates = buildImageModelCandidates(runtime.imageModel);
  // Omit aspectRatio during conversational edit so existing plate proportions are preserved;
  // lock imageSize: '1K' (~$0.0336/img vs 2K ~$0.0504/img).
  const refineGenerationConfig: ImageGenerationConfig = {
    responseModalities: [ResponseModality.IMAGE],
    imageConfig: {
      imageSize: '1K',
    },
  };

  const parts: Part[] = [];
  if (currentBlob) {
    const dataUrl = await blobToDataUrl(currentBlob);
    const b64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
    parts.push({ inlineData: { data: b64, mimeType: currentBlob.type || 'image/webp' } });
    parts.push({
      text: [
        'Refine this scholarly Study Bible illustration according to the reader’s edit instruction below while preserving museum-grade archaeological dignity.',
        `READER ADJUSTMENT: ${cleanInstruction}`,
        buildStudyPlateArtGuardrails(existing.plateFormat, existing.plateFinish),
      ].join('\n\n'),
    });
  } else {
    parts.push({
      text: [
        existing.artPrompt || `Scholarly Study Bible illustration for ${existing.anchor.label}: ${existing.title}`,
        `READER ADJUSTMENT: ${cleanInstruction}`,
        buildStudyPlateArtGuardrails(existing.plateFormat, existing.plateFinish),
      ].join('\n\n'),
    });
  }

  let imageModelName = imageCandidates[0];
  let refinedImg: { data: string; mimeType: string } | null = null;
  const refineAttempts: string[] = [];

  for (const candidate of imageCandidates) {
    try {
      const imageModel = getGenerativeModel(ai, {
        model: candidate,
        generationConfig: refineGenerationConfig,
      });
      const imgRes = await imageModel.generateContent({
        contents: [{ role: 'user', parts }],
      });
      const extracted = extractImageInlinePart(imgRes.response);
      if (extracted.inlineData) {
        refinedImg = extracted.inlineData;
        imageModelName = candidate;
        break;
      }
      refineAttempts.push(`${candidate}: ${extracted.noImageReason || 'No inline image returned.'}`);
    } catch (err) {
      const info = formatFirebaseAiError(err);
      if (info.isAppCheck) {
        throw new Error(
          `Firebase App Check verification blocked this browser session. Reload in a standard browser and try again. ${info.summary}`,
        );
      }
      if (info.isBillingOrQuota) {
        throw new Error(
          `AI image model (${candidate}) returned a billing or quota error during plate refinement. Confirm Firebase Blaze billing and AI Studio prepayment credits on antigravity-68c54. ${info.summary}`,
        );
      }
      if (info.isPermission) {
        throw new Error(
          `AI image model (${candidate}) denied access during plate refinement. ${info.summary}`,
        );
      }
      refineAttempts.push(`${candidate}: ${info.summary}`);
    }
  }

  if (!refinedImg) {
    throw new Error(
      refineAttempts.length > 0
        ? `Could not refine Study Bible plate: ${refineAttempts.join(' | ')}`
        : 'The image model did not return a refined plate. Try rephrasing your note.',
    );
  }

  incrementDailyVisualQuota(1);
  if (options?.signal?.aborted) throw new Error('Refinement cancelled.');

  const rawBlob = base64ToBlob(refinedImg.data, refinedImg.mimeType);
  const webpBlob = await compressToWebp(rawBlob);

  let hotspots = existing.hotspots;
  if (existing.plateFormat === 'annotated-diagram' && existing.hotspots && existing.hotspots.length > 0) {
    options?.onProgress?.({
      step: 2,
      totalSteps,
      message: `Re-anchoring interactive hotspot pins on the refined diagram…`,
    });
    const webpDataUrl = await blobToDataUrl(webpBlob);
    const b64 = webpDataUrl.includes(',') ? webpDataUrl.slice(webpDataUrl.indexOf(',') + 1) : '';
    hotspots = await locateHotspotsWithVision(
      runtime.app,
      runtime.model || DEFAULT_GEMINI_MODEL,
      b64,
      webpBlob.type || 'image/webp',
      existing.hotspots.map((h) => ({
        label: h.label,
        summary: h.summary,
        refs: h.refs,
        visualCue: h.label,
      })),
      existing.anchor.label,
    );
  }

  options?.onProgress?.({
    step: totalSteps,
    totalSteps,
    message: `Updating saved Study Bible plate…`,
  });

  const updated: CustomStudyResourceRecord = {
    ...existing,
    hotspots,
    generatedModel: imageModelName,
    updatedAt: new Date().toISOString(),
  };

  const syncedToCloud = await updateSharedStudyPlate(updated, webpBlob);
  return { record: updated, syncedToCloud };
}
