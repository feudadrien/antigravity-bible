import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  FinishReason,
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  type GenerateContentResponse,
  type GenerationConfig,
  type ImageConfig,
} from 'firebase/ai';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import {
  activate,
  fetchConfig,
  getRemoteConfig,
  getString,
  type RemoteConfig,
} from 'firebase/remote-config';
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
export const DEFAULT_IMAGE_MODEL = 'gemini-nano-banana-3';
export const DEFAULT_IMAGE_DAILY_LIMIT = 50;
export const DEFAULT_TTS_MODEL = 'gemini-3.8-flash-tts';
export const DEFAULT_TTS_DAILY_LIMIT_MINUTES = 60;
export const FALLBACK_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
] as const;
export const FALLBACK_IMAGE_MODELS = [
  'gemini-nano-banana-3',
  'gemini-nano-banana-2.1',
  'gemini-3.1-flash-image',
] as const;
export const FALLBACK_TTS_MODELS = [
  'gemini-3.8-flash-tts',
  'gemini-3.8-flash-lite-tts',
] as const;
// Public client-side reCAPTCHA Enterprise Web site key (overridable via Remote Config)
const DEFAULT_RECAPTCHA_SITE_KEY = '6Lc6JUMuAAAAAKiT8YH4mbCnee_qDsmuZmz15_Cj';

export type ImageGenerationConfig = GenerationConfig & {
  imageConfig?: ImageConfig;
};

export interface FormattedAiError {
  status?: number;
  statusText?: string;
  code?: string;
  reason?: string;
  cleanMessage: string;
  summary: string;
  isAppCheck: boolean;
  isBillingOrQuota: boolean;
  isPermission: boolean;
  isModelNotFound: boolean;
}

/**
 * Returns a deduplicated ordered list of image models, prioritizing Remote Config /
 * caller preference first, then flagship Nano Banana 3 -> 2.1 -> 3.1 Flash Image.
 */
export function buildImageModelCandidates(preferred?: string): string[] {
  const ordered = [preferred?.trim() || DEFAULT_IMAGE_MODEL, ...FALLBACK_IMAGE_MODELS];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const model of ordered) {
    if (!model || seen.has(model)) continue;
    seen.add(model);
    out.push(model);
  }
  return out;
}

export interface PromptFeedbackLike {
  blockReason?: string;
  blockReasonMessage?: string;
  safetyRatings?: unknown;
}

export type ImageResponseLike = Pick<GenerateContentResponse, 'candidates'> & {
  promptFeedback?: PromptFeedbackLike | GenerateContentResponse['promptFeedback'] | null;
  /**
   * `@firebase/ai@2.16.0` `GoogleAIMapper.mapGenerateContentResponse()` maps
   * `googleAIResponse.promptFeedback` onto `response.prompt` instead of `response.promptFeedback`.
   */
  prompt?: PromptFeedbackLike | GenerateContentResponse['promptFeedback'] | null;
  text?: () => string;
  inlineDataParts?: () =>
    | Array<{ inlineData?: { data?: string; mimeType?: string }; thought?: boolean }>
    | undefined;
};

export interface ExtractedImageInlinePart {
  inlineData?: { data: string; mimeType: string };
  noImageReason?: string;
  finishReason?: string;
  isSafety?: boolean;
}

/**
 * Mirrors `@firebase/ai@2.16.0`'s full `badFinishReasons` list so blocked, recited,
 * malformed, or non-image candidates never leak partial or draft `inlineData`.
 */
const BAD_IMAGE_FINISH_REASONS: ReadonlySet<string> = new Set([
  FinishReason.RECITATION,
  FinishReason.SAFETY,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
  FinishReason.MALFORMED_FUNCTION_CALL,
  FinishReason.IMAGE_SAFETY,
  FinishReason.IMAGE_PROHIBITED_CONTENT,
  FinishReason.IMAGE_OTHER,
  FinishReason.NO_IMAGE,
  FinishReason.IMAGE_RECITATION,
  FinishReason.LANGUAGE,
  FinishReason.UNEXPECTED_TOOL_CALL,
  FinishReason.TOO_MANY_TOOL_CALLS,
  FinishReason.MISSING_THOUGHT_SIGNATURE,
  FinishReason.MALFORMED_RESPONSE,
]);

interface AiErrorDetailLike {
  reason?: string;
  domain?: string;
  message?: string;
  metadata?: Record<string, unknown>;
}

interface AiErrorLike {
  message?: string;
  code?: string;
  customErrorData?: {
    status?: number;
    statusText?: string;
    errorDetails?: AiErrorDetailLike[];
    response?: ImageResponseLike;
  };
  customData?: {
    status?: number;
    statusText?: string;
    errorDetails?: AiErrorDetailLike[];
    response?: ImageResponseLike;
  };
}

function safeGet<T>(fn: () => T): T | undefined {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

function getPromptFeedback(
  response: ImageResponseLike | null | undefined,
): PromptFeedbackLike | null | undefined {
  const pf = safeGet(() => response?.promptFeedback) as PromptFeedbackLike | null | undefined;
  if (pf && safeGet(() => pf.blockReason)) return pf;
  const prompt = safeGet(() => response?.prompt) as PromptFeedbackLike | null | undefined;
  if (prompt && safeGet(() => prompt.blockReason)) return prompt;
  return pf ?? prompt;
}

function extractRawErrorMessage(err: unknown): string {
  if (err == null) return 'Unknown AI error';
  if (typeof err === 'string') {
    const trimmed = err.trim();
    return trimmed && trimmed !== '[object Object]' ? trimmed : 'Unknown AI error';
  }
  if (safeGet(() => err instanceof Error) === true) {
    const msg = safeGet(() => (err as Error).message);
    const trimmed = typeof msg === 'string' ? msg.trim() : '';
    return trimmed && trimmed !== '[object Object]' ? trimmed : 'Unknown AI error';
  }
  if (typeof err === 'object') {
    const msg = safeGet(() => (err as { message?: unknown }).message);
    if (typeof msg === 'string') {
      const trimmed = msg.trim();
      if (trimmed && trimmed !== '[object Object]') return trimmed;
    }
  }
  const coerced = safeGet(() => String(err).trim());
  if (coerced && coerced !== '[object Object]') return coerced;
  return 'Unknown AI error';
}

/**
 * Extracts structured HTTP status, statusText, reason, and URL-stripped detail from
 * Firebase AI Logic `AIError` objects so the ~143-char `firebasevertexai.googleapis.com`
 * URL prefix never truncates actionable status codes or billing links.
 */
export function formatFirebaseAiError(err: unknown): FormattedAiError {
  const errObj = (err && typeof err === 'object' ? err : {}) as AiErrorLike;
  const rawCode = safeGet(() => errObj.code);
  const code = typeof rawCode === 'string' && rawCode.trim() ? rawCode.trim() : undefined;
  const meta =
    safeGet(() => errObj.customErrorData) ?? safeGet(() => errObj.customData);

  const isResponseError = code === 'response-error' || code === 'AI/response-error';
  const metaResponse = safeGet(() => meta?.response);
  if (isResponseError && metaResponse) {
    const noImg = describeNoImageResponse(metaResponse);
    return {
      code,
      reason: noImg.finishReason,
      cleanMessage: noImg.detail,
      summary: noImg.detail,
      isAppCheck: false,
      isBillingOrQuota: false,
      isPermission: false,
      isModelNotFound: false,
    };
  }

  const rawMessage = extractRawErrorMessage(err);

  const rawStatus = safeGet(() => meta?.status);
  let status =
    typeof rawStatus === 'number' && Number.isFinite(rawStatus) ? rawStatus : undefined;
  const rawStatusText = safeGet(() => meta?.statusText);
  let statusText =
    typeof rawStatusText === 'string' && rawStatusText.trim()
      ? rawStatusText.trim()
      : undefined;

  const rawDetails = safeGet(() => meta?.errorDetails);
  const details: AiErrorDetailLike[] =
    rawDetails && safeGet(() => Array.isArray(rawDetails)) === true ? rawDetails : [];
  const detailsLen = safeGet(() => details.length) ?? 0;
  let reason: string | undefined;
  for (let i = 0; i < detailsLen; i++) {
    const candidateReason = safeGet(() => {
      const item = details[i];
      return typeof item?.reason === 'string' ? item.reason.trim() : '';
    });
    if (candidateReason) {
      reason = candidateReason;
      break;
    }
  }

  // Strip the long `AI: Error fetching from https://firebasevertexai.googleapis.com/...:generateContent: ` prefix
  let stripped = rawMessage.replace(
    /^(?:AI:\s*)?Error fetching from https?:\/\/\S+?:(?:\s+|$)/i,
    '',
  );
  const strippedUrlPrefix = stripped !== rawMessage;

  // Extract `[429 Too Many Requests]` or HTTP/2 empty-statusText `[429 ]` and remove redundant bracket prefix
  const bracketMatch = stripped.match(/^\[(\d{3})(?:\s+([^\]]*))?\]\s*/);
  if (bracketMatch) {
    if (status === undefined) status = Number(bracketMatch[1]);
    const trimmedBracketStatusText = bracketMatch[2]?.trim();
    if (!statusText && trimmedBracketStatusText) {
      statusText = trimmedBracketStatusText;
    }
    stripped = stripped.slice(bracketMatch[0].length);
  }

  // Strip trailing SDK code suffix like `(AI/fetch-error)` and internal response-body hints
  stripped = stripped
    .replace(/\s*\(AI\/[a-z0-9-]+\)\s*$/i, '')
    .replace(/\.?\s*Response body stored in error\.response\b\.?/gi, '')
    .trim();

  // Detect standard gRPC status/reason tokens in message if errorDetails had no reason
  if (!reason) {
    const tokenMatch = stripped.match(
      /\b(RESOURCE_EXHAUSTED|BILLING_DISABLED|PERMISSION_DENIED|UNAUTHENTICATED|NOT_FOUND|INVALID_ARGUMENT|FAILED_PRECONDITION)\b/,
    );
    if (tokenMatch) {
      reason = tokenMatch[1];
    } else if (status === 429 && /prepay|credit|quota|rate|exhausted/i.test(stripped)) {
      reason = 'RESOURCE_EXHAUSTED';
    }
  }

  // Preserve generous detail (up to 420 chars post-URL-strip) so full 429 prepay URLs survive intact
  const cleanCandidate =
    stripped ||
    (status !== undefined || strippedUrlPrefix
      ? statusText || reason || 'Request failed.'
      : rawMessage);
  const cleanMessage =
    cleanCandidate.replace(/\s+/g, ' ').trim().slice(0, 420) || 'Unknown AI error';
  const combined = `${status ?? ''} ${statusText ?? ''} ${code ?? ''} ${reason ?? ''} ${cleanMessage}`;

  const isAppCheck =
    status === 401 ||
    /\bapp[\s-]?check\b|recaptcha|firebaseappcheck|UNAUTHENTICATED/i.test(combined);
  const isNon5xx = status === undefined || status < 500;
  const isBillingOrQuota =
    !isAppCheck &&
    (status === 402 ||
      status === 429 ||
      (isNon5xx &&
        /\bbilling\b|\bquota\b|\bprepay(?:ment)?\b|\bprepaid\b|\bcredits?\b|RESOURCE_EXHAUSTED|BILLING_DISABLED|\bblaze\b|\b(?:spark|blaze|billing|pricing|free|paid)\s+plan\b/i.test(
          combined,
        )));
  const isPermission = status === 403 && !isAppCheck && !isBillingOrQuota;
  const isModelNotFound =
    status === 404 ||
    /\bNOT_FOUND\b|model\s+[^\s]+\s+is\s+not\s+found|is not found for API version/i.test(combined);

  let prefix = '';
  if (status !== undefined) {
    prefix = `[HTTP ${status}${statusText ? ` ${statusText}` : ''}${reason ? ` · ${reason}` : ''}]`;
  } else if (reason || code) {
    prefix = `[${[code, reason].filter(Boolean).join(' · ')}]`;
  }

  const summary = prefix ? `${prefix} ${cleanMessage}` : cleanMessage;

  return {
    status,
    statusText,
    code,
    reason,
    cleanMessage,
    summary,
    isAppCheck,
    isBillingOrQuota,
    isPermission,
    isModelNotFound,
  };
}

/**
 * Inspects a GenerateContentResponse that returned no inline image data and extracts
 * actionable finishReason diagnostics (NO_IMAGE, IMAGE_SAFETY, SAFETY, etc.).
 */
export function describeNoImageResponse(
  response: ImageResponseLike | null | undefined,
): { finishReason?: string; isSafety: boolean; detail: string } {
  const candidates = safeGet(() => response?.candidates);
  const candidate =
    safeGet(() => Array.isArray(candidates)) === true
      ? safeGet(() => candidates?.[0])
      : undefined;
  const rawFinishReason = safeGet(() => candidate?.finishReason);
  const finishReason =
    typeof rawFinishReason === 'string' && rawFinishReason.trim()
      ? rawFinishReason.trim()
      : undefined;
  const rawFinishMessage = safeGet(() => candidate?.finishMessage);
  const finishMessage =
    typeof rawFinishMessage === 'string' ? rawFinishMessage.trim() : undefined;

  let modelText = '';
  const textFn = safeGet(() => response?.text);
  if (typeof textFn === 'function') {
    const rawText = safeGet(() => textFn.call(response));
    if (typeof rawText === 'string') {
      modelText = rawText.trim().slice(0, 220);
    }
  }
  if (!modelText) {
    const candidateParts = safeGet(() => candidate?.content?.parts);
    if (safeGet(() => Array.isArray(candidateParts)) === true && candidateParts) {
      const partsLen = safeGet(() => candidateParts.length) ?? 0;
      const textPieces: string[] = [];
      for (let i = 0; i < partsLen; i++) {
        const piece = safeGet(() => {
          const p = candidateParts[i] as { text?: unknown; thought?: unknown } | null | undefined;
          if (!p || p.thought === true) return '';
          return typeof p.text === 'string' ? p.text : '';
        });
        if (piece) textPieces.push(piece);
      }
      modelText = textPieces.join('').trim().slice(0, 220);
    }
  }

  const promptFeedback = getPromptFeedback(response);
  const rawBlockReason = safeGet(() => promptFeedback?.blockReason);
  const blockReason =
    typeof rawBlockReason === 'string' && rawBlockReason.trim()
      ? rawBlockReason.trim()
      : undefined;

  if ((!candidate || !finishReason) && blockReason) {
    const rawBlockMsg = safeGet(() => promptFeedback?.blockReasonMessage);
    const blockMsg = typeof rawBlockMsg === 'string' ? rawBlockMsg.trim() : undefined;
    const isPromptSafety =
      blockReason === 'SAFETY' ||
      blockReason === 'PROHIBITED_CONTENT' ||
      blockReason === 'BLOCKLIST';
    return {
      finishReason: blockReason,
      isSafety: isPromptSafety,
      detail: isPromptSafety
        ? `[${blockReason}] Image blocked by safety filter${blockMsg ? `: ${blockMsg}` : '.'}`
        : `[${blockReason}] ${blockMsg || 'Prompt was blocked.'}`,
    };
  }

  const extra = finishMessage || modelText;

  const isSafety =
    finishReason === FinishReason.IMAGE_SAFETY ||
    finishReason === FinishReason.IMAGE_PROHIBITED_CONTENT ||
    finishReason === FinishReason.SAFETY ||
    finishReason === FinishReason.PROHIBITED_CONTENT;

  if (isSafety) {
    return {
      finishReason,
      isSafety: true,
      detail: `[${finishReason}] Image blocked by safety filter${extra ? `: ${extra}` : '.'}`,
    };
  }

  if (finishReason === FinishReason.NO_IMAGE) {
    return {
      finishReason,
      isSafety: false,
      detail: `[NO_IMAGE] Model declined to render artwork${extra ? `: ${extra}` : '.'}`,
    };
  }

  if (finishReason === FinishReason.IMAGE_RECITATION || finishReason === FinishReason.RECITATION) {
    return {
      finishReason,
      isSafety: false,
      detail: `[${finishReason}] Image blocked due to recitation${extra ? `: ${extra}` : '.'}`,
    };
  }

  if (finishReason === FinishReason.BLOCKLIST) {
    return {
      finishReason,
      isSafety: true,
      detail: `[BLOCKLIST] Image blocked by blocklist filter${extra ? `: ${extra}` : '.'}`,
    };
  }

  if (finishReason === FinishReason.SPII) {
    return {
      finishReason,
      isSafety: true,
      detail: `[SPII] Image blocked due to sensitive personal information${extra ? `: ${extra}` : '.'}`,
    };
  }

  if (finishReason === FinishReason.IMAGE_OTHER) {
    return {
      finishReason,
      isSafety: false,
      detail: `[IMAGE_OTHER] Image generation stopped unexpectedly${extra ? `: ${extra}` : '.'}`,
    };
  }

  const parts = [
    finishReason ? `[${finishReason}]` : '',
    extra || 'No inline image returned.',
  ].filter(Boolean);
  return {
    finishReason,
    isSafety: false,
    detail: parts.join(' '),
  };
}

/**
 * Safely extracts the first non-thought inline image part from a Firebase AI `GenerateContentResponse`.
 * In `@firebase/ai@2.16.0`, `response.inlineDataParts()` throws `AIError('response-error')`
 * on bad finish reasons (`NO_IMAGE`, `IMAGE_SAFETY`, `IMAGE_RECITATION`, etc.), while
 * `GoogleAIBackend` maps prompt blocks to `response.prompt` and thinking models may emit
 * interim `{ thought: true }` draft images ahead of the final artwork.
 */
export function extractImageInlinePart(
  response: ImageResponseLike | null | undefined,
): ExtractedImageInlinePart {
  const candidates = safeGet(() => response?.candidates);
  const firstCandidate =
    safeGet(() => Array.isArray(candidates)) === true
      ? safeGet(() => candidates?.[0])
      : undefined;
  const rawFinishReason = safeGet(() => firstCandidate?.finishReason);
  const firstFinishReason =
    typeof rawFinishReason === 'string' && rawFinishReason.trim()
      ? rawFinishReason.trim()
      : undefined;
  const promptFeedback = getPromptFeedback(response);
  const rawPromptBlockReason = safeGet(() => promptFeedback?.blockReason);
  const hasPromptBlock =
    typeof rawPromptBlockReason === 'string' && rawPromptBlockReason.trim().length > 0;
  const directParts = safeGet(() => firstCandidate?.content?.parts);
  const hasDirectParts =
    safeGet(() => Array.isArray(directParts)) === true &&
    (safeGet(() => directParts?.length) ?? 0) > 0;

  const isBlockedCandidate =
    Boolean(firstFinishReason && BAD_IMAGE_FINISH_REASONS.has(firstFinishReason)) ||
    (hasPromptBlock && (!firstCandidate || (!firstFinishReason && !hasDirectParts)));

  if (isBlockedCandidate) {
    const noImg = describeNoImageResponse(response);
    return {
      noImageReason: noImg.detail,
      finishReason: noImg.finishReason,
      isSafety: noImg.isSafety,
    };
  }

  if (hasDirectParts && directParts) {
    const directLen = safeGet(() => directParts.length) ?? 0;
    for (let i = 0; i < directLen; i++) {
      const part = safeGet(() => directParts[i]) as
        | { inlineData?: { data?: string; mimeType?: string }; thought?: boolean }
        | null
        | undefined;
      if (!part) continue;
      if (safeGet(() => part.thought) === true) continue;
      const inline = safeGet(() => part.inlineData);
      const data = safeGet(() => inline?.data);
      const mimeType = safeGet(() => inline?.mimeType);
      if (
        typeof data === 'string' &&
        data &&
        typeof mimeType === 'string' &&
        mimeType.toLowerCase().startsWith('image/')
      ) {
        return {
          inlineData: {
            data,
            mimeType: mimeType || 'image/jpeg',
          },
        };
      }
    }
  }

  let fallbackResponse: ImageResponseLike | null | undefined = response;
  const inlineDataPartsFn = safeGet(() => response?.inlineDataParts);
  if (typeof inlineDataPartsFn === 'function') {
    try {
      const inlineParts = inlineDataPartsFn.call(response);
      if (safeGet(() => Array.isArray(inlineParts)) === true && inlineParts) {
        const inlineLen = safeGet(() => inlineParts.length) ?? 0;
        for (let i = 0; i < inlineLen; i++) {
          const part = safeGet(() => inlineParts[i]) as
            | { inlineData?: { data?: string; mimeType?: string }; thought?: boolean }
            | null
            | undefined;
          if (!part) continue;
          if (safeGet(() => part.thought) === true) continue;
          const inline = safeGet(() => part.inlineData);
          const data = safeGet(() => inline?.data);
          const mimeType = safeGet(() => inline?.mimeType);
          if (
            typeof data === 'string' &&
            data &&
            typeof mimeType === 'string' &&
            mimeType.toLowerCase().startsWith('image/')
          ) {
            return {
              inlineData: {
                data,
                mimeType: mimeType || 'image/jpeg',
              },
            };
          }
        }
      }
    } catch (err) {
      const errObj = (err && typeof err === 'object' ? err : {}) as AiErrorLike;
      const rawErrCode = safeGet(() => errObj.code);
      const errCode = typeof rawErrCode === 'string' ? rawErrCode.trim() : '';
      const errResponse = (safeGet(() => errObj.customErrorData?.response) ??
        safeGet(() => errObj.customData?.response)) as ImageResponseLike | undefined;
      if (errCode === 'response-error' || errCode === 'AI/response-error' || errResponse) {
        const errCandidates = safeGet(() => errResponse?.candidates);
        const errHasCandidates =
          safeGet(() => Array.isArray(errCandidates)) === true &&
          (safeGet(() => errCandidates?.length) ?? 0) > 0;
        const errPromptFeedback = getPromptFeedback(errResponse);
        if (errHasCandidates || errPromptFeedback) {
          fallbackResponse = errResponse;
        } else if (!fallbackResponse && errResponse) {
          fallbackResponse = errResponse;
        }
      } else {
        throw err;
      }
    }
  }

  const noImg = describeNoImageResponse(fallbackResponse);
  return {
    noImageReason: noImg.detail,
    finishReason: noImg.finishReason,
    isSafety: noImg.isSafety,
  };
}

export function buildTtsModelCandidates(preferred?: string): string[] {
  const ordered = [preferred?.trim() || DEFAULT_TTS_MODEL, ...FALLBACK_TTS_MODELS];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const model of ordered) {
    if (!model || seen.has(model)) continue;
    seen.add(model);
    out.push(model);
  }
  return out;
}

export interface ExtractedAudioInlinePart {
  inlineData?: { data: string; mimeType: string };
  errorReason?: string;
}

export function extractAudioInlinePart(
  response: ImageResponseLike | null | undefined,
): ExtractedAudioInlinePart {
  const candidates = safeGet(() => response?.candidates);
  const firstCandidate =
    safeGet(() => Array.isArray(candidates)) === true
      ? safeGet(() => candidates?.[0])
      : undefined;
  const directParts = safeGet(() => firstCandidate?.content?.parts);
  if (safeGet(() => Array.isArray(directParts)) === true && directParts) {
    for (let i = 0; i < directParts.length; i++) {
      const part = safeGet(() => directParts[i]) as
        | { inlineData?: { data?: string; mimeType?: string }; thought?: boolean }
        | null
        | undefined;
      if (!part || safeGet(() => part.thought) === true) continue;
      const inline = safeGet(() => part.inlineData);
      const data = safeGet(() => inline?.data);
      const mimeType = safeGet(() => inline?.mimeType);
      if (
        typeof data === 'string' &&
        data.length > 0 &&
        typeof mimeType === 'string' &&
        mimeType.toLowerCase().startsWith('audio/')
      ) {
        return { inlineData: { data, mimeType } };
      }
    }
  }
  const inlineFn = safeGet(() => response?.inlineDataParts);
  if (typeof inlineFn === 'function') {
    try {
      const parts = inlineFn.call(response) || [];
      for (const part of parts) {
        if (part?.thought) continue;
        const data = part?.inlineData?.data;
        const mimeType = part?.inlineData?.mimeType;
        if (data && mimeType && mimeType.toLowerCase().startsWith('audio/')) {
          return { inlineData: { data, mimeType } };
        }
      }
    } catch {
      // fall through
    }
  }
  const finishReason = safeGet(() => firstCandidate?.finishReason);
  return {
    errorReason: finishReason
      ? `[${String(finishReason)}] No audio payload returned by TTS model.`
      : 'No audio payload returned by TTS model.',
  };
}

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
let lastAppCheckError: string | undefined = undefined;
let resolvedModelName = DEFAULT_GEMINI_MODEL;
let resolvedImageModelName = DEFAULT_IMAGE_MODEL;
let resolvedImageGenEnabled = true;
let resolvedImageDailyLimit = DEFAULT_IMAGE_DAILY_LIMIT;
let resolvedTtsModelName = DEFAULT_TTS_MODEL;
let resolvedTtsDailyLimitMinutes = DEFAULT_TTS_DAILY_LIMIT_MINUTES;
let resolvedBibleBrainApiKey = '';
let resolvedSiteKey = DEFAULT_RECAPTCHA_SITE_KEY;
let rcFetchPromise: Promise<void> | null = null;

function applyRemoteConfigValues(rc: RemoteConfig, defaultKey: string): void {
  const rcModel = getString(rc, 'ai_model_name').trim();
  const rcImageModel = getString(rc, 'image_model_name').trim();
  const rcImageEnabled = getString(rc, 'image_gen_enabled').trim().toLowerCase();
  const rcImageLimit = Number(getString(rc, 'image_daily_limit').trim());
  const rcTtsModel = getString(rc, 'tts_model_name').trim();
  const rcTtsLimit = Number(getString(rc, 'tts_daily_limit_minutes').trim());
  const rcBibleBrainKey = getString(rc, 'bible_brain_api_key').trim();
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
  if (rcTtsModel) resolvedTtsModelName = rcTtsModel;
  if (Number.isFinite(rcTtsLimit) && rcTtsLimit > 0) {
    resolvedTtsDailyLimitMinutes = Math.floor(rcTtsLimit);
  }
  if (rcBibleBrainKey) resolvedBibleBrainApiKey = rcBibleBrainKey;
  resolvedSiteKey = rcSiteKey || defaultKey;
}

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
      if (!res.ok) {
        cachedConfigPromise = null;
        return null;
      }
      const cfg = (await res.json()) as FirebaseWebConfig;
      if (!cfg?.apiKey || !cfg?.projectId || !cfg?.appId) {
        cachedConfigPromise = null;
        return null;
      }
      return cfg;
    } catch {
      cachedConfigPromise = null;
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
  ttsModel?: string;
  ttsDailyLimitMinutes?: number;
  bibleBrainApiKey?: string;
  appCheckError?: string;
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
      ttsModel: resolvedTtsModelName,
      ttsDailyLimitMinutes: resolvedTtsDailyLimitMinutes,
      bibleBrainApiKey: resolvedBibleBrainApiKey,
      appCheckError: lastAppCheckError,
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
      ttsModel: resolvedTtsModelName,
      ttsDailyLimitMinutes: resolvedTtsDailyLimitMinutes,
      bibleBrainApiKey: resolvedBibleBrainApiKey,
      appCheckError: lastAppCheckError,
      reason: 'missing-firebase-config',
    };
  }

  if (!initializedApp) {
    initializedApp = getApps().length > 0 ? getApp() : initializeApp(cfg);
  }

  const defaultKey =
    (import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined) || DEFAULT_RECAPTCHA_SITE_KEY;

  if (!rcFetchPromise) {
    const appForRc = initializedApp;
    rcFetchPromise = (async () => {
      try {
        const rc = getRemoteConfig(appForRc);
        rc.settings.minimumFetchIntervalMillis = 5 * 60 * 1000;
        rc.defaultConfig = {
          ai_model_name: DEFAULT_GEMINI_MODEL,
          image_model_name: DEFAULT_IMAGE_MODEL,
          image_gen_enabled: 'true',
          image_daily_limit: String(DEFAULT_IMAGE_DAILY_LIMIT),
          tts_model_name: DEFAULT_TTS_MODEL,
          tts_daily_limit_minutes: String(DEFAULT_TTS_DAILY_LIMIT_MINUTES),
          bible_brain_api_key: '',
          recaptcha_enterprise_site_key: defaultKey,
        };
        // Activate any cached Remote Config values immediately to avoid blocking cold start
        await activate(rc).catch(() => {});
        applyRemoteConfigValues(rc, defaultKey);

        // Refresh Remote Config in the background without blocking startup latency
        void fetchConfig(rc)
          .then(() => activate(rc))
          .then(() => {
            applyRemoteConfigValues(rc, defaultKey);
          })
          .catch(() => {
            rcFetchPromise = null;
          });
      } catch {
        resolvedSiteKey = defaultKey;
        rcFetchPromise = null;
      }
    })();
  }
  await rcFetchPromise;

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
      lastAppCheckError = undefined;
    } catch (err) {
      lastAppCheckError = extractRawErrorMessage(err);
    }
  }

  return {
    ready: true,
    model: resolvedModelName,
    imageModel: resolvedImageModelName,
    imageGenEnabled: resolvedImageGenEnabled,
    imageDailyLimit: resolvedImageDailyLimit,
    ttsModel: resolvedTtsModelName,
    ttsDailyLimitMinutes: resolvedTtsDailyLimitMinutes,
    bibleBrainApiKey: resolvedBibleBrainApiKey,
    appCheckError: lastAppCheckError,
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

  let lastAccumulated = '';
  let lastModelUsed = status.model;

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
          lastAccumulated = accumulated;
          lastModelUsed = modelName;
          callbacks.onChunk(accumulated);
        }
      }

      if (accumulated.trim()) {
        const inlineRefs = extractScripturesFromMarkdown(accumulated);
        return {
          text: accumulated,
          mode,
          modeLabel: callbacks.signal?.aborted ? `${modeLabel} (Stopped)` : modeLabel,
          source: 'live-ai',
          modelUsed: modelName,
          citedScriptures: mergeScriptureRefs(inlineRefs, fallback.citedScriptures),
          citedClips: alignedClips,
          followUps: fallback.followUps,
        };
      }
      if (callbacks.signal?.aborted) break;
    } catch {
      if (callbacks.signal?.aborted) break;
      // Try next Gemini model on transient 429 overload before falling back to Local RAG
    }
  }

  if (callbacks.signal?.aborted) {
    const partial = lastAccumulated.trim();
    const inlineRefs = partial ? extractScripturesFromMarkdown(partial) : [];
    return {
      text: partial || 'Generation stopped.',
      mode,
      modeLabel: `${modeLabel} (Stopped)`,
      source: 'live-ai',
      modelUsed: lastModelUsed,
      citedScriptures: mergeScriptureRefs(inlineRefs, fallback.citedScriptures),
      citedClips: alignedClips,
      followUps: fallback.followUps,
    };
  }

  return fallback;
}
