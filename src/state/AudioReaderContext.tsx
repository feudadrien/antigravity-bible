import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BIBLE_BOOKS, BOOK_BY_SLUG, loadBibleBook } from '../data/bibleLoader';
import type {
  AudioMusicMood,
  AudioNarratorPreset,
  AudioReaderEngine,
  AudioReaderPreferences,
  AudioScoreMood,
  AudioSleepTimerPreset,
  AudioSpeakerRole,
  BibleAudioScript,
  BibleAudioTurn,
  BibleVerse,
  ReadingPlanChapterRef,
  SpokenPassageAudioSource,
} from '../data/types';
import type { ClassicVerseTimestamp } from '../services/classicKjvAudio';
import { useStore } from './store';

type AudioMixerModule = typeof import('../services/audioMixer');
type BibleAudioDirectorModule = typeof import('../services/bibleAudioDirectorAi');
type BibleAudioTtsModule = typeof import('../services/bibleAudioTts');
type ClassicKjvAudioModule = typeof import('../services/classicKjvAudio');
type FirebaseAiModule = typeof import('../services/firebaseAi');

let audioMixerModCache: AudioMixerModule | null = null;
let audioMixerModPromise: Promise<AudioMixerModule> | null = null;
function loadAudioMixerMod(): Promise<AudioMixerModule> {
  if (audioMixerModCache) return Promise.resolve(audioMixerModCache);
  if (!audioMixerModPromise) {
    audioMixerModPromise = import('../services/audioMixer')
      .then((m) => {
        audioMixerModCache = m;
        return m;
      })
      .catch((err) => {
        audioMixerModPromise = null;
        throw err;
      });
  }
  return audioMixerModPromise;
}

let directorModPromise: Promise<BibleAudioDirectorModule> | null = null;
function loadBibleAudioDirectorMod(): Promise<BibleAudioDirectorModule> {
  if (!directorModPromise) {
    directorModPromise = import('../services/bibleAudioDirectorAi').catch((err) => {
      directorModPromise = null;
      throw err;
    });
  }
  return directorModPromise;
}

let ttsModPromise: Promise<BibleAudioTtsModule> | null = null;
function loadBibleAudioTtsMod(): Promise<BibleAudioTtsModule> {
  if (!ttsModPromise) {
    ttsModPromise = import('../services/bibleAudioTts').catch((err) => {
      ttsModPromise = null;
      throw err;
    });
  }
  return ttsModPromise;
}

let classicKjvModCache: ClassicKjvAudioModule | null = null;
let classicKjvModPromise: Promise<ClassicKjvAudioModule> | null = null;
function loadClassicKjvMod(): Promise<ClassicKjvAudioModule> {
  if (classicKjvModCache) return Promise.resolve(classicKjvModCache);
  if (!classicKjvModPromise) {
    classicKjvModPromise = import('../services/classicKjvAudio')
      .then((m) => {
        classicKjvModCache = m;
        return m;
      })
      .catch((err) => {
        classicKjvModPromise = null;
        throw err;
      });
  }
  return classicKjvModPromise;
}

let firebaseAiModPromise: Promise<FirebaseAiModule> | null = null;
function loadFirebaseAiMod(): Promise<FirebaseAiModule> {
  if (!firebaseAiModPromise) {
    firebaseAiModPromise = import('../services/firebaseAi').catch((err) => {
      firebaseAiModPromise = null;
      throw err;
    });
  }
  return firebaseAiModPromise;
}

function syncMixerPreferences(
  mixer: AudioMixerModule['audioMixer'],
  prefs: AudioReaderPreferences,
): void {
  mixer.setVoiceVolume(prefs.voiceVolume);
  mixer.setMusicVolume(prefs.musicVolume);
  mixer.setAutoDuck(prefs.autoDuckMusic);
}

export type AudioPlaybackStatus =
  | 'idle'
  | 'loading-script'
  | 'synthesizing'
  | 'playing'
  | 'paused'
  | 'error';

export interface AudioClockState {
  currentTimeSec: number;
  durationSec: number;
  sleepRemainingSec: number | null;
}

const INITIAL_CLOCK: AudioClockState = {
  currentTimeSec: 0,
  durationSec: 0,
  sleepRemainingSec: null,
};

export interface AudioSessionState {
  status: AudioPlaybackStatus;
  sourceKind: 'bible-chapter' | 'spoken-passage';
  bookSlug: string | null;
  bookName: string;
  chapter: number;
  activeVerse: number;
  totalVerses: number;
  passageId: string | null;
  passageTitle: string;
  passageSubtitle: string;
  activeSectionKey: string | null;
  returnRoute: string | null;
  activeSpeaker: string;
  activeRole: AudioSpeakerRole;
  activeEngine: AudioReaderEngine;
  activeMusicMood: AudioScoreMood | 'silence';
  usingBrowserFallback: boolean;
  classicProviderLabel: string;
  classicHasExactTimestamps: boolean;
  turnIndex: number;
  totalTurns: number;
  currentTimeSec: number;
  durationSec: number;
  script: BibleAudioScript | null;
  errorMessage: string | null;
  errorSuggestsClassic: boolean;
  sleepTimerPreset: AudioSleepTimerPreset;
  sleepRemainingSec: number | null;
  drawerOpen: boolean;
}

const INITIAL_SESSION: AudioSessionState = {
  status: 'idle',
  sourceKind: 'bible-chapter',
  bookSlug: null,
  bookName: '',
  chapter: 1,
  activeVerse: 1,
  totalVerses: 0,
  passageId: null,
  passageTitle: '',
  passageSubtitle: '',
  activeSectionKey: null,
  returnRoute: null,
  activeSpeaker: 'Narrator',
  activeRole: 'narrator',
  activeEngine: 'ai-dramatized',
  activeMusicMood: 'silence',
  usingBrowserFallback: false,
  classicProviderLabel: '',
  classicHasExactTimestamps: false,
  turnIndex: 0,
  totalTurns: 0,
  currentTimeSec: 0,
  durationSec: 0,
  script: null,
  errorMessage: null,
  errorSuggestsClassic: false,
  sleepTimerPreset: 'off',
  sleepRemainingSec: null,
  drawerOpen: false,
};

export interface AudioReaderContextValue {
  session: AudioSessionState;
  preferences: AudioReaderPreferences;
  playBibleChapter: (
    bookSlug: string,
    chapter: number,
    startVerse?: number,
    overrideEngine?: AudioReaderEngine,
  ) => Promise<void>;
  playChapterQueue: (
    chapters: ReadingPlanChapterRef[],
    onQueueComplete?: () => void,
  ) => Promise<void>;
  playSpokenPassage: (
    source: SpokenPassageAudioSource,
    startSectionKey?: string,
  ) => Promise<void>;
  jumpToSpokenSection: (sectionKey: string) => void;
  togglePlayPause: () => void;
  stopPlayback: () => void;
  pauseForExternalMedia: () => void;
  jumpToVerse: (verseNum: number, options?: { autoplay?: boolean }) => void;
  skipTurn: (delta: -1 | 1) => void;
  seekClassicSeconds: (seconds: number) => void;
  nextChapter: () => void;
  prevChapter: () => void;
  setSleepTimer: (preset: AudioSleepTimerPreset) => void;
  setDrawerOpen: (open: boolean) => void;
  updatePreferences: (patch: Partial<AudioReaderPreferences>) => void;
  toggleQuickMusicMute: () => void;
  switchToClassicAndPlay: () => void;
  openActivePassageInBible: () => void;
}

const AudioClockContext = createContext<AudioClockState>(INITIAL_CLOCK);
const AudioReaderContext = createContext<AudioReaderContextValue | null>(null);

function getAdjacentChapter(
  bookSlug: string,
  chapter: number,
  delta: -1 | 1,
): { bookSlug: string; bookName: string; chapter: number } | null {
  const idx = BIBLE_BOOKS.findIndex((b) => b.slug === bookSlug);
  if (idx < 0) return null;
  const cur = BIBLE_BOOKS[idx];
  if (delta === 1) {
    if (chapter < cur.chapters) {
      return { bookSlug: cur.slug, bookName: cur.name, chapter: chapter + 1 };
    }
    if (idx + 1 < BIBLE_BOOKS.length) {
      const next = BIBLE_BOOKS[idx + 1];
      return { bookSlug: next.slug, bookName: next.name, chapter: 1 };
    }
    return null;
  }
  if (chapter > 1) {
    return { bookSlug: cur.slug, bookName: cur.name, chapter: chapter - 1 };
  }
  if (idx > 0) {
    const prev = BIBLE_BOOKS[idx - 1];
    return { bookSlug: prev.slug, bookName: prev.name, chapter: prev.chapters };
  }
  return null;
}

export const AudioReaderProvider: React.FC<{
  onNavigateBible: (bookSlug: string, chapter: number, verse?: number) => void;
  onNavigatePath?: (path: string) => void;
  children: React.ReactNode;
}> = ({ onNavigateBible, onNavigatePath, children }) => {
  const { state, setAudioPreferences, showToast } = useStore();
  const preferences = state.audioPreferences;

  const [session, setSession] = useState<AudioSessionState>(() => ({
    ...INITIAL_SESSION,
    activeEngine: preferences.engine,
  }));
  const [clock, setClock] = useState<AudioClockState>(INITIAL_CLOCK);

  const combinedSession = useMemo<AudioSessionState>(
    () => ({
      ...session,
      currentTimeSec: clock.currentTimeSec,
      durationSec: clock.durationSec,
      sleepRemainingSec: clock.sleepRemainingSec,
    }),
    [session, clock],
  );

  // Mutable refs to keep async playback loops race-free across rapid user taps
  const runIdRef = useRef(0);
  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;
  const sessionRef = useRef(combinedSession);
  sessionRef.current = combinedSession;

  const versesRef = useRef<BibleVerse[]>([]);
  const scriptRef = useRef<BibleAudioScript | null>(null);
  const spokenSourceRef = useRef<SpokenPassageAudioSource | null>(null);
  const browserFallbackToastedRef = useRef(false);
  const classicTimestampsRef = useRef<ClassicVerseTimestamp[]>([]);
  // Separate CORS-attached element (Web Audio routed) vs unattached element (non-CORS mirrors)
  const classicAudioElRef = useRef<HTMLAudioElement | null>(null);
  const rawFallbackAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeClassicElRef = useRef<HTMLAudioElement | null>(null);
  const classicRoutedViaWebAudioRef = useRef(false);
  const remoteBibleBrainKeyRef = useRef<string | null>(null);
  const remoteBibleBrainFetchStartedRef = useRef(false);
  const activeVoiceHandleRef = useRef<{ stop: () => void; setRate?: (r: number) => void } | null>(
    null,
  );
  const turnAbortRef = useRef<AbortController | null>(null);
  const scriptAbortRef = useRef<AbortController | null>(null);
  const prefetchAbortRef = useRef<AbortController | null>(null);
  const turnPauseTimerRef = useRef<number | null>(null);
  const prefetchMapRef = useRef<Map<string, Promise<Blob | null>>>(new Map());
  const pausedTurnIdxRef = useRef<number>(0);
  const lastUnmutedMusicVolRef = useRef<number>(preferences.musicVolume > 0 ? preferences.musicVolume : 0.32);
  const sleepIntervalRef = useRef<number | null>(null);
  const sleepStopAtEndOfChapterRef = useRef(false);
  const chapterQueueRef = useRef<ReadingPlanChapterRef[]>([]);
  const hasActiveQueueRef = useRef(false);
  const onQueueCompleteRef = useRef<(() => void) | null>(null);
  // Consecutive AI TTS turn failures in the current chapter; after 2 we stay on the browser voice.
  const aiTurnFailuresRef = useRef(0);

  // Evict legacy narration blobs (tts:v1:/tts:v2:) that may contain spoken prompt wrappers.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void import('./mediaStore')
        .then((m) => m.purgeLegacyAudioBlobs())
        .catch(() => {
          // IndexedDB unavailable (private mode) — nothing to purge
        });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  // Keep Web Audio mixer synced with persisted audio preferences
  useEffect(() => {
    if (audioMixerModCache) {
      syncMixerPreferences(audioMixerModCache.audioMixer, preferences);
    }
    if (preferences.musicVolume > 0.01) {
      lastUnmutedMusicVolRef.current = preferences.musicVolume;
    }
    if (classicAudioElRef.current) {
      classicAudioElRef.current.playbackRate = preferences.playbackRate;
      if (!classicRoutedViaWebAudioRef.current) {
        classicAudioElRef.current.volume = preferences.voiceVolume;
      }
    }
    if (rawFallbackAudioRef.current) {
      rawFallbackAudioRef.current.playbackRate = preferences.playbackRate;
      rawFallbackAudioRef.current.volume = preferences.voiceVolume;
    }
    activeVoiceHandleRef.current?.setRate?.(preferences.playbackRate);
  }, [
    preferences.voiceVolume,
    preferences.musicVolume,
    preferences.autoDuckMusic,
    preferences.playbackRate,
  ]);

  // Dynamically crossfade music mood if user switches mood or adjusts music volume while playing
  useEffect(() => {
    const s = sessionRef.current;
    if (s.status !== 'playing' && s.status !== 'synthesizing') return;
    if (!s.bookSlug && !s.passageId) return;
    const isClassicDramatized =
      s.sourceKind === 'bible-chapter' &&
      s.activeEngine === 'classic-kjv' &&
      preferences.classicDramatized;
    const applyMood = (mixerMod: AudioMixerModule) => {
      const cur = sessionRef.current;
      if ((cur.status !== 'playing' && cur.status !== 'synthesizing') || (!cur.bookSlug && !cur.passageId)) {
        return;
      }
      const nextMood = mixerMod.resolveEffectiveMusicMood(
        preferences.musicMood,
        cur.bookSlug || '',
        cur.chapter,
        scriptRef.current?.recommendedMood,
        isClassicDramatized,
      );
      setSession((prev) =>
        prev.activeMusicMood === nextMood ? prev : { ...prev, activeMusicMood: nextMood },
      );
      void mixerMod.audioMixer.startMusicBed(nextMood);
    };
    if (audioMixerModCache) {
      applyMood(audioMixerModCache);
    } else {
      void loadAudioMixerMod().then(applyMood);
    }
  }, [preferences.musicMood, preferences.musicVolume, preferences.classicDramatized]);

  const detachClassicElementHandlers = (el: HTMLAudioElement | null) => {
    if (!el) return;
    el.onloadedmetadata = null;
    el.ontimeupdate = null;
    el.onended = null;
    el.onerror = null;
  };

  const clearTurnTimersAndVoice = useCallback(() => {
    if (turnPauseTimerRef.current != null) {
      window.clearTimeout(turnPauseTimerRef.current);
      turnPauseTimerRef.current = null;
    }
    turnAbortRef.current?.abort();
    turnAbortRef.current = null;
    scriptAbortRef.current?.abort();
    scriptAbortRef.current = null;
    prefetchAbortRef.current?.abort();
    prefetchAbortRef.current = null;
    activeVoiceHandleRef.current?.stop();
    activeVoiceHandleRef.current = null;
    audioMixerModCache?.audioMixer.stopActiveVoiceBuffer();
    for (const el of [classicAudioElRef.current, rawFallbackAudioRef.current]) {
      if (el) {
        detachClassicElementHandlers(el);
        try {
          el.pause();
        } catch {
          // ignore
        }
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, []);

  const clearSleepTimerInterval = useCallback(() => {
    if (sleepIntervalRef.current != null) {
      window.clearInterval(sleepIntervalRef.current);
      sleepIntervalRef.current = null;
    }
    sleepStopAtEndOfChapterRef.current = false;
  }, []);

  const stopPlayback = useCallback(() => {
    runIdRef.current += 1;
    clearTurnTimersAndVoice();
    clearSleepTimerInterval();
    audioMixerModCache?.audioMixer.stopMusicBed(0.5);
    prefetchMapRef.current.clear();
    activeClassicElRef.current = null;
    spokenSourceRef.current = null;
    scriptRef.current = null;
    chapterQueueRef.current = [];
    hasActiveQueueRef.current = false;
    onQueueCompleteRef.current = null;
    browserFallbackToastedRef.current = false;
    setClock(INITIAL_CLOCK);
    setSession(() => ({
      ...INITIAL_SESSION,
      activeEngine: prefsRef.current.engine,
      drawerOpen: false,
    }));
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = 'none';
      } catch {
        // ignore mediaSession cleanup errors
      }
    }
  }, [clearTurnTimersAndVoice, clearSleepTimerInterval]);

  const pausePlayback = useCallback(() => {
    const cur = sessionRef.current;
    if (cur.status !== 'playing' && cur.status !== 'synthesizing' && cur.status !== 'loading-script') {
      return;
    }
    runIdRef.current += 1;
    pausedTurnIdxRef.current = cur.turnIndex;
    clearTurnTimersAndVoice();
    prefetchMapRef.current.clear();
    audioMixerModCache?.audioMixer.stopMusicBed(0.45);
    setSession((prev) => ({
      ...prev,
      status: 'paused',
    }));
  }, [clearTurnTimersAndVoice]);

  const pauseForExternalMedia = useCallback(() => {
    const cur = sessionRef.current;
    if (cur.status === 'playing' || cur.status === 'synthesizing' || cur.status === 'loading-script') {
      pausePlayback();
    }
  }, [pausePlayback]);

  // Ref holder for mutual recursion between chapter completion and playBibleChapter
  const playBibleChapterRef = useRef<
    (
      bookSlug: string,
      chapter: number,
      startVerse?: number,
      overrideEngine?: AudioReaderEngine,
    ) => Promise<void>
  >(async () => {});

  const handleChapterFinished = useCallback(
    (runId: number) => {
      if (runId !== runIdRef.current) return;
      const cur = sessionRef.current;

      if (cur.sourceKind === 'spoken-passage') {
        const hadSleep = sleepStopAtEndOfChapterRef.current;
        sleepStopAtEndOfChapterRef.current = false;
        pausedTurnIdxRef.current = 0;
        const finishSpoken = () => {
          if (runId !== runIdRef.current) return;
          if (hadSleep) {
            setClock((prev) => ({ ...prev, sleepRemainingSec: null }));
          }
          setSession((prev) => ({
            ...prev,
            status: 'paused',
            ...(hadSleep ? { sleepTimerPreset: 'off' as const, sleepRemainingSec: null } : {}),
          }));
        };
        if (audioMixerModCache) {
          audioMixerModCache.audioMixer.fadeOutAll(3.5, finishSpoken);
        } else {
          finishSpoken();
        }
        if (hadSleep) {
          showToast('Sleep timer paused at end of passage.');
        }
        return;
      }

      if (sleepStopAtEndOfChapterRef.current) {
        sleepStopAtEndOfChapterRef.current = false;
        const finishSleep = () => {
          if (runId !== runIdRef.current) return;
          setClock((prev) => ({ ...prev, sleepRemainingSec: null }));
          setSession((prev) => ({
            ...prev,
            status: 'paused',
            sleepTimerPreset: 'off',
            sleepRemainingSec: null,
          }));
        };
        if (audioMixerModCache) {
          audioMixerModCache.audioMixer.fadeOutAll(3.5, finishSleep);
        } else {
          finishSleep();
        }
        showToast('Sleep timer paused at end of chapter.');
        return;
      }

      if (chapterQueueRef.current.length > 0) {
        const nextQueued = chapterQueueRef.current.shift()!;
        void playBibleChapterRef.current(nextQueued.bookSlug, nextQueued.chapter, 1, cur.activeEngine);
        return;
      }

      if (hasActiveQueueRef.current) {
        hasActiveQueueRef.current = false;
        const doneCb = onQueueCompleteRef.current;
        onQueueCompleteRef.current = null;
        doneCb?.();
        audioMixerModCache?.audioMixer.stopMusicBed(1.2);
        setSession((prev) => ({ ...prev, status: 'paused' }));
        return;
      }

      if (prefsRef.current.autoAdvanceChapter && cur.bookSlug) {
        const next = getAdjacentChapter(cur.bookSlug, cur.chapter, 1);
        if (next) {
          onNavigateBible(next.bookSlug, next.chapter, 1);
          void playBibleChapterRef.current(next.bookSlug, next.chapter, 1, cur.activeEngine);
          return;
        }
      }

      audioMixerModCache?.audioMixer.stopMusicBed(1.0);
      setSession((prev) => ({ ...prev, status: 'paused' }));
    },
    [onNavigateBible, showToast],
  );

  // Rolling prefetch of upcoming AI TTS turns (cancellable via AbortSignal)
  const prefetchTurnBlob = useCallback(
    (
      chapterId: string,
      turn: BibleAudioTurn,
      preset: AudioNarratorPreset,
      engine: Exclude<AudioReaderEngine, 'classic-kjv'>,
      signal?: AbortSignal,
    ): Promise<Blob | null> => {
      const key = `${chapterId}:${preset}:${engine}:${turn.id}`;
      const existing = prefetchMapRef.current.get(key);
      if (existing) return existing;

      const p = loadBibleAudioTtsMod()
        .then((ttsMod) => ttsMod.synthesizeBibleAudioTurn(chapterId, turn, preset, engine, signal))
        .then((res) => res.blob)
        .catch(() => {
          prefetchMapRef.current.delete(key);
          return null;
        });
      prefetchMapRef.current.set(key, p);
      return p;
    },
    [],
  );

  const playAiTurnAtIndex = useCallback(
    async (runId: number, turnIdx: number, engine: Exclude<AudioReaderEngine, 'classic-kjv'>) => {
      if (runId !== runIdRef.current) return;
      const script = scriptRef.current;
      if (!script || script.turns.length === 0) return;

      if (turnIdx >= script.turns.length) {
        handleChapterFinished(runId);
        return;
      }

      const [mixerMod, ttsMod] = await Promise.all([loadAudioMixerMod(), loadBibleAudioTtsMod()]);
      if (runId !== runIdRef.current) return;
      const { audioMixer, resolveEffectiveMusicMood } = mixerMod;
      const { synthesizeBibleAudioTurn, speakTurnWithBrowserFallback } = ttsMod;

      const safeIdx = Math.max(0, turnIdx);
      const turn = script.turns[safeIdx];
      const preset = prefsRef.current.narratorPreset;
      pausedTurnIdxRef.current = safeIdx;

      const effectiveMood = resolveEffectiveMusicMood(
        prefsRef.current.musicMood,
        script.bookSlug,
        script.chapter,
        script.recommendedMood,
      );

      const isSpokenPassage = sessionRef.current.sourceKind === 'spoken-passage';

      setSession((prev) => ({
        ...prev,
        activeVerse: turn.verseNum,
        activeSectionKey: turn.sectionKey ?? null,
        activeSpeaker: engine === 'ai-narrator' ? (isSpokenPassage ? 'Study Narrator' : 'Narrator') : turn.speaker,
        activeRole: engine === 'ai-narrator' ? 'narrator' : turn.role,
        activeMusicMood: effectiveMood,
        turnIndex: safeIdx,
        totalTurns: script.turns.length,
        errorMessage: null,
        errorSuggestsClassic: false,
      }));

      void audioMixer.startMusicBed(effectiveMood);

      const abort = new AbortController();
      turnAbortRef.current = abort;
      if (!prefetchAbortRef.current || prefetchAbortRef.current.signal.aborted) {
        prefetchAbortRef.current = new AbortController();
      }
      const prefetchSignal = prefetchAbortRef.current.signal;

      // Try cached/prefetched audio first, otherwise synthesize live via Gemini 3.8 Flash TTS
      const cacheKey = `${script.chapterId}:${preset}:${engine}:${turn.id}`;
      let audioBlob: Blob | null = null;
      let synthError: string | null = null;
      let synthRawError: unknown = null;

      try {
        // After 2 consecutive AI failures this chapter, skip straight to the browser voice so
        // listeners don't sit through repeated timeouts between verses.
        const skipAi =
          aiTurnFailuresRef.current >= 2 &&
          typeof window !== 'undefined' &&
          'speechSynthesis' in window;
        if (skipAi) {
          throw new Error('AI_VOICE_TEMPORARILY_SKIPPED');
        }
        const prefetched = prefetchMapRef.current.get(cacheKey);
        if (prefetched) {
          audioBlob = await ttsMod
            .withTtsTimeout(prefetched, ttsMod.TTS_REQUEST_TIMEOUT_MS + 4000, abort.signal)
            .catch(() => null);
          if (!audioBlob) prefetchMapRef.current.delete(cacheKey);
        }
        if (abort.signal.aborted || runId !== runIdRef.current) return;
        if (!audioBlob) {
          setSession((prev) =>
            prev.status === 'playing' ? prev : { ...prev, status: 'synthesizing' },
          );
          const synth = await synthesizeBibleAudioTurn(
            script.chapterId,
            turn,
            preset,
            engine,
            abort.signal,
          );
          audioBlob = synth.blob;
        }
      } catch (err) {
        if (abort.signal.aborted || runId !== runIdRef.current) return;
        synthRawError = err;
        synthError = err instanceof Error ? err.message : String(err);
      }

      if (runId !== runIdRef.current) return;

      // Kick off rolling lookahead prefetch for the next 2 turns so transitions are gapless
      if (audioBlob) {
        for (let look = 1; look <= 2; look += 1) {
          const upcoming = script.turns[safeIdx + look];
          if (upcoming) {
            void prefetchTurnBlob(script.chapterId, upcoming, preset, engine, prefetchSignal);
          }
        }
      }

      const advanceAfterPause = () => {
        if (runId !== runIdRef.current) return;
        const pauseMs = Math.max(120, Math.min(900, turn.pauseAfterMs ?? 280));
        turnPauseTimerRef.current = window.setTimeout(() => {
          turnPauseTimerRef.current = null;
          void playAiTurnAtIndex(runId, safeIdx + 1, engine);
        }, pauseMs / Math.max(0.75, prefsRef.current.playbackRate));
      };

      // Primary path: decode and play Gemini 3.8 Flash TTS studio audio through Web Audio mixer
      if (audioBlob) {
        let buffer = await audioMixer.decodeAudioBlob(audioBlob);
        if (runId !== runIdRef.current) return;

        if (!buffer) {
          // Corrupt / truncated cached clip: evict it and re-synthesize this turn once.
          const blobKey = ttsMod.buildAudioBlobCacheKey(script.chapterId, preset, engine, turn.id);
          prefetchMapRef.current.delete(cacheKey);
          try {
            const { deleteAudioBlob } = await import('./mediaStore');
            await deleteAudioBlob(blobKey);
            if (runId !== runIdRef.current) return;
            const fresh = await synthesizeBibleAudioTurn(
              script.chapterId,
              turn,
              preset,
              engine,
              abort.signal,
            );
            if (runId !== runIdRef.current) return;
            buffer = await audioMixer.decodeAudioBlob(fresh.blob);
            if (!buffer) await deleteAudioBlob(blobKey);
          } catch (err) {
            if (abort.signal.aborted || runId !== runIdRef.current) return;
            synthRawError = err;
            synthError = err instanceof Error ? err.message : String(err);
          }
          if (runId !== runIdRef.current) return;
        }

        if (buffer) {
          aiTurnFailuresRef.current = 0;
          setSession((prev) => ({
            ...prev,
            status: 'playing',
            usingBrowserFallback: false,
            errorMessage: null,
          }));
          activeVoiceHandleRef.current = audioMixer.playVoiceBuffer(
            buffer,
            prefsRef.current.playbackRate,
            advanceAfterPause,
            () => {
              if (runId !== runIdRef.current) return;
              pausePlayback();
              showToast('Audio was interrupted — tap play to resume.');
            },
          );
          return;
        }
      }

      if (!isSpokenPassage) {
        aiTurnFailuresRef.current += 1;
      }

      // Spoken passage fallback: on ANY TTS error (offline, quota, App Check 403/401, etc.),
      // seamlessly fall back to browser Web Speech over the adaptive music bed with a friendly toast.
      if (isSpokenPassage) {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          if (!browserFallbackToastedRef.current) {
            browserFallbackToastedRef.current = true;
            showToast('Using offline browser voice');
          }
          setSession((prev) => ({
            ...prev,
            status: 'playing',
            usingBrowserFallback: true,
            errorMessage: null,
            errorSuggestsClassic: false,
          }));
          audioMixer.setSpeechActive(true);
          activeVoiceHandleRef.current = speakTurnWithBrowserFallback(
            turn,
            prefsRef.current.playbackRate,
            prefsRef.current.voiceVolume,
            () => {
              audioMixer.setSpeechActive(false);
              advanceAfterPause();
            },
            () => {
              audioMixer.setSpeechActive(false);
              audioMixer.stopMusicBed(0.5);
              setSession((prev) => ({
                ...prev,
                status: 'paused',
                usingBrowserFallback: true,
                errorMessage: null,
                errorSuggestsClassic: false,
              }));
            },
          );
          return;
        }
        audioMixer.stopMusicBed(0.5);
        setSession((prev) => ({
          ...prev,
          status: 'paused',
          usingBrowserFallback: true,
          errorMessage: null,
          errorSuggestsClassic: false,
        }));
        return;
      }

      // Offline / Fallback path: if offline or local dev preview, gracefully use browser Web Speech + Music!
      const isOfflineOrUnconfigured =
        synthError === 'OFFLINE_TTS_UNAVAILABLE' ||
        synthError === 'FIREBASE_AI_UNAVAILABLE' ||
        (typeof navigator !== 'undefined' && navigator.onLine === false);

      if (isOfflineOrUnconfigured && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        setSession((prev) => ({
          ...prev,
          status: 'playing',
          usingBrowserFallback: true,
          errorMessage: null,
        }));
        audioMixer.setSpeechActive(true);
        activeVoiceHandleRef.current = speakTurnWithBrowserFallback(
          turn,
          prefsRef.current.playbackRate,
          prefsRef.current.voiceVolume,
          () => {
            audioMixer.setSpeechActive(false);
            advanceAfterPause();
          },
          () => {
            audioMixer.setSpeechActive(false);
            setSession((prev) => ({
              ...prev,
              status: 'error',
              errorMessage:
                'Browser voice synthesis could not play this verse. Try Classic Human KJV mode.',
              errorSuggestsClassic: true,
            }));
          },
        );
        return;
      }

      // App Check / Auth / Quota fail-fast: automatically switch cleanly to Classic Human KJV + adaptive music
      // for this chapter while keeping the user's preferred engine setting intact.
      const formattedErr = synthRawError
        ? (await loadFirebaseAiMod()).formatFirebaseAiError(synthRawError)
        : null;
      if (runId !== runIdRef.current) return;
      const isAuthOrQuotaFallback = Boolean(
        formattedErr &&
          (formattedErr.isAppCheck ||
            formattedErr.isBillingOrQuota ||
            formattedErr.isPermission ||
            formattedErr.status === 401 ||
            formattedErr.status === 403),
      );
      if (isAuthOrQuotaFallback) {
        showToast('Switched to Classic KJV audio');
        void playBibleChapterRef.current(script.bookSlug, script.chapter, turn.verseNum, 'classic-kjv');
        return;
      }

      // Other live TTS error (timeout, 5xx, empty audio, corrupt clip): keep the chapter moving by
      // reading THIS verse with the browser voice, then retry AI on the next turn.
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        if (!browserFallbackToastedRef.current) {
          browserFallbackToastedRef.current = true;
          showToast(
            synthError && /daily ai audio reader limit/i.test(synthError)
              ? 'Daily AI voice limit reached — continuing with the browser voice.'
              : 'AI voice hiccup — using browser voice so reading continues.',
          );
        }
        setSession((prev) => ({
          ...prev,
          status: 'playing',
          usingBrowserFallback: true,
          errorMessage: null,
          errorSuggestsClassic: false,
        }));
        audioMixer.setSpeechActive(true);
        activeVoiceHandleRef.current = speakTurnWithBrowserFallback(
          turn,
          prefsRef.current.playbackRate,
          prefsRef.current.voiceVolume,
          () => {
            audioMixer.setSpeechActive(false);
            advanceAfterPause();
          },
          () => {
            audioMixer.setSpeechActive(false);
            audioMixer.stopMusicBed(0.5);
            setSession((prev) => ({
              ...prev,
              status: 'error',
              usingBrowserFallback: false,
              errorMessage:
                synthError ||
                'AI voice narration is temporarily unavailable. Switch to Classic Human KJV audio for instant playback.',
              errorSuggestsClassic: true,
            }));
          },
        );
        return;
      }

      // No browser voice available: keep music gently faded down & surface 1-tap Classic KJV fallback
      audioMixer.stopMusicBed(0.5);
      setSession((prev) => ({
        ...prev,
        status: 'error',
        usingBrowserFallback: false,
        errorMessage:
          synthError ||
          'AI voice narration is temporarily unavailable. Switch to Classic Human KJV audio for instant playback.',
        errorSuggestsClassic: true,
      }));
    },
    [handleChapterFinished, pausePlayback, prefetchTurnBlob, showToast],
  );

  const startClassicKjvChapter = useCallback(
    async (
      runId: number,
      bookSlug: string,
      bookName: string,
      chapter: number,
      verses: BibleVerse[],
      startVerse?: number,
    ) => {
      if (runId !== runIdRef.current) return;

      const [mixerMod, classicMod] = await Promise.all([loadAudioMixerMod(), loadClassicKjvMod()]);
      if (runId !== runIdRef.current) return;
      const { audioMixer, resolveEffectiveMusicMood } = mixerMod;
      const {
        getLocalBibleBrainKey,
        resolveActiveVerseForTime,
        resolveClassicKjvAudioTrack,
        resolveSeekTimeForVerse,
      } = classicMod;

      // Eliminate cold-start Firebase stall: use local/cached Bible Brain key immediately and
      // warm Remote Config non-blockingly in the background for subsequent chapters.
      const localKey =
        prefsRef.current.bibleBrainApiKey?.trim() ||
        getLocalBibleBrainKey() ||
        remoteBibleBrainKeyRef.current ||
        '';
      if (!localKey && !remoteBibleBrainFetchStartedRef.current) {
        remoteBibleBrainFetchStartedRef.current = true;
        void loadFirebaseAiMod()
          .then((m) => m.getFirebaseAiRuntime())
          .then((rt) => {
            remoteBibleBrainKeyRef.current = rt?.bibleBrainApiKey?.trim() || '';
          })
          .catch(() => {
            remoteBibleBrainKeyRef.current = '';
          });
      }

      const track = await resolveClassicKjvAudioTrack(bookSlug, chapter, {
        dramatized: prefsRef.current.classicDramatized,
        bibleBrainApiKey: localKey,
      });

      if (runId !== runIdRef.current) return;
      if (!track) {
        setSession((prev) => ({
          ...prev,
          status: 'error',
          errorMessage: `Could not locate Classic KJV audio for ${bookName} ${chapter}.`,
        }));
        return;
      }

      classicTimestampsRef.current = track.timestamps;
      const classicMusicMood = resolveEffectiveMusicMood(
        prefsRef.current.musicMood,
        bookSlug,
        chapter,
        undefined,
        prefsRef.current.classicDramatized,
      );

      setSession((prev) => ({
        ...prev,
        activeMusicMood: classicMusicMood,
        classicProviderLabel: track.label,
        classicHasExactTimestamps: track.hasExactTimestamps,
        activeSpeaker: prefsRef.current.classicDramatized ? 'Classic Cast' : 'Classic Narrator',
        activeRole: 'narrator',
        usingBrowserFallback: false,
        errorMessage: null,
        errorSuggestsClassic: false,
      }));

      const urls = [track.primaryUrl, ...track.fallbackUrls];
      let urlIdx = 0;

      const tryLoadCurrentUrl = () => {
        if (runId !== runIdRef.current) return;
        const url = urls[urlIdx];
        if (!url) {
          audioMixer.stopMusicBed(0.5);
          setSession((prev) => ({
            ...prev,
            status: 'error',
            errorMessage:
              'Classic KJV audio stream could not be reached. Check your connection or switch to AI Dramatized mode.',
          }));
          return;
        }

        // Archive.org and Bible Brain support CORS; WordProject mirror does not send ACAO.
        // Use a dedicated unattached HTMLAudioElement for non-CORS URLs so Web Audio's
        // tainted MediaElementAudioSourceNode never zeroes output.
        const useCors = !url.includes('wordproaudio.net');
        let audioEl: HTMLAudioElement;
        if (useCors) {
          if (rawFallbackAudioRef.current) {
            detachClassicElementHandlers(rawFallbackAudioRef.current);
            try {
              rawFallbackAudioRef.current.pause();
            } catch {
              // ignore
            }
          }
          if (!classicAudioElRef.current) {
            const el = new Audio();
            el.preload = 'auto';
            classicAudioElRef.current = el;
          }
          audioEl = classicAudioElRef.current;
          audioEl.crossOrigin = 'anonymous';
          audioEl.src = url;
          audioEl.playbackRate = prefsRef.current.playbackRate;
          const routed = audioMixer.attachMediaElement(audioEl);
          classicRoutedViaWebAudioRef.current = routed;
          audioEl.volume = routed ? 1 : prefsRef.current.voiceVolume;
        } else {
          if (classicAudioElRef.current) {
            detachClassicElementHandlers(classicAudioElRef.current);
            try {
              classicAudioElRef.current.pause();
            } catch {
              // ignore
            }
          }
          if (!rawFallbackAudioRef.current) {
            const el = new Audio();
            el.preload = 'auto';
            rawFallbackAudioRef.current = el;
          }
          audioEl = rawFallbackAudioRef.current;
          audioEl.crossOrigin = null;
          audioEl.src = url;
          audioEl.playbackRate = prefsRef.current.playbackRate;
          classicRoutedViaWebAudioRef.current = false;
          audioEl.volume = prefsRef.current.voiceVolume;
        }

        activeClassicElRef.current = audioEl;

        let attemptFailed = false;
        const advanceFallback = () => {
          if (attemptFailed || runId !== runIdRef.current) return;
          attemptFailed = true;
          detachClassicElementHandlers(audioEl);
          urlIdx += 1;
          tryLoadCurrentUrl();
        };

        audioEl.onloadedmetadata = () => {
          if (runId !== runIdRef.current) return;
          const dur = Number.isFinite(audioEl.duration) ? audioEl.duration : 0;
          if (startVerse && startVerse > 1 && dur > 0) {
            const seekSec = resolveSeekTimeForVerse(startVerse, dur, verses, track.timestamps);
            try {
              audioEl.currentTime = seekSec;
            } catch {
              // ignore seek error before ready
            }
          }
          setClock((prev) => ({
            ...prev,
            durationSec: dur,
            currentTimeSec: audioEl.currentTime || 0,
          }));
        };

        audioEl.ontimeupdate = () => {
          if (runId !== runIdRef.current) return;
          const curTime = audioEl.currentTime || 0;
          const dur = Number.isFinite(audioEl.duration) ? audioEl.duration : 0;
          const activeV = resolveActiveVerseForTime(curTime, dur, verses, track.timestamps);
          setSession((prev) => (prev.activeVerse === activeV ? prev : { ...prev, activeVerse: activeV }));
          setClock((prev) => {
            if (Math.abs(prev.currentTimeSec - curTime) < 0.45 && prev.durationSec === dur) {
              return prev;
            }
            return { ...prev, currentTimeSec: curTime, durationSec: dur };
          });
        };

        audioEl.onended = () => {
          if (runId !== runIdRef.current) return;
          audioMixer.setSpeechActive(false);
          handleChapterFinished(runId);
        };

        audioEl.onerror = () => {
          advanceFallback();
        };

        void Promise.resolve(audioEl.play())
          .then(() => {
            if (runId !== runIdRef.current) return;
            audioMixer.setSpeechActive(true);
            void audioMixer.startMusicBed(classicMusicMood);
            setSession((prev) => ({
              ...prev,
              status: 'playing',
              errorMessage: null,
            }));
          })
          .catch((err) => {
            if (runId !== runIdRef.current) return;
            if ((err as { name?: string })?.name === 'NotAllowedError') {
              audioMixer.stopMusicBed(0.3);
              setSession((prev) => ({
                ...prev,
                status: 'paused',
                errorMessage: 'Tap Play to resume audio',
              }));
              return;
            }
            advanceFallback();
          });
      };

      tryLoadCurrentUrl();
    },
    [handleChapterFinished],
  );

  const playBibleChapter = useCallback(
    async (
      bookSlug: string,
      chapter: number,
      startVerse = 1,
      overrideEngine?: AudioReaderEngine,
    ) => {
      const bookMeta = BOOK_BY_SLUG.get(bookSlug.toLowerCase().trim());
      if (!bookMeta) return;
      const safeChapter = Math.max(1, Math.min(bookMeta.chapters, chapter));
      const engine = overrideEngine || prefsRef.current.engine;

      // Unlock Web Audio synchronously inside the user tap gesture when already warm
      audioMixerModCache?.audioMixer.ensureContext();

      runIdRef.current += 1;
      const myRun = runIdRef.current;
      clearTurnTimersAndVoice();
      prefetchMapRef.current.clear();
      spokenSourceRef.current = null;
      browserFallbackToastedRef.current = false;

      setClock((prev) => ({ ...prev, currentTimeSec: 0, durationSec: 0 }));
      setSession((prev) => ({
        ...prev,
        status: 'loading-script',
        sourceKind: 'bible-chapter',
        bookSlug: bookMeta.slug,
        bookName: bookMeta.name,
        chapter: safeChapter,
        activeVerse: Math.max(1, startVerse),
        passageId: null,
        passageTitle: '',
        passageSubtitle: '',
        activeSectionKey: null,
        returnRoute: null,
        activeEngine: engine,
        activeSpeaker: engine === 'classic-kjv' ? 'Classic KJV' : 'Narrator',
        activeRole: 'narrator',
        turnIndex: 0,
        totalTurns: 0,
        currentTimeSec: 0,
        durationSec: 0,
        errorMessage: null,
        errorSuggestsClassic: false,
      }));

      try {
        const [bookData, mixerMod] = await Promise.all([
          loadBibleBook(bookMeta.slug),
          loadAudioMixerMod(),
        ]);
        if (myRun !== runIdRef.current) return;
        syncMixerPreferences(mixerMod.audioMixer, prefsRef.current);
        mixerMod.audioMixer.ensureContext();

        const verses = bookData.chapters[String(safeChapter)] || [];
        if (verses.length === 0) {
          throw new Error(`No KJV verses loaded for ${bookMeta.name} ${safeChapter}.`);
        }
        versesRef.current = verses;

        setSession((prev) => ({
          ...prev,
          totalVerses: verses.length,
        }));

        if (engine === 'classic-kjv') {
          scriptRef.current = null;
          await startClassicKjvChapter(
            myRun,
            bookMeta.slug,
            bookMeta.name,
            safeChapter,
            verses,
            startVerse,
          );
          return;
        }

        // AI Dramatized or AI Single-Narrator path: fetch/build shared dramatic script
        const { getOrBuildBibleAudioScript } = await loadBibleAudioDirectorMod();
        if (myRun !== runIdRef.current) return;
        const scriptAbort = new AbortController();
        scriptAbortRef.current = scriptAbort;
        const { script } = await getOrBuildBibleAudioScript(
          bookMeta.slug,
          bookMeta.name,
          safeChapter,
          verses,
          {
            allowAiDirector: engine === 'ai-dramatized' && state.liveAiEnabled,
            signal: scriptAbort.signal,
          },
        );
        if (myRun !== runIdRef.current) return;

        scriptRef.current = script;
        aiTurnFailuresRef.current = 0;
        const targetIdx = Math.max(
          0,
          script.turns.findIndex((t) => t.verseNum >= startVerse),
        );

        setSession((prev) => ({
          ...prev,
          script,
          totalTurns: script.turns.length,
          turnIndex: targetIdx,
        }));

        await playAiTurnAtIndex(myRun, targetIdx, engine);
      } catch (err) {
        if (myRun !== runIdRef.current) return;
        audioMixerModCache?.audioMixer.stopMusicBed(0.5);
        setSession((prev) => ({
          ...prev,
          status: 'error',
          errorMessage: err instanceof Error ? err.message : 'Unable to start audio reader.',
          errorSuggestsClassic: engine !== 'classic-kjv',
        }));
      }
    },
    [clearTurnTimersAndVoice, playAiTurnAtIndex, startClassicKjvChapter, state.liveAiEnabled],
  );

  playBibleChapterRef.current = playBibleChapter;

  const playChapterQueue = useCallback(
    async (chapters: ReadingPlanChapterRef[], onQueueComplete?: () => void) => {
      if (!chapters || chapters.length === 0) return;
      const [first, ...rest] = chapters;
      chapterQueueRef.current = [...rest];
      hasActiveQueueRef.current = true;
      onQueueCompleteRef.current = onQueueComplete ?? null;
      await playBibleChapter(first.bookSlug, first.chapter, 1);
    },
    [playBibleChapter],
  );

  const playSpokenPassage = useCallback(
    async (source: SpokenPassageAudioSource, startSectionKey?: string) => {
      if (!source.turns || source.turns.length === 0) return;

      const effectiveEngine: Exclude<AudioReaderEngine, 'classic-kjv'> =
        prefsRef.current.engine === 'ai-narrator' ? 'ai-narrator' : 'ai-dramatized';

      // Unlock Web Audio synchronously inside user gesture when already warm
      audioMixerModCache?.audioMixer.ensureContext();

      runIdRef.current += 1;
      const myRun = runIdRef.current;
      clearTurnTimersAndVoice();
      prefetchMapRef.current.clear();
      chapterQueueRef.current = [];
      hasActiveQueueRef.current = false;
      onQueueCompleteRef.current = null;
      spokenSourceRef.current = source;
      browserFallbackToastedRef.current = false;

      const nowIso = new Date().toISOString();
      const castMap = new Map<string, { speaker: string; role: AudioSpeakerRole; voice: string }>();
      for (const t of source.turns) {
        const key = `${t.speaker}:${t.role}`;
        if (!castMap.has(key)) {
          castMap.set(key, { speaker: t.speaker, role: t.role, voice: '' });
        }
      }

      const script: BibleAudioScript = {
        id: `passage-${source.id}`,
        chapterId: `passage:${source.id}`,
        bookSlug: '',
        chapter: 1,
        recommendedMood: source.recommendedMood,
        cast: Array.from(castMap.values()),
        turns: source.turns.map((t, idx) => ({
          id: t.id,
          verseNum: idx + 1,
          speaker: t.speaker,
          role: t.role,
          style: 'reverent',
          text: t.text,
          pauseAfterMs: t.pauseAfterMs,
          sectionKey: t.sectionKey,
        })),
        generatedModel: 'spoken-passage',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      scriptRef.current = script;
      aiTurnFailuresRef.current = 0;
      const startIdx = startSectionKey
        ? Math.max(
            0,
            source.turns.findIndex((t) => t.sectionKey === startSectionKey),
          )
        : 0;
      pausedTurnIdxRef.current = startIdx;
      const firstTurn = script.turns[startIdx] || script.turns[0];

      setClock((prev) => ({ ...prev, currentTimeSec: 0, durationSec: 0 }));
      setSession((prev) => ({
        ...prev,
        status: 'synthesizing',
        sourceKind: 'spoken-passage',
        bookSlug: null,
        bookName: '',
        chapter: 1,
        activeVerse: startIdx + 1,
        totalVerses: script.turns.length,
        passageId: source.id,
        passageTitle: source.title,
        passageSubtitle: source.subtitle || '',
        activeSectionKey: firstTurn?.sectionKey ?? null,
        returnRoute: source.returnRoute,
        activeEngine: effectiveEngine,
        activeSpeaker:
          effectiveEngine === 'ai-narrator' ? 'Study Narrator' : firstTurn?.speaker || 'Study Narrator',
        activeRole: effectiveEngine === 'ai-narrator' ? 'narrator' : firstTurn?.role || 'narrator',
        usingBrowserFallback: false,
        turnIndex: startIdx,
        totalTurns: script.turns.length,
        currentTimeSec: 0,
        durationSec: 0,
        script,
        errorMessage: null,
        errorSuggestsClassic: false,
      }));

      try {
        const mixerMod = await loadAudioMixerMod();
        if (myRun !== runIdRef.current) return;
        syncMixerPreferences(mixerMod.audioMixer, prefsRef.current);
        mixerMod.audioMixer.ensureContext();
        const effectiveMood = mixerMod.resolveEffectiveMusicMood(
          prefsRef.current.musicMood,
          '',
          1,
          source.recommendedMood,
        );
        setSession((prev) => ({ ...prev, activeMusicMood: effectiveMood }));
        void mixerMod.audioMixer.startMusicBed(effectiveMood);

        await playAiTurnAtIndex(myRun, startIdx, effectiveEngine);
      } catch {
        if (myRun !== runIdRef.current) return;
        audioMixerModCache?.audioMixer.stopMusicBed(0.5);
        setSession((prev) => ({
          ...prev,
          status: 'paused',
          errorMessage: null,
          errorSuggestsClassic: false,
        }));
      }
    },
    [clearTurnTimersAndVoice, playAiTurnAtIndex],
  );

  const jumpToSpokenSection = useCallback(
    (sectionKey: string) => {
      const cur = sessionRef.current;
      const script = scriptRef.current;
      if (cur.sourceKind !== 'spoken-passage' || !script) return;
      const idx = script.turns.findIndex((t) => t.sectionKey === sectionKey);
      if (idx < 0) return;

      audioMixerModCache?.audioMixer.ensureContext();
      pausedTurnIdxRef.current = idx;
      runIdRef.current += 1;
      const myRun = runIdRef.current;
      clearTurnTimersAndVoice();
      const effectiveEngine: Exclude<AudioReaderEngine, 'classic-kjv'> =
        cur.activeEngine === 'ai-narrator' ? 'ai-narrator' : 'ai-dramatized';
      void playAiTurnAtIndex(myRun, idx, effectiveEngine);
    },
    [clearTurnTimersAndVoice, playAiTurnAtIndex],
  );

  const togglePlayPause = useCallback(() => {
    const cur = sessionRef.current;
    if (cur.status === 'playing' || cur.status === 'synthesizing' || cur.status === 'loading-script') {
      pausePlayback();
      return;
    }

    if (cur.sourceKind === 'spoken-passage' && cur.passageId) {
      audioMixerModCache?.audioMixer.ensureContext();
      if (scriptRef.current && scriptRef.current.turns.length > 0) {
        const resumeIdx =
          pausedTurnIdxRef.current >= 0 && pausedTurnIdxRef.current < scriptRef.current.turns.length
            ? pausedTurnIdxRef.current
            : 0;
        const effectiveEngine: Exclude<AudioReaderEngine, 'classic-kjv'> =
          cur.activeEngine === 'ai-narrator' ? 'ai-narrator' : 'ai-dramatized';
        runIdRef.current += 1;
        const myRun = runIdRef.current;
        void playAiTurnAtIndex(myRun, resumeIdx, effectiveEngine);
        return;
      }
      if (spokenSourceRef.current) {
        void playSpokenPassage(spokenSourceRef.current);
      }
      return;
    }

    if (cur.status === 'paused' && cur.bookSlug) {
      audioMixerModCache?.audioMixer.ensureContext();
      const activeClassicEl = activeClassicElRef.current || classicAudioElRef.current;
      if (cur.activeEngine === 'classic-kjv' && activeClassicEl?.src) {
        runIdRef.current += 1;
        const myRun = runIdRef.current;
        void Promise.resolve(activeClassicEl.play())
          .then(() => {
            if (myRun !== runIdRef.current) return;
            audioMixerModCache?.audioMixer.setSpeechActive(true);
            void audioMixerModCache?.audioMixer.startMusicBed(cur.activeMusicMood);
            setSession((prev) => ({ ...prev, status: 'playing', errorMessage: null }));
          })
          .catch(() => {
            void playBibleChapter(cur.bookSlug!, cur.chapter, cur.activeVerse, cur.activeEngine);
          });
        return;
      }

      if (scriptRef.current && cur.activeEngine !== 'classic-kjv') {
        runIdRef.current += 1;
        const myRun = runIdRef.current;
        void playAiTurnAtIndex(myRun, pausedTurnIdxRef.current, cur.activeEngine);
        return;
      }

      void playBibleChapter(cur.bookSlug, cur.chapter, cur.activeVerse, cur.activeEngine);
      return;
    }

    if (cur.status === 'error' && cur.bookSlug) {
      void playBibleChapter(cur.bookSlug, cur.chapter, cur.activeVerse, cur.activeEngine);
    }
  }, [pausePlayback, playAiTurnAtIndex, playBibleChapter, playSpokenPassage]);

  const jumpToVerse = useCallback(
    (verseNum: number, options?: { autoplay?: boolean }) => {
      const cur = sessionRef.current;
      if (!cur.bookSlug) return;
      const safeVerse = Math.max(1, verseNum);

      const activeClassicEl = activeClassicElRef.current || classicAudioElRef.current;
      if (cur.activeEngine === 'classic-kjv' && activeClassicEl && classicKjvModCache) {
        const el = activeClassicEl;
        const dur = Number.isFinite(el.duration) ? el.duration : cur.durationSec;
        if (dur > 0) {
          const seekSec = classicKjvModCache.resolveSeekTimeForVerse(
            safeVerse,
            dur,
            versesRef.current,
            classicTimestampsRef.current,
          );
          try {
            el.currentTime = seekSec;
            setClock((prev) => ({ ...prev, currentTimeSec: seekSec }));
            setSession((prev) => ({
              ...prev,
              activeVerse: safeVerse,
            }));
          } catch {
            // ignore
          }
          if (options?.autoplay && cur.status !== 'playing' && el.src) {
            audioMixerModCache?.audioMixer.ensureContext();
            runIdRef.current += 1;
            const myRun = runIdRef.current;
            void Promise.resolve(el.play())
              .then(() => {
                if (myRun !== runIdRef.current) return;
                audioMixerModCache?.audioMixer.setSpeechActive(true);
                void audioMixerModCache?.audioMixer.startMusicBed(cur.activeMusicMood);
                setSession((prev) => ({ ...prev, status: 'playing', errorMessage: null }));
              })
              .catch(() => {
                void playBibleChapter(cur.bookSlug!, cur.chapter, safeVerse, cur.activeEngine);
              });
          }
          return;
        }
      }

      if (scriptRef.current && cur.activeEngine !== 'classic-kjv') {
        const idx = scriptRef.current.turns.findIndex((t) => t.verseNum >= safeVerse);
        if (idx >= 0) {
          pausedTurnIdxRef.current = idx;
          if (options?.autoplay === false && cur.status === 'paused') {
            setSession((prev) => ({
              ...prev,
              activeVerse: safeVerse,
              turnIndex: idx,
            }));
            return;
          }
          runIdRef.current += 1;
          const myRun = runIdRef.current;
          clearTurnTimersAndVoice();
          void playAiTurnAtIndex(myRun, idx, cur.activeEngine);
          return;
        }
      }

      void playBibleChapter(cur.bookSlug, cur.chapter, safeVerse, cur.activeEngine);
    },
    [clearTurnTimersAndVoice, playAiTurnAtIndex, playBibleChapter],
  );

  const skipTurn = useCallback(
    (delta: -1 | 1) => {
      const cur = sessionRef.current;
      if (!cur.bookSlug && !cur.passageId) return;
      const activeClassicEl = activeClassicElRef.current || classicAudioElRef.current;
      if (cur.sourceKind === 'bible-chapter' && cur.activeEngine === 'classic-kjv' && activeClassicEl) {
        const el = activeClassicEl;
        const nextT = Math.max(0, Math.min(el.duration || 0, (el.currentTime || 0) + delta * 15));
        try {
          el.currentTime = nextT;
          setClock((prev) => ({ ...prev, currentTimeSec: nextT }));
        } catch {
          // ignore
        }
        return;
      }

      if (scriptRef.current && scriptRef.current.turns.length > 0) {
        const nextIdx = Math.max(
          0,
          Math.min(scriptRef.current.turns.length - 1, cur.turnIndex + delta),
        );
        const effectiveEngine: Exclude<AudioReaderEngine, 'classic-kjv'> =
          cur.activeEngine === 'ai-narrator' ? 'ai-narrator' : 'ai-dramatized';
        runIdRef.current += 1;
        const myRun = runIdRef.current;
        clearTurnTimersAndVoice();
        void playAiTurnAtIndex(myRun, nextIdx, effectiveEngine);
      }
    },
    [clearTurnTimersAndVoice, playAiTurnAtIndex],
  );

  const seekClassicSeconds = useCallback((seconds: number) => {
    const el = activeClassicElRef.current || classicAudioElRef.current;
    if (!el || !Number.isFinite(seconds)) return;
    const clamped = Math.max(0, Math.min(el.duration || seconds, seconds));
    try {
      el.currentTime = clamped;
      setClock((prev) => ({ ...prev, currentTimeSec: clamped }));
    } catch {
      // ignore
    }
  }, []);

  const nextChapter = useCallback(() => {
    const cur = sessionRef.current;
    if (!cur.bookSlug) return;
    const adj = getAdjacentChapter(cur.bookSlug, cur.chapter, 1);
    if (!adj) return;
    onNavigateBible(adj.bookSlug, adj.chapter, 1);
    void playBibleChapter(adj.bookSlug, adj.chapter, 1, cur.activeEngine);
  }, [onNavigateBible, playBibleChapter]);

  const prevChapter = useCallback(() => {
    const cur = sessionRef.current;
    if (!cur.bookSlug) return;
    const adj = getAdjacentChapter(cur.bookSlug, cur.chapter, -1);
    if (!adj) return;
    onNavigateBible(adj.bookSlug, adj.chapter, 1);
    void playBibleChapter(adj.bookSlug, adj.chapter, 1, cur.activeEngine);
  }, [onNavigateBible, playBibleChapter]);

  const setSleepTimer = useCallback(
    (preset: AudioSleepTimerPreset) => {
      clearSleepTimerInterval();
      if (preset === 'off') {
        setClock((prev) => ({ ...prev, sleepRemainingSec: null }));
        setSession((prev) => ({ ...prev, sleepTimerPreset: 'off', sleepRemainingSec: null }));
        return;
      }
      if (preset === 'chapter') {
        sleepStopAtEndOfChapterRef.current = true;
        setClock((prev) => ({ ...prev, sleepRemainingSec: null }));
        setSession((prev) => ({ ...prev, sleepTimerPreset: 'chapter', sleepRemainingSec: null }));
        const unitLabel =
          sessionRef.current.sourceKind === 'spoken-passage' ? 'passage' : 'chapter';
        showToast(`Audio will fade out gently at the end of this ${unitLabel}.`);
        return;
      }
      const mins = preset === '10m' ? 10 : preset === '20m' ? 20 : 30;
      const endAt = Date.now() + mins * 60 * 1000;
      setClock((prev) => ({ ...prev, sleepRemainingSec: mins * 60 }));
      setSession((prev) => ({
        ...prev,
        sleepTimerPreset: preset,
      }));
      sleepIntervalRef.current = window.setInterval(() => {
        const rem = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
        if (rem <= 0) {
          clearSleepTimerInterval();
          const fadeRunId = runIdRef.current;
          const finishFade = () => {
            if (fadeRunId !== runIdRef.current) return;
            pausePlayback();
            setClock((prev) => ({ ...prev, sleepRemainingSec: null }));
            setSession((prev) => ({
              ...prev,
              sleepTimerPreset: 'off',
              sleepRemainingSec: null,
            }));
          };
          if (audioMixerModCache) {
            audioMixerModCache.audioMixer.fadeOutAll(4, finishFade);
          } else {
            finishFade();
          }
          showToast('Sleep timer complete — playback faded out.');
          return;
        }
        setClock((prev) => (prev.sleepRemainingSec === rem ? prev : { ...prev, sleepRemainingSec: rem }));
      }, 1000);
    },
    [clearSleepTimerInterval, pausePlayback, showToast],
  );

  const updatePreferences = useCallback(
    (patch: Partial<AudioReaderPreferences>) => {
      const prev = prefsRef.current;
      setAudioPreferences(patch);
      const cur = sessionRef.current;
      if (
        cur.sourceKind === 'spoken-passage' &&
        cur.passageId &&
        scriptRef.current &&
        (cur.status === 'playing' || cur.status === 'synthesizing' || cur.status === 'error')
      ) {
        const engineChanged =
          patch.engine && patch.engine !== 'classic-kjv' && patch.engine !== cur.activeEngine;
        const presetChanged = patch.narratorPreset && patch.narratorPreset !== prev.narratorPreset;
        if (engineChanged || presetChanged) {
          prefsRef.current = { ...prev, ...patch };
          const nextEngine: Exclude<AudioReaderEngine, 'classic-kjv'> =
            patch.engine === 'ai-narrator' || patch.engine === 'ai-dramatized'
              ? patch.engine
              : cur.activeEngine === 'ai-narrator'
                ? 'ai-narrator'
                : 'ai-dramatized';
          runIdRef.current += 1;
          const myRun = runIdRef.current;
          clearTurnTimersAndVoice();
          prefetchMapRef.current.clear();
          setSession((s) => ({ ...s, activeEngine: nextEngine }));
          void playAiTurnAtIndex(myRun, cur.turnIndex, nextEngine);
        }
        return;
      }

      if (
        cur.bookSlug &&
        (cur.status === 'playing' || cur.status === 'synthesizing' || cur.status === 'error')
      ) {
        const engineChanged = patch.engine && patch.engine !== prev.engine;
        const presetChanged =
          patch.narratorPreset && patch.narratorPreset !== prev.narratorPreset && cur.activeEngine !== 'classic-kjv';
        const classicVariantChanged =
          typeof patch.classicDramatized === 'boolean' &&
          patch.classicDramatized !== prev.classicDramatized &&
          cur.activeEngine === 'classic-kjv';

        if (engineChanged || presetChanged || classicVariantChanged) {
          const nextEngine = patch.engine || cur.activeEngine;
          prefsRef.current = { ...prev, ...patch };
          void playBibleChapter(cur.bookSlug, cur.chapter, cur.activeVerse, nextEngine);
        }
      }
    },
    [clearTurnTimersAndVoice, playAiTurnAtIndex, playBibleChapter, setAudioPreferences],
  );

  const toggleQuickMusicMute = useCallback(() => {
    const curVol = prefsRef.current.musicVolume;
    if (curVol > 0.01 && prefsRef.current.musicMood !== 'silence') {
      lastUnmutedMusicVolRef.current = curVol;
      setAudioPreferences({ musicVolume: 0 });
    } else {
      const restore = lastUnmutedMusicVolRef.current > 0.05 ? lastUnmutedMusicVolRef.current : 0.32;
      setAudioPreferences({
        musicVolume: restore,
        ...(prefsRef.current.musicMood === 'silence' ? { musicMood: 'auto' as AudioMusicMood } : {}),
      });
    }
  }, [setAudioPreferences]);

  const switchToClassicAndPlay = useCallback(() => {
    const cur = sessionRef.current;
    setAudioPreferences({ engine: 'classic-kjv' });
    prefsRef.current = { ...prefsRef.current, engine: 'classic-kjv' };
    if (cur.bookSlug) {
      void playBibleChapter(cur.bookSlug, cur.chapter, cur.activeVerse, 'classic-kjv');
    }
  }, [playBibleChapter, setAudioPreferences]);

  const openActivePassageInBible = useCallback(() => {
    const cur = sessionRef.current;
    if (cur.sourceKind === 'spoken-passage' && cur.returnRoute && onNavigatePath) {
      onNavigatePath(cur.returnRoute);
      return;
    }
    if (cur.bookSlug) {
      onNavigateBible(cur.bookSlug, cur.chapter, cur.activeVerse);
    }
  }, [onNavigateBible, onNavigatePath]);

  const setDrawerOpen = useCallback((open: boolean) => {
    if (open) {
      void loadAudioMixerMod();
    }
    setSession((prev) => ({ ...prev, drawerOpen: open }));
  }, []);

  // Register Media Session API metadata & hardware controls (mobile lock-screen / Bluetooth)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (session.status === 'idle' || (!session.bookSlug && !session.passageId)) return;

    try {
      const scoreLabel =
        session.activeMusicMood === 'silence'
          ? 'Spoken Only'
          : (audioMixerModCache?.getScoreBedMeta(session.activeMusicMood).shortLabel ??
              session.activeMusicMood);

      if (typeof MediaMetadata !== 'undefined') {
        if (session.sourceKind === 'spoken-passage') {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: session.passageTitle || 'RCN Academy Audio Studio',
            artist: session.activeSpeaker,
            album: session.passageSubtitle
              ? `${session.passageSubtitle} (${scoreLabel})`
              : `RCN Academy Audio Studio (${scoreLabel})`,
            artwork: [
              { src: '/icons.svg', sizes: '512x512', type: 'image/svg+xml' },
            ],
          });
        } else {
          const modeLabel =
            session.activeEngine === 'ai-dramatized'
              ? 'AI Dramatized KJV'
              : session.activeEngine === 'ai-narrator'
                ? 'AI Narrator KJV'
                : 'Classic Human KJV';
          navigator.mediaSession.metadata = new MediaMetadata({
            title: `${session.bookName} ${session.chapter}:${session.activeVerse}`,
            artist: `${session.activeSpeaker} · ${modeLabel}`,
            album: `RCN Academy Audio Bible (${scoreLabel})`,
            artwork: [
              { src: '/icons.svg', sizes: '512x512', type: 'image/svg+xml' },
            ],
          });
        }
      }
      navigator.mediaSession.playbackState =
        session.status === 'playing' ? 'playing' : 'paused';

      navigator.mediaSession.setActionHandler('play', () => togglePlayPause());
      navigator.mediaSession.setActionHandler('pause', () => pausePlayback());
      navigator.mediaSession.setActionHandler('previoustrack', () => skipTurn(-1));
      navigator.mediaSession.setActionHandler('nexttrack', () => skipTurn(1));
      navigator.mediaSession.setActionHandler('stop', () => stopPlayback());
    } catch {
      // Some browsers restrict partial mediaSession handlers
    }
  }, [
    session.status,
    session.sourceKind,
    session.bookSlug,
    session.bookName,
    session.chapter,
    session.activeVerse,
    session.passageId,
    session.passageTitle,
    session.passageSubtitle,
    session.activeSpeaker,
    session.activeEngine,
    session.activeMusicMood,
    togglePlayPause,
    pausePlayback,
    skipTurn,
    stopPlayback,
  ]);

  // Clean up timers & audio on unmount
  useEffect(() => {
    return () => {
      runIdRef.current += 1;
      clearTurnTimersAndVoice();
      clearSleepTimerInterval();
      audioMixerModCache?.audioMixer.stopMusicBed(0.1);
    };
  }, [clearTurnTimersAndVoice, clearSleepTimerInterval]);

  const value = useMemo<AudioReaderContextValue>(
    () => ({
      session: combinedSession,
      preferences,
      playBibleChapter,
      playChapterQueue,
      playSpokenPassage,
      jumpToSpokenSection,
      togglePlayPause,
      stopPlayback,
      pauseForExternalMedia,
      jumpToVerse,
      skipTurn,
      seekClassicSeconds,
      nextChapter,
      prevChapter,
      setSleepTimer,
      setDrawerOpen,
      updatePreferences,
      toggleQuickMusicMute,
      switchToClassicAndPlay,
      openActivePassageInBible,
    }),
    [
      combinedSession,
      preferences,
      playBibleChapter,
      playChapterQueue,
      playSpokenPassage,
      jumpToSpokenSection,
      togglePlayPause,
      stopPlayback,
      pauseForExternalMedia,
      jumpToVerse,
      skipTurn,
      seekClassicSeconds,
      nextChapter,
      prevChapter,
      setSleepTimer,
      setDrawerOpen,
      updatePreferences,
      toggleQuickMusicMute,
      switchToClassicAndPlay,
      openActivePassageInBible,
    ],
  );

  return (
    <AudioClockContext.Provider value={clock}>
      <AudioReaderContext.Provider value={value}>{children}</AudioReaderContext.Provider>
    </AudioClockContext.Provider>
  );
};

export function useAudioClock(): AudioClockState {
  return useContext(AudioClockContext);
}

export function useAudioReader(): AudioReaderContextValue {
  const ctx = useContext(AudioReaderContext);
  if (!ctx) throw new Error('useAudioReader must be used inside <AudioReaderProvider>');
  return ctx;
}

export function useOptionalAudioReader(): AudioReaderContextValue | null {
  return useContext(AudioReaderContext);
}
