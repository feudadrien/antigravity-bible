import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  ResponseModality,
  type GenerationConfig,
  type SpeechConfig,
} from 'firebase/ai';
import type {
  AudioNarratorPreset,
  AudioReaderEngine,
  AudioSpeakerRole,
  BibleAudioTurn,
} from '../data/types';
import { base64ToBlob, loadAudioBlob, saveAudioBlob } from '../state/mediaStore';
import {
  buildTtsModelCandidates,
  DEFAULT_TTS_DAILY_LIMIT_MINUTES,
  extractAudioInlinePart,
  formatFirebaseAiError,
  getFirebaseAiRuntime,
} from './firebaseAi';

export interface VoiceCastPresetMeta {
  id: AudioNarratorPreset;
  label: string;
  tagline: string;
  voices: Record<AudioSpeakerRole, string>;
}

/**
 * 3 Reverent Classical Study Bible Voice Cast Presets mapped strictly to
 * Gemini 3.8 Flash TTS's 30 verified studio prebuilt voices.
 */
export const VOICE_CAST_PRESETS: VoiceCastPresetMeta[] = [
  {
    id: 'classic-deep',
    label: 'Classic Deep',
    tagline: 'Measured authoritative baritone narrator · dignified Christ/LORD voice',
    voices: {
      narrator: 'Charon',
      lord: 'Orus',
      prophet: 'Algenib',
      apostle: 'Alnilam',
      man: 'Alnilam',
      woman: 'Kore',
      angel: 'Schedar',
      crowd: 'Fenrir',
    },
  },
  {
    id: 'warm-clear',
    label: 'Warm Clear',
    tagline: 'Clear scholarly storytelling · expressive natural dialogue cast',
    voices: {
      narrator: 'Sadaltager',
      lord: 'Orus',
      prophet: 'Charon',
      apostle: 'Iapetus',
      man: 'Iapetus',
      woman: 'Sulafat',
      angel: 'Aoede',
      crowd: 'Rasalgethi',
    },
  },
  {
    id: 'gentle-devotional',
    label: 'Gentle Devotional',
    tagline: 'Unhurried calm devotional voice · soft contemplative warmth',
    voices: {
      narrator: 'Enceladus',
      lord: 'Algieba',
      prophet: 'Umbriel',
      apostle: 'Schedar',
      man: 'Schedar',
      woman: 'Vindemiatrix',
      angel: 'Achernar',
      crowd: 'Despina',
    },
  },
];

const PRESET_BY_ID = new Map<AudioNarratorPreset, VoiceCastPresetMeta>(
  VOICE_CAST_PRESETS.map((p) => [p.id, p]),
);

export function getVoicePresetMeta(preset: AudioNarratorPreset): VoiceCastPresetMeta {
  return PRESET_BY_ID.get(preset) || VOICE_CAST_PRESETS[0];
}

export function resolveVoiceForTurn(
  turn: BibleAudioTurn,
  preset: AudioNarratorPreset,
  engine: AudioReaderEngine,
): string {
  const meta = getVoicePresetMeta(preset);
  if (engine === 'ai-narrator') {
    return meta.voices.narrator;
  }
  return meta.voices[turn.role] || meta.voices.narrator;
}

export function buildAudioBlobCacheKey(
  chapterId: string,
  preset: AudioNarratorPreset,
  engine: AudioReaderEngine,
  turnId: string,
): string {
  return `tts:v3:${chapterId}:${preset}:${engine}:${turnId}`;
}

/**
 * Instruction-style prefixes that must never be spoken. Older director scripts (and some cached
 * clips) prepended phrases such as "Speak the following in a warm, reverent tone:" which Gemini TTS
 * reads aloud verbatim.
 */
const INSTRUCTION_PREFIX_RE =
  /^\s*(?:please\s+)?(?:speak|say|read|narrate|voice|perform)(?:\s+(?:aloud|slowly|clearly|warmly|reverently|softly|gently|expressively))?\s+(?:the\s+following|this\s+(?:passage|verse|text|line|scripture|transcript)|in\s+an?\s+[^:\n]{0,80}?\s(?:tone|voice|manner|style))[^:\n]{0,120}:\s*/i;
/** Bracketed stage directions like "[reverently]" or "{pause}" — KJV text never uses brackets. */
const STAGE_DIRECTION_RE = /\s*[[{][^\]}]{0,160}[\]}]\s*/g;

/**
 * Gemini 3.8 Flash TTS treats `text` strictly as a verbatim transcript (wrapped
 * instructions are spoken aloud and `systemInstruction` is rejected with HTTP 400).
 * This returns ONLY the words to be heard: stage directions and instruction prefixes are removed.
 */
export function buildTtsTranscriptInput(turn: BibleAudioTurn): string {
  let text = String(turn.text || '');
  // Strip repeated instruction prefixes (e.g. "Speak the following…: Read this verse: …")
  for (let i = 0; i < 3; i++) {
    const next = text.replace(INSTRUCTION_PREFIX_RE, '');
    if (next === text) break;
    text = next;
  }
  text = text.replace(STAGE_DIRECTION_RE, ' ');
  // Drop wrapping quotes the director may add around the verbatim line.
  text = text.replace(/^\s*["“]([^"“”]*)["”]\s*$/, '$1');
  return text.replace(/\s{2,}/g, ' ').trim();
}

/** Per-request ceiling for a single Gemini TTS call before we abort and retry/fail over. */
export const TTS_REQUEST_TIMEOUT_MS = 18_000;
/** Extra attempts per model for transient failures (timeouts, 429/5xx, network blips). */
export const TTS_TRANSIENT_RETRIES = 2;

function isTransientTtsError(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message || err || '').toLowerCase();
  return /timeout|timed out|network|fetch|failed to fetch|503|502|504|500|429|unavailable|overloaded|deadline|econnreset|resource_exhausted/.test(
    msg,
  );
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new Error('Audio synthesis cancelled.'));
      },
      { once: true },
    );
  });
}

/** Races `task` against a timeout and the caller's AbortSignal. */
export function withTtsTimeout<T>(
  task: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Audio synthesis cancelled.'));
      return;
    }
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      fn();
    };
    const onAbort = () => finish(() => reject(new Error('Audio synthesis cancelled.')));
    const timer = setTimeout(
      () => finish(() => reject(new Error(`TTS request timeout after ${timeoutMs}ms`))),
      timeoutMs,
    );
    signal?.addEventListener('abort', onAbort, { once: true });
    task.then(
      (value) => finish(() => resolve(value)),
      (err) => finish(() => reject(err)),
    );
  });
}


// --- Per-browser daily TTS minutes soft counter (Blaze safeguard) ---

const DAILY_TTS_QUOTA_KEY = 'rcn_audio_tts_daily_sec_v1';

interface DailyTtsUsage {
  date: string;
  seconds: number;
}

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getDailyTtsUsage(limitMinutes = DEFAULT_TTS_DAILY_LIMIT_MINUTES): {
  usedSeconds: number;
  usedMinutes: number;
  limitMinutes: number;
  remainingSeconds: number;
} {
  const today = todayKey();
  let usedSeconds = 0;
  try {
    const raw = localStorage.getItem(DAILY_TTS_QUOTA_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DailyTtsUsage;
      if (parsed?.date === today && Number.isFinite(parsed.seconds)) {
        usedSeconds = Math.max(0, parsed.seconds);
      }
    }
  } catch {
    // ignore storage errors
  }
  const limitSeconds = Math.max(60, limitMinutes * 60);
  return {
    usedSeconds,
    usedMinutes: Math.round((usedSeconds / 60) * 10) / 10,
    limitMinutes,
    remainingSeconds: Math.max(0, limitSeconds - usedSeconds),
  };
}

export function recordDailyTtsSeconds(deltaSeconds: number): void {
  if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
  const today = todayKey();
  const current = getDailyTtsUsage();
  try {
    const next: DailyTtsUsage = {
      date: today,
      seconds: Math.round(current.usedSeconds + deltaSeconds),
    };
    localStorage.setItem(DAILY_TTS_QUOTA_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function resetDailyTtsUsage(): void {
  try {
    localStorage.removeItem(DAILY_TTS_QUOTA_KEY);
  } catch {
    // ignore
  }
}

/**
 * Wraps headerless 16-bit signed little-endian PCM (24 kHz mono) in a standard 44-byte RIFF WAV header
 * when a Gemini TTS response returns raw `audio/L16` instead of `audio/wav`.
 */
function ensurePlayableWavBlob(base64: string, mimeType: string): Blob {
  const lower = mimeType.toLowerCase();
  if (!lower.includes('l16') && !lower.includes('pcm')) {
    return base64ToBlob(base64, mimeType);
  }

  const rateMatch = /rate=(\d+)/i.exec(mimeType);
  const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
  let binary: string;
  try {
    const clean = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64;
    binary = atob(clean);
  } catch {
    return new Blob([], { type: 'audio/wav' });
  }
  const dataLen = binary.length;
  const wavBytes = new Uint8Array(44 + dataLen);
  const view = new DataView(wavBytes.buffer);

  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) wavBytes[off + i] = str.charCodeAt(i);
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataLen, true);
  for (let i = 0; i < dataLen; i++) {
    wavBytes[44 + i] = binary.charCodeAt(i);
  }
  return new Blob([wavBytes], { type: 'audio/wav' });
}

export interface SynthesizedTurnAudio {
  blob: Blob;
  voiceName: string;
  modelUsed: string;
  fromLocalCache: boolean;
}

/**
 * Synthesizes a single KJV speaking turn with Gemini 3.8 Flash TTS (with failover to Flash-Lite TTS)
 * and caches the returned audio blob in local IndexedDB for $0 instant offline replay.
 */
export async function synthesizeBibleAudioTurn(
  chapterId: string,
  turn: BibleAudioTurn,
  preset: AudioNarratorPreset,
  engine: Exclude<AudioReaderEngine, 'classic-kjv'>,
  signal?: AbortSignal,
): Promise<SynthesizedTurnAudio> {
  const voiceName = resolveVoiceForTurn(turn, preset, engine);
  const cacheKey = buildAudioBlobCacheKey(chapterId, preset, engine, turn.id);

  // 1. Local IndexedDB cache hit -> instant $0 offline replay
  const cached = await loadAudioBlob(cacheKey);
  if (cached && cached.size > 100) {
    return {
      blob: cached,
      voiceName,
      modelUsed: 'indexeddb-cache',
      fromLocalCache: true,
    };
  }

  if (signal?.aborted) throw new Error('Audio synthesis cancelled.');

  const runtime = await getFirebaseAiRuntime();
  if (!runtime.ready || !runtime.app) {
    throw new Error(
      runtime.reason === 'offline'
        ? 'OFFLINE_TTS_UNAVAILABLE'
        : 'FIREBASE_AI_UNAVAILABLE',
    );
  }

  const usage = getDailyTtsUsage(runtime.ttsDailyLimitMinutes);
  if (usage.remainingSeconds <= 0) {
    throw new Error(
      `Daily AI Audio Reader limit reached (${usage.limitMinutes} min/day). Switch to Classic Human KJV mode or reset the daily counter in Audio Settings.`,
    );
  }

  const ai = getAI(runtime.app, { backend: new GoogleAIBackend() });
  const candidates = buildTtsModelCandidates(runtime.ttsModel);

  // Gemini 3.8 Flash TTS treats the `text` field strictly as a verbatim transcript
  // (systemInstruction is disabled on TTS models and wrapped instructions are read aloud).
  // Passing pure verbatim KJV text keeps every verse 100% accurate and ~5x faster/cheaper.
  const ttsTranscript = buildTtsTranscriptInput(turn);
  if (!ttsTranscript) {
    throw new Error('EMPTY_TTS_TRANSCRIPT');
  }

  const speechConfig: SpeechConfig = {
    voiceConfig: {
      prebuiltVoiceConfig: {
        voiceName,
      },
    },
  };

  let lastError: unknown = null;
  for (const modelName of candidates) {
    for (let attempt = 0; attempt <= TTS_TRANSIENT_RETRIES; attempt++) {
      if (signal?.aborted) throw new Error('Audio synthesis cancelled.');
      try {
        const generationConfig: GenerationConfig = {
          responseModalities: [ResponseModality.AUDIO],
          speechConfig,
        };
        const model = getGenerativeModel(ai, {
          model: modelName,
          generationConfig,
        });
        const res = await withTtsTimeout(
          model.generateContent(ttsTranscript),
          TTS_REQUEST_TIMEOUT_MS,
          signal,
        );
        const extracted = extractAudioInlinePart(res.response);
        if (extracted.inlineData?.data) {
          const blob = ensurePlayableWavBlob(
            extracted.inlineData.data,
            extracted.inlineData.mimeType || 'audio/wav',
          );
          if (blob.size > 100) {
            void saveAudioBlob(cacheKey, blob).catch(() => {});
            const estSeconds = Math.max(2, Math.round(turn.text.split(/\s+/).length / 2.4));
            recordDailyTtsSeconds(estSeconds);
            return {
              blob,
              voiceName,
              modelUsed: modelName,
              fromLocalCache: false,
            };
          }
        }
        lastError = new Error(extracted.errorReason || 'No audio returned by Gemini TTS.');
        // An empty response is usually transient (safety blip / truncated stream): retry once more.
        if (attempt < TTS_TRANSIENT_RETRIES) {
          await sleep(400 * (attempt + 1), signal);
          continue;
        }
      } catch (err) {
        if (signal?.aborted) throw new Error('Audio synthesis cancelled.');
        lastError = err;
        const formatted = formatFirebaseAiError(err);
        if (formatted.isAppCheck || formatted.isBillingOrQuota) {
          throw new Error(formatted.summary);
        }
        if (isTransientTtsError(err) && attempt < TTS_TRANSIENT_RETRIES) {
          await sleep(600 * 2 ** attempt, signal);
          continue;
        }
      }
      break; // non-transient failure or retries exhausted -> try next model
    }
  }

  const formatted = formatFirebaseAiError(lastError);
  throw new Error(formatted.summary || 'Unable to synthesize AI Bible narration.');
}

function chunkBrowserSpeechText(text: string, maxLen = 220): string[] {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return [trimmed];

  const chunks: string[] = [];
  let remaining = trimmed;

  while (remaining.length > maxLen) {
    const windowSlice = remaining.slice(0, maxLen);
    // Prefer sentence boundary, then clause boundary, then word boundary
    let splitIdx = -1;
    const sentenceMatch = /.*[.!?](?=\s|$)/.exec(windowSlice);
    if (sentenceMatch && sentenceMatch[0].length >= 40) {
      splitIdx = sentenceMatch[0].length;
    } else {
      const clauseMatch = /.*[;:,](?=\s|$)/.exec(windowSlice);
      if (clauseMatch && clauseMatch[0].length >= 40) {
        splitIdx = clauseMatch[0].length;
      } else {
        const lastSpace = windowSlice.lastIndexOf(' ');
        splitIdx = lastSpace >= 40 ? lastSpace : maxLen;
      }
    }
    const piece = remaining.slice(0, splitIdx).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(splitIdx).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks.length > 0 ? chunks : [trimmed];
}

/**
 * Offline / fallback browser Web Speech API synthesis for a single KJV speaking turn.
 */
export function speakTurnWithBrowserFallback(
  turn: BibleAudioTurn,
  playbackRate: number,
  voiceVolume: number,
  onEnd: () => void,
  onError?: () => void,
): { stop: () => void } {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onError?.();
    return { stop: () => {} };
  }
  try {
    window.speechSynthesis.cancel();
    const spokenText = buildTtsTranscriptInput(turn) || turn.text;
    const chunks = chunkBrowserSpeechText(spokenText, 220);
    const voices = window.speechSynthesis.getVoices();
    const enVoice =
      voices.find((v) => /en[-_]GB/i.test(v.lang) && /natural|neural|google|daniel/i.test(v.name)) ||
      voices.find((v) => /en[-_]US/i.test(v.lang) && /natural|neural|google/i.test(v.name)) ||
      voices.find((v) => /^en/i.test(v.lang));

    let stopped = false;
    let currentUtter: SpeechSynthesisUtterance | null = null;
    let watchdog: ReturnType<typeof setTimeout> | null = null;
    // Chrome silently halts long utterances after ~15s unless the engine is nudged.
    const keepAlive = setInterval(() => {
      if (stopped) return;
      try {
        if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
          window.speechSynthesis.pause();
          window.speechSynthesis.resume();
        }
      } catch {
        // ignore
      }
    }, 10_000);

    const clearTimers = () => {
      clearInterval(keepAlive);
      if (watchdog) clearTimeout(watchdog);
      watchdog = null;
    };

    const speakChunk = (idx: number) => {
      if (stopped) return;
      if (watchdog) clearTimeout(watchdog);
      if (idx >= chunks.length) {
        stopped = true;
        clearTimers();
        onEnd();
        return;
      }
      const utter = new SpeechSynthesisUtterance(chunks[idx]);
      utter.lang = 'en-US';
      const rate = Math.max(0.6, Math.min(2, playbackRate * 0.94));
      utter.rate = rate;
      utter.volume = Math.max(0, Math.min(1, voiceVolume));
      utter.pitch = turn.role === 'lord' ? 0.88 : turn.role === 'woman' ? 1.08 : 0.96;
      if (enVoice) utter.voice = enVoice;

      let advanced = false;
      const advance = () => {
        if (stopped || advanced) return;
        advanced = true;
        speakChunk(idx + 1);
      };
      utter.onend = advance;
      utter.onerror = (ev) => {
        if (stopped || advanced) return;
        // 'interrupted'/'canceled' fire when we cancel ourselves; anything else is fatal.
        const code = (ev as SpeechSynthesisErrorEvent | undefined)?.error;
        if (code === 'interrupted' || code === 'canceled') return;
        stopped = true;
        clearTimers();
        onError?.();
      };
      currentUtter = utter;
      window.speechSynthesis.speak(utter);

      // Watchdog: ~14 chars/sec at 1x plus generous slack. If onend never fires, move on.
      const expectedMs = (chunks[idx].length / 14 / rate) * 1000;
      watchdog = setTimeout(() => {
        if (stopped || advanced) return;
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
        advance();
      }, expectedMs + 8000);
    };

    speakChunk(0);

    return {
      stop: () => {
        stopped = true;
        clearTimers();
        if (currentUtter) {
          currentUtter.onend = null;
          currentUtter.onerror = null;
          currentUtter = null;
        }
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      },
    };
  } catch {
    onError?.();
    return { stop: () => {} };
  }
}
