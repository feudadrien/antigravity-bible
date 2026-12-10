import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAI, getGenerativeModel, GoogleAIBackend } from 'firebase/ai';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { fetchAndActivate, getRemoteConfig, getString } from 'firebase/remote-config';
import { formatSeconds } from '../data';
import type { ChatMessage, ScriptureRefItem } from '../data/types';
import { extractScripturesFromMarkdown } from './aiInlineParser';
import {
  type AskModeId,
  dedupeRetrievedSegments,
  detectAskMode,
  extractRequestedMinutes,
  generateLocalRagReply,
  getModeLabel,
  retrieveTeachingSegments,
  type RetrievedSegment,
} from './localRag';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_IMAGE_MODEL = 'gemini-nano-banana-2.1';
export const DEFAULT_IMAGE_DAILY_LIMIT = 50;
const FALLBACK_GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-3.8-flash'];
// Public client-side reCAPTCHA Enterprise Web site key (overridable via Remote Config)
const DEFAULT_RECAPTCHA_SITE_KEY = '6Lc6JUMuAAAAAKiT8YH4mbCnee_qDsmuZmz15_Cj';

interface FirebaseWebConfig {
  apiKey: string;
  authDomain?: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

let cachedConfigPromise: Promise<FirebaseWebConfig | null> | null = null;
let initializedApp: FirebaseApp | null = null;
let appCheckInitialized = false;
let resolvedModelName = DEFAULT_GEMINI_MODEL;
let resolvedImageModelName = DEFAULT_IMAGE_MODEL;
let resolvedImageGenEnabled = true;
let resolvedImageDailyLimit = DEFAULT_IMAGE_DAILY_LIMIT;
let resolvedSiteKey = DEFAULT_RECAPTCHA_SITE_KEY;
let configLoaded = false;

async function loadFirebaseWebConfig(): Promise<FirebaseWebConfig | null> {
  if (cachedConfigPromise) return cachedConfigPromise;

  cachedConfigPromise = (async () => {
    const envApiKey = import.meta.env.VITE_FIREBASE_API_KEY as string | undefined;
    const envProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined;
    const envAppId = import.meta.env.VITE_FIREBASE_APP_ID as string | undefined;
    if (envApiKey && envProjectId && envAppId) {
      return {
        apiKey: envApiKey,
        projectId: envProjectId,
        appId: envAppId,
        authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
        storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
        messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
      };
    }
    try {
      const res = await fetch('/__/firebase/init.json');
      if (!res.ok) return null;
      const cfg = (await res.json()) as FirebaseWebConfig;
      if (!cfg?.apiKey || !cfg?.projectId || !cfg?.appId) return null;
      return cfg;
    } catch {
      return null;
    }
  })();

  return cachedConfigPromise;
}

export interface LiveAiStatus {
  ready: boolean;
  model: string;
  imageModel: string;
  imageGenEnabled: boolean;
  imageDailyLimit: number;
  reason: 'ready' | 'offline' | 'missing-firebase-config' | 'missing-app-check-key';
}

export interface FirebaseAiRuntime extends LiveAiStatus {
  app: FirebaseApp | null;
}

export async function ensureFirebaseAiReady(): Promise<LiveAiStatus> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ready: false,
      model: resolvedModelName,
      imageModel: resolvedImageModelName,
      imageGenEnabled: resolvedImageGenEnabled,
      imageDailyLimit: resolvedImageDailyLimit,
      reason: 'offline',
    };
  }

  const cfg = await loadFirebaseWebConfig();
  if (!cfg) {
    return {
      ready: false,
      model: resolvedModelName,
      imageModel: resolvedImageModelName,
      imageGenEnabled: resolvedImageGenEnabled,
      imageDailyLimit: resolvedImageDailyLimit,
      reason: 'missing-firebase-config',
    };
  }

  if (!initializedApp) {
    initializedApp = getApps().length > 0 ? getApp() : initializeApp(cfg);
  }

  const defaultKey =
    (import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined) || DEFAULT_RECAPTCHA_SITE_KEY;

  if (!configLoaded) {
    configLoaded = true;
    try {
      const rc = getRemoteConfig(initializedApp);
      rc.settings.minimumFetchIntervalMillis = 5 * 60 * 1000;
      rc.defaultConfig = {
        ai_model_name: DEFAULT_GEMINI_MODEL,
        image_model_name: DEFAULT_IMAGE_MODEL,
        image_gen_enabled: 'true',
        image_daily_limit: String(DEFAULT_IMAGE_DAILY_LIMIT),
        recaptcha_enterprise_site_key: defaultKey,
      };
      await fetchAndActivate(rc);
      const rcModel = getString(rc, 'ai_model_name').trim();
      const rcImageModel = getString(rc, 'image_model_name').trim();
      const rcImageEnabled = getString(rc, 'image_gen_enabled').trim().toLowerCase();
      const rcImageLimit = Number(getString(rc, 'image_daily_limit').trim());
      const rcSiteKey = getString(rc, 'recaptcha_enterprise_site_key').trim();
      if (rcModel) resolvedModelName = rcModel;
      if (rcImageModel) resolvedImageModelName = rcImageModel;
      if (rcImageEnabled === 'false' || rcImageEnabled === '0') {
        resolvedImageGenEnabled = false;
      } else if (rcImageEnabled === 'true' || rcImageEnabled === '1') {
        resolvedImageGenEnabled = true;
      }
      if (Number.isFinite(rcImageLimit) && rcImageLimit > 0) {
        resolvedImageDailyLimit = Math.floor(rcImageLimit);
      }
      if (rcSiteKey) resolvedSiteKey = rcSiteKey;
    } catch {
      resolvedSiteKey = defaultKey;
    }
  }

  if (!resolvedSiteKey) {
    resolvedSiteKey = defaultKey;
  }

  if (!appCheckInitialized && resolvedSiteKey) {
    const debugToken = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN as string | undefined;
    if (debugToken && typeof self !== 'undefined') {
      (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken;
    }
    try {
      initializeAppCheck(initializedApp, {
        provider: new ReCaptchaEnterpriseProvider(resolvedSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
      appCheckInitialized = true;
    } catch {
      // Non-fatal when App Check enforcement is not yet required (e.g. solo preview)
    }
  }

  return {
    ready: true,
    model: resolvedModelName,
    imageModel: resolvedImageModelName,
    imageGenEnabled: resolvedImageGenEnabled,
    imageDailyLimit: resolvedImageDailyLimit,
    reason: 'ready',
  };
}

export async function getFirebaseAiRuntime(): Promise<FirebaseAiRuntime> {
  const status = await ensureFirebaseAiReady();
  return {
    ...status,
    app: initializedApp,
  };
}

function buildSystemInstruction(mode: AskModeId, teacherScope: string, mins: number): string {
  const modePrompt: Record<AskModeId, string> = {
    simple: `Format with ### Core Teaching, ### Anchor Scriptures, and ### Practical Takeaway (180-280 words).`,
    'group-study': `Format as a ${mins}-Minute Small-Group Study Guide with ### Main Teaching Points, ### Key Quotes & Illustrations, ### Anchor KJV Passages, and ### 3 Small-Group Discussion Questions.`,
    'weekly-life': `Format with ### What the Teaching Addresses, ### Step-by-Step Practical Alignment, and ### Focused Prayer & Next Step.`,
    'check-understanding': `Format with ### What Aligns Well, ### Nuances to Sharpen, and ### Verify in the Clips.`,
    'connect-teachings': `Format with ### How Both Teachings Connect, ### Shared Biblical Thread, and ### Combined Application.`,
  };

  return [
    'You are the RCN Academy Study Companion across Apostle Arome Osayi, Apostle Gideon Odoma, Apostle Daniel Ogidi, Apostle Tolu Agboola, Prophet Ezekiel Oiganji, and Rev. Tony George Audu.',
    '',
    'STRICT GROUNDING & INTERACTIVE LINKING RULES:',
    '1. Ground every doctrinal point, speaker attribution, and timestamp STRICTLY in the RETRIEVED CLIPS ([Clip 1]..[Clip N]) provided in the prompt.',
    '2. Whenever you cite a point from a retrieved clip, place its exact inline deep-link marker immediately beside the point: [[clip:1]], [[clip:2]], etc. (matching ONLY the numbered [Clip N] items provided).',
    '3. Cite KJV Scriptures cleanly with Book Chapter:Verse (e.g. Romans 12:1-2, Ephesians 2:8-9, Obadiah 1:17), and wrap whole-chapter citations in double brackets like [[Ezekiel 8]] so they render as interactive Bible overlays.',
    '4. NEVER invent clip numbers outside the provided list, NEVER output raw YouTube URLs or IDs, and NEVER fabricate timestamps or quotes.',
    '5. Use clean editorial markdown (### headings, **bold**, and concise bullet or numbered lists).',
    `6. Active Voice Scope: ${teacherScope || 'All Teachers'}.`,
    '',
    modePrompt[mode],
  ].join('\n');
}

function formatSegmentsForPrompt(segments: RetrievedSegment[]): string {
  if (segments.length === 0) return 'No matching teaching clips retrieved.';
  return segments
    .map(
      (s, i) =>
        `[Clip ${i + 1}] (cite inline as [[clip:${i + 1}]])\nSpeaker: ${s.teacherFull}\nTitle: "${s.title}"\nTopic: ${s.topic}\nTimestamp: ${formatSeconds(s.startSeconds)}-${formatSeconds(s.clipEnd)}\nScriptures: ${s.scriptures}\nExcerpt: ${s.excerpt}`,
    )
    .join('\n\n');
}

function mergeScriptureRefs(
  primary: ScriptureRefItem[],
  secondary: ScriptureRefItem[] | undefined,
): ScriptureRefItem[] {
  const seen = new Set<string>();
  const out: ScriptureRefItem[] = [];
  for (const item of [...primary, ...(secondary || [])]) {
    const normKey = item.ref.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!normKey || seen.has(normKey)) continue;
    seen.add(normKey);
    out.push(item);
  }
  return out.slice(0, 12);
}

export interface AskStreamCallbacks {
  onStart?: (meta: {
    citedClips: ChatMessage['citedClips'];
    citedScriptures: ChatMessage['citedScriptures'];
  }) => void;
  onChunk: (fullText: string) => void;
  signal?: AbortSignal;
}

export async function askTeachersWithHybridAi(
  params: {
    question: string;
    mode?: AskModeId;
    teacherScope: string;
    history: ChatMessage[];
    liveAiEnabled: boolean;
  },
  callbacks: AskStreamCallbacks,
): Promise<Omit<ChatMessage, 'id' | 'role' | 'createdAt'>> {
  const { question, mode: explicitMode, teacherScope, history, liveAiEnabled } = params;
  const mode = detectAskMode(question, explicitMode);
  const modeLabel = getModeLabel(mode, question);
  const mins = extractRequestedMinutes(question);
  const fallback = generateLocalRagReply(question, mode, teacherScope);

  if (!liveAiEnabled) {
    return fallback;
  }

  const status = await ensureFirebaseAiReady();
  if (!status.ready || !initializedApp) {
    return fallback;
  }

  const rawSegments = retrieveTeachingSegments(question, teacherScope, 9);
  const alignedSegments = dedupeRetrievedSegments(rawSegments, 6);
  const alignedClips: NonNullable<ChatMessage['citedClips']> = alignedSegments.map((s) => ({
    videoId: s.videoId,
    seconds: s.startSeconds,
    clipEnd: s.clipEnd,
    teacher: s.teacherFull,
    title: s.title,
    lessonId: s.lessonId ?? null,
  }));

  callbacks.onStart?.({
    citedClips: alignedClips,
    citedScriptures: fallback.citedScriptures,
  });

  const ai = getAI(initializedApp, { backend: new GoogleAIBackend() });

  const formattedHistory: { role: 'user' | 'model'; parts: { text: string }[] }[] = [];
  for (const msg of history.slice(-6)) {
    if (!msg.text) continue;
    const role = msg.role === 'user' ? 'user' : 'model';
    if (formattedHistory.length > 0 && formattedHistory[formattedHistory.length - 1].role === role) {
      formattedHistory[formattedHistory.length - 1].parts[0].text += `\n\n${msg.text}`;
    } else {
      formattedHistory.push({ role, parts: [{ text: msg.text.slice(0, 1400) }] });
    }
  }
  while (formattedHistory.length > 0 && formattedHistory[0].role !== 'user') {
    formattedHistory.shift();
  }
  if (formattedHistory.length > 0 && formattedHistory[formattedHistory.length - 1].role === 'user') {
    formattedHistory.pop();
  }

  const userPrompt = [
    'RETRIEVED RCN ACADEMY TEACHING CLIPS:',
    formatSegmentsForPrompt(alignedSegments),
    '',
    'LEARNER QUESTION:',
    question.trim(),
  ].join('\n');

  formattedHistory.push({ role: 'user', parts: [{ text: userPrompt }] });

  const candidateModels = [status.model, ...FALLBACK_GEMINI_MODELS].filter(
    (m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx,
  );

  for (const modelName of candidateModels) {
    if (callbacks.signal?.aborted) break;
    try {
      // Note: Gemini 3+ and 4 manage sampling automatically; do not pass candidateCount, temperature, or topP.
      const model = getGenerativeModel(ai, {
        model: modelName,
        systemInstruction: buildSystemInstruction(mode, teacherScope, mins),
        generationConfig: {
          maxOutputTokens: 1600,
        },
      });

      const streamRes = await model.generateContentStream({ contents: formattedHistory });
      let accumulated = '';
      for await (const chunk of streamRes.stream) {
        if (callbacks.signal?.aborted) break;
        const delta = chunk.text();
        if (delta) {
          accumulated += delta;
          callbacks.onChunk(accumulated);
        }
      }

      if (accumulated.trim()) {
        const inlineRefs = extractScripturesFromMarkdown(accumulated);
        return {
          text: accumulated,
          mode,
          modeLabel,
          source: 'live-ai',
          modelUsed: modelName,
          citedScriptures: mergeScriptureRefs(inlineRefs, fallback.citedScriptures),
          citedClips: alignedClips,
          followUps: fallback.followUps,
        };
      }
    } catch {
      // Try next Gemini model on transient 429 overload before falling back to Local RAG
    }
  }

  return fallback;
}
