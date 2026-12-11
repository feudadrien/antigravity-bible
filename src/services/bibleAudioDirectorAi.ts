import { getAI, getGenerativeModel, GoogleAIBackend, Schema } from 'firebase/ai';
import type {
  AudioScoreMood,
  AudioSpeakerRole,
  BibleAudioCastMember,
  BibleAudioScript,
  BibleAudioTurn,
  BibleVerse,
} from '../data/types';
import { resolveDefaultMusicMoodForChapter } from './audioMixer';
import {
  DEFAULT_GEMINI_MODEL,
  FALLBACK_GEMINI_MODELS,
  formatFirebaseAiError,
  getFirebaseAiRuntime,
} from './firebaseAi';
import {
  buildCanonicalAudioScriptId,
  fetchSharedAudioScript,
  publishSharedAudioScript,
} from './sharedAudioScriptStore';

const VALID_ROLES = new Set<AudioSpeakerRole>([
  'narrator',
  'lord',
  'prophet',
  'apostle',
  'man',
  'woman',
  'angel',
  'crowd',
]);

const VALID_MOODS = new Set<AudioScoreMood>([
  'psalms-harp',
  'gospels-levantine',
  'prophecy-cinematic',
  'epistles-piano',
  'sanctuary-strings',
]);

const DEFAULT_ROLE_VOICE: Record<AudioSpeakerRole, string> = {
  narrator: 'Charon',
  lord: 'Orus',
  prophet: 'Algenib',
  apostle: 'Alnilam',
  man: 'Alnilam',
  woman: 'Kore',
  angel: 'Schedar',
  crowd: 'Fenrir',
};

const AUDIO_DIRECTOR_SCHEMA = Schema.object({
  properties: {
    recommendedMood: Schema.string({
      description:
        'Exactly one of: psalms-harp, gospels-levantine, prophecy-cinematic, epistles-piano, sanctuary-strings.',
    }),
    cast: Schema.array({
      items: Schema.object({
        properties: {
          speaker: Schema.string({
            description: 'Short speaker name (e.g. Narrator, Jesus, The LORD, Moses, Mary, Angel, Disciples).',
          }),
          role: Schema.string({
            description: 'One of: narrator, lord, prophet, apostle, man, woman, angel, crowd.',
          }),
        },
      }),
    }),
    turns: Schema.array({
      items: Schema.object({
        properties: {
          verseNum: Schema.integer({ description: 'Exact KJV verse number.' }),
          speaker: Schema.string({ description: 'Speaker name matching cast.' }),
          role: Schema.string({
            description: 'One of: narrator, lord, prophet, apostle, man, woman, angel, crowd.',
          }),
          style: Schema.string({
            description:
              'Concise reverent acting direction (e.g. "calm compassionate authority", "measured narrative", "solemn prophetic clarity").',
          }),
          text: Schema.string({
            description: 'EXACT verbatim KJV text for this speaking turn — zero altered or omitted words.',
          }),
          pauseAfterMs: Schema.integer({
            description: 'Natural dramatic pause after this turn in milliseconds (180..900).',
          }),
        },
      }),
    }),
  },
});

function normalizeWordsForComparison(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Verifies that AI-generated dramatic turns preserve the KJV text verbatim (no dropped verses,
 * no modernized paraphrases). Allows only minor punctuation/whitespace normalization.
 */
export function verifyKjvVerbatimIntegrity(
  verses: BibleVerse[],
  turns: BibleAudioTurn[],
): boolean {
  if (verses.length === 0 || turns.length === 0) return false;
  const byVerse = new Map<number, string[]>();
  for (const t of turns) {
    const arr = byVerse.get(t.verseNum) || [];
    arr.push(t.text);
    byVerse.set(t.verseNum, arr);
  }
  for (const v of verses) {
    const parts = byVerse.get(v.v);
    if (!parts || parts.length === 0) return false;
    const expected = normalizeWordsForComparison(v.text);
    const actual = normalizeWordsForComparison(parts.join(' '));
    if (expected !== actual) return false;
  }
  return true;
}

const LORD_SPEECH_LEAD =
  /\b(?:Jesus|Christ|the LORD|LORD God|God)\b[^:;.]{0,48}\b(?:said|saith|spake|answered|cried|called|commanded)\b/i;
const PROPHET_SPEECH_LEAD =
  /\b(?:Moses|Isaiah|Jeremiah|Ezekiel|Daniel|Elijah|Elisha|Samuel|David|Solomon|Joshua|Paul|Peter|John|angel|seraphim)\b[^:;.]{0,48}\b(?:said|saith|spake|answered|cried)\b/i;

/**
 * Zero-AI deterministic KJV dramatic turn splitter:
 * Guarantees 100% verbatim KJV text with respectful speaker cues (splitting clear colon/quote
 * transitions for Christ/LORD or Prophets when obvious, and pacing every verse cleanly).
 */
export function buildDeterministicBibleAudioScript(
  bookSlug: string,
  chapter: number,
  verses: BibleVerse[],
): BibleAudioScript {
  const chapterId = `${bookSlug.toLowerCase().trim()}-${chapter}`;
  const scriptId = buildCanonicalAudioScriptId(chapterId);
  const recommendedMood = resolveDefaultMusicMoodForChapter(bookSlug, chapter);
  const nowIso = new Date().toISOString();

  const castMap = new Map<string, BibleAudioCastMember>();
  const ensureCast = (speaker: string, role: AudioSpeakerRole) => {
    if (!castMap.has(speaker)) {
      castMap.set(speaker, {
        speaker,
        role,
        voice: DEFAULT_ROLE_VOICE[role],
      });
    }
  };
  ensureCast('Narrator', 'narrator');

  const baseStyle =
    recommendedMood === 'psalms-harp'
      ? 'reverent lyrical poetic cadence, unhurried warmth'
      : recommendedMood === 'prophecy-cinematic'
        ? 'solemn prophetic clarity, measured gravitas'
        : recommendedMood === 'epistles-piano'
          ? 'warm pastoral teaching clarity, thoughtful rhythm'
          : recommendedMood === 'sanctuary-strings'
            ? 'dignified reverent narration, serene pace'
            : 'measured classical Study Bible narration, warm clarity';

  const turns: BibleAudioTurn[] = [];
  let activeSpeaker: { speaker: string; role: AudioSpeakerRole; style: string } | null = null;
  let seq = 1;

  for (const v of verses) {
    const raw = v.text.trim();
    if (!raw) continue;

    // Detect classic KJV speech introductions like "And Jesus said unto them, Verily..."
    const colonOrCommaLead = /^([^,;:]{3,75}\b(?:said|saith|spake|answered|cried|saying)\b[^,;:.]{0,45}[,:])\s+(.+)$/i.exec(
      raw,
    );

    if (colonOrCommaLead && colonOrCommaLead[2].length >= 14) {
      const lead = colonOrCommaLead[1].trim();
      const spoken = colonOrCommaLead[2].trim();

      let nextRole: AudioSpeakerRole = 'man';
      let nextSpeaker = 'Speaker';
      let nextStyle = 'earnest dignified biblical speech';

      if (LORD_SPEECH_LEAD.test(lead)) {
        nextRole = 'lord';
        nextSpeaker = /\bJesus|Christ\b/i.test(lead) ? 'Jesus' : 'The LORD';
        nextStyle = 'calm, compassionate, dignified divine authority';
      } else if (/\bangel\b/i.test(lead)) {
        nextRole = 'angel';
        nextSpeaker = 'Angel';
        nextStyle = 'clear, resonant, reverent heavenly messenger';
      } else if (/\b(?:Mary|Martha|Sarah|Ruth|Esther|Hannah|Rebekah|woman|she)\b/i.test(lead)) {
        nextRole = 'woman';
        nextSpeaker = 'Woman';
        nextStyle = 'warm, clear, heartfelt delivery';
      } else if (/\b(?:disciples|people|multitude|crowd|Pharisees|elders|they)\b/i.test(lead)) {
        nextRole = 'crowd';
        nextSpeaker = 'Disciples & Crowd';
        nextStyle = 'engaged conversational biblical dialogue';
      } else if (PROPHET_SPEECH_LEAD.test(lead)) {
        const m = /\b(Moses|Isaiah|Jeremiah|Ezekiel|Daniel|Elijah|Elisha|Samuel|David|Solomon|Joshua|Paul|Peter|John)\b/i.exec(
          lead,
        );
        nextRole = /\b(Paul|Peter|John)\b/i.test(lead) ? 'apostle' : 'prophet';
        nextSpeaker = m ? m[1] : 'Prophet';
        nextStyle = 'grounded, earnest prophetic conviction';
      }

      if (nextSpeaker !== 'Speaker') {
        ensureCast(nextSpeaker, nextRole);
        turns.push({
          id: `t-${seq++}`,
          verseNum: v.v,
          speaker: 'Narrator',
          role: 'narrator',
          style: baseStyle,
          text: lead,
          pauseAfterMs: 180,
        });
        turns.push({
          id: `t-${seq++}`,
          verseNum: v.v,
          speaker: nextSpeaker,
          role: nextRole,
          style: nextStyle,
          text: spoken,
          pauseAfterMs: 340,
        });
        activeSpeaker =
          nextRole === 'lord' && ['matthew', 'mark', 'luke', 'john'].includes(bookSlug)
            ? { speaker: nextSpeaker, role: nextRole, style: nextStyle }
            : null;
        continue;
      }
    }

    // If inside an extended Gospel discourse of Jesus (e.g. John 14-17, Matthew 5-7), continue gently until narration resumes
    const looksLikeNarration =
      /^(?:And|Then|Now|But|When|After|In|For\s+when|Jesus|He|They)\b[^.]{0,50}\b(?:went|came|departed|beheld|saw|heard|answered|said|spake|cried)\b/i.test(
        raw,
      );
    if (activeSpeaker && !looksLikeNarration) {
      turns.push({
        id: `t-${seq++}`,
        verseNum: v.v,
        speaker: activeSpeaker.speaker,
        role: activeSpeaker.role,
        style: activeSpeaker.style,
        text: raw,
        pauseAfterMs: 320,
      });
      continue;
    }

    activeSpeaker = null;
    turns.push({
      id: `t-${seq++}`,
      verseNum: v.v,
      speaker: 'Narrator',
      role: 'narrator',
      style: baseStyle,
      text: raw,
      pauseAfterMs: 300,
    });
  }

  return {
    id: scriptId,
    chapterId,
    bookSlug: bookSlug.toLowerCase().trim(),
    chapter,
    recommendedMood,
    cast: [...castMap.values()],
    turns,
    generatedModel: 'deterministic-kjv-v1',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Resolves a dramatic reading script for any KJV chapter:
 * 1. Checks shared Firestore / localStorage cache first for cross-device voice casting consistency.
 * 2. When online and below ~45 verses (so structured JSON stays fast & exact), asks Gemini Director
 *    to parse dialogue speakers, roles, vocal acting cues, and musical mood while preserving 100%
 *    verbatim KJV text (strictly verified via `verifyKjvVerbatimIntegrity`).
 * 3. Falls back seamlessly to our deterministic verbatim KJV splitter whenever offline, rate-limited,
 *    on very long chapters (e.g. Psalm 119), or if any word differs from the KJV source.
 */
export async function getOrBuildBibleAudioScript(
  bookSlug: string,
  bookName: string,
  chapter: number,
  verses: BibleVerse[],
  options?: { allowAiDirector?: boolean; signal?: AbortSignal },
): Promise<{ script: BibleAudioScript; fromCache: boolean; usedAiDirector: boolean }> {
  const chapterId = `${bookSlug.toLowerCase().trim()}-${chapter}`;
  const signal = options?.signal;

  // Step 1: Shared cache check (memory -> localStorage -> Firestore)
  const cached = await fetchSharedAudioScript(chapterId);
  if (cached && verifyKjvVerbatimIntegrity(verses, cached.turns)) {
    return { script: cached, fromCache: true, usedAiDirector: cached.generatedModel !== 'deterministic-kjv-v1' };
  }

  const deterministic = buildDeterministicBibleAudioScript(bookSlug, chapter, verses);

  // Skip LLM director when aborted, for very long chapters (> 55 verses), or when AI is disabled
  if (signal?.aborted || options?.allowAiDirector === false || verses.length === 0 || verses.length > 55) {
    return { script: deterministic, fromCache: false, usedAiDirector: false };
  }

  const runtime = await getFirebaseAiRuntime();
  if (signal?.aborted || !runtime.ready || !runtime.app) {
    return { script: deterministic, fromCache: false, usedAiDirector: false };
  }

  const ai = getAI(runtime.app, { backend: new GoogleAIBackend() });
  const candidates = [...new Set([runtime.model || DEFAULT_GEMINI_MODEL, ...FALLBACK_GEMINI_MODELS])];

  const verseLines = verses.map((v) => `v.${v.v}: ${v.text}`).join('\n');
  const prompt = [
    `You are the Reverent Classical Study Bible Audio Director preparing ${bookName} ${chapter} (King James Version) for studio voice casting.`,
    '',
    'STRICT RULES:',
    '1. PRESERVE EVERY SINGLE KJV WORD 100% VERBATIM. Never modernize, paraphrase, drop, or add any words to "text". Every verse from v.1 to the last verse must appear in order with all its exact words.',
    '2. Split dialogue verses cleanly so the Narrator reads narrative framing ("And Jesus answered and said unto them,") and the spoken words go to the speaker ("Jesus", role "lord").',
    '3. Reserve role "lord" strictly for the words of Jesus Christ or the LORD God, with a calm, dignified, reverent acting style (never theatrical or cartoonish).',
    '4. For non-dialogue books (Psalms, Proverbs, Epistles), keep the Narrator as speaker with nuanced reverent style cues matching the emotional arc of each verse.',
    '5. Choose the best recommendedMood from: psalms-harp, gospels-levantine, prophecy-cinematic, epistles-piano, sanctuary-strings.',
    '',
    'KJV CHAPTER TEXT:',
    verseLines,
  ].join('\n');

  for (const modelName of candidates) {
    if (signal?.aborted) break;
    try {
      const model = getGenerativeModel(ai, {
        model: modelName,
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: AUDIO_DIRECTOR_SCHEMA,
          maxOutputTokens: 6500,
        },
      });
      const res = await model.generateContent(prompt);
      if (signal?.aborted) break;
      const parsed = JSON.parse(res.response.text()) as {
        recommendedMood?: string;
        cast?: { speaker?: string; role?: string }[];
        turns?: {
          verseNum?: number;
          speaker?: string;
          role?: string;
          style?: string;
          text?: string;
          pauseAfterMs?: number;
        }[];
      };

      const moodRaw = String(parsed.recommendedMood || '').trim() as AudioScoreMood;
      const recommendedMood = VALID_MOODS.has(moodRaw)
        ? moodRaw
        : deterministic.recommendedMood;

      const rawTurns = Array.isArray(parsed.turns) ? parsed.turns : [];
      const turns: BibleAudioTurn[] = rawTurns
        .map((t, idx) => {
          const roleRaw = String(t.role || 'narrator').toLowerCase().trim() as AudioSpeakerRole;
          const role: AudioSpeakerRole = VALID_ROLES.has(roleRaw) ? roleRaw : 'narrator';
          const pauseMs =
            typeof t.pauseAfterMs === 'number' && Number.isFinite(t.pauseAfterMs)
              ? Math.max(150, Math.min(1200, Math.round(t.pauseAfterMs)))
              : 300;
          return {
            id: `t-${idx + 1}`,
            verseNum: Math.max(1, Math.min(176, Math.round(Number(t.verseNum || 1)))),
            speaker: String(t.speaker || 'Narrator').trim().slice(0, 48) || 'Narrator',
            role,
            style: String(t.style || 'measured reverent Study Bible delivery').trim().slice(0, 120),
            text: String(t.text || '').trim().slice(0, 1600),
            pauseAfterMs: pauseMs,
          };
        })
        .filter((t) => t.text.length > 0);

      if (!verifyKjvVerbatimIntegrity(verses, turns)) {
        // Strict KJV fidelity guarantee: reject any hallucinated/altered wording
        break;
      }

      const castMap = new Map<string, BibleAudioCastMember>();
      for (const c of parsed.cast || []) {
        const sp = String(c.speaker || '').trim().slice(0, 48);
        if (!sp) continue;
        const roleRaw = String(c.role || 'narrator').toLowerCase().trim() as AudioSpeakerRole;
        const role: AudioSpeakerRole = VALID_ROLES.has(roleRaw) ? roleRaw : 'narrator';
        castMap.set(sp, { speaker: sp, role, voice: DEFAULT_ROLE_VOICE[role] });
      }
      for (const t of turns) {
        if (!castMap.has(t.speaker)) {
          castMap.set(t.speaker, {
            speaker: t.speaker,
            role: t.role,
            voice: DEFAULT_ROLE_VOICE[t.role],
          });
        }
      }

      const nowIso = new Date().toISOString();
      const built: BibleAudioScript = {
        id: buildCanonicalAudioScriptId(chapterId),
        chapterId,
        bookSlug: bookSlug.toLowerCase().trim(),
        chapter,
        recommendedMood,
        cast: [...castMap.values()].slice(0, 12),
        turns,
        generatedModel: modelName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      void publishSharedAudioScript(built).catch(() => {});
      return { script: built, fromCache: false, usedAiDirector: true };
    } catch (err) {
      const formatted = formatFirebaseAiError(err);
      if (formatted.isAppCheck || formatted.isBillingOrQuota) {
        break;
      }
      // Try next fallback candidate or fall through to deterministic splitter
    }
  }

  return { script: deterministic, fromCache: false, usedAiDirector: false };
}
