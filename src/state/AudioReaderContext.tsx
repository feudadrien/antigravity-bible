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
} from '../data/types';
import {
  audioMixer,
  getScoreBedMeta,
  resolveEffectiveMusicMood,
} from '../services/audioMixer';
import { getOrBuildBibleAudioScript } from '../services/bibleAudioDirectorAi';
import {
  speakTurnWithBrowserFallback,
  synthesizeBibleAudioTurn,
} from '../services/bibleAudioTts';
import {
  type ClassicVerseTimestamp,
  resolveActiveVerseForTime,
  resolveClassicKjvAudioTrack,
  resolveSeekTimeForVerse,
} from '../services/classicKjvAudio';
import { getFirebaseAiRuntime } from '../services/firebaseAi';
import { useStore } from './store';

export type AudioPlaybackStatus =
  | 'idle'
  | 'loading-script'
  | 'synthesizing'
  | 'playing'
  | 'paused'
  | 'error';

export interface AudioSessionState {
  status: AudioPlaybackStatus;
  bookSlug: string | null;
  bookName: string;
  chapter: number;
  activeVerse: number;
  totalVerses: number;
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
  bookSlug: null,
  bookName: '',
  chapter: 1,
  activeVerse: 1,
  totalVerses: 0,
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
  togglePlayPause: () => void;
  stopPlayback: () => void;
  pauseForExternalMedia: () => void;
  jumpToVerse: (verseNum: number) => void;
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
  children: React.ReactNode;
}> = ({ onNavigateBible, children }) => {
  const { state, setAudioPreferences, setAudioPlaybackBookmark, showToast } = useStore();
  const preferences = state.audioPreferences;

  const [session, setSession] = useState<AudioSessionState>(() => ({
    ...INITIAL_SESSION,
    activeEngine: preferences.engine,
  }));

  // Mutable refs to keep async playback loops race-free across rapid user taps
  const runIdRef = useRef(0);
  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const versesRef = useRef<BibleVerse[]>([]);
  const scriptRef = useRef<BibleAudioScript | null>(null);
  const classicTimestampsRef = useRef<ClassicVerseTimestamp[]>([]);
  const classicAudioElRef = useRef<HTMLAudioElement | null>(null);
  const classicRoutedViaWebAudioRef = useRef(false);
  const activeVoiceHandleRef = useRef<{ stop: () => void; setRate?: (r: number) => void } | null>(
    null,
  );
  const turnAbortRef = useRef<AbortController | null>(null);
  const turnPauseTimerRef = useRef<number | null>(null);
  const prefetchMapRef = useRef<Map<string, Promise<Blob | null>>>(new Map());
  const pausedTurnIdxRef = useRef<number>(0);
  const lastUnmutedMusicVolRef = useRef<number>(preferences.musicVolume > 0 ? preferences.musicVolume : 0.32);
  const sleepIntervalRef = useRef<number | null>(null);
  const sleepStopAtEndOfChapterRef = useRef(false);

  // Keep Web Audio mixer synced with persisted audio preferences
  useEffect(() => {
    audioMixer.setVoiceVolume(preferences.voiceVolume);
    audioMixer.setMusicVolume(preferences.musicVolume);
    audioMixer.setAutoDuck(preferences.autoDuckMusic);
    if (preferences.musicVolume > 0.01) {
      lastUnmutedMusicVolRef.current = preferences.musicVolume;
    }
    if (classicAudioElRef.current) {
      classicAudioElRef.current.playbackRate = preferences.playbackRate;
      if (!classicRoutedViaWebAudioRef.current) {
        classicAudioElRef.current.volume = preferences.voiceVolume;
      }
    }
    activeVoiceHandleRef.current?.setRate?.(preferences.playbackRate);
  }, [
    preferences.voiceVolume,
    preferences.musicVolume,
    preferences.autoDuckMusic,
    preferences.playbackRate,
  ]);

  // Dynamically crossfade music mood if user switches mood while playing
  useEffect(() => {
    const s = sessionRef.current;
    if (s.status !== 'playing' && s.status !== 'synthesizing') return;
    if (!s.bookSlug) return;
    const nextMood = resolveEffectiveMusicMood(
      preferences.musicMood,
      s.bookSlug,
      s.chapter,
      scriptRef.current?.recommendedMood,
    );
    setSession((prev) =>
      prev.activeMusicMood === nextMood ? prev : { ...prev, activeMusicMood: nextMood },
    );
    void audioMixer.startMusicBed(nextMood);
  }, [preferences.musicMood, preferences.musicVolume]);

  const clearTurnTimersAndVoice = useCallback(() => {
    if (turnPauseTimerRef.current != null) {
      window.clearTimeout(turnPauseTimerRef.current);
      turnPauseTimerRef.current = null;
    }
    turnAbortRef.current?.abort();
    turnAbortRef.current = null;
    activeVoiceHandleRef.current?.stop();
    activeVoiceHandleRef.current = null;
    audioMixer.stopActiveVoiceBuffer();
    if (classicAudioElRef.current) {
      try {
        classicAudioElRef.current.pause();
      } catch {
        // ignore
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
    audioMixer.stopMusicBed(0.5);
    prefetchMapRef.current.clear();
    setSession((prev) => ({
      ...INITIAL_SESSION,
      activeEngine: prefsRef.current.engine,
      drawerOpen: false,
      bookSlug: prev.status === 'idle' ? null : null,
    }));
  }, [clearTurnTimersAndVoice, clearSleepTimerInterval]);

  const pausePlayback = useCallback(() => {
    const cur = sessionRef.current;
    if (cur.status !== 'playing' && cur.status !== 'synthesizing' && cur.status !== 'loading-script') {
      return;
    }
    runIdRef.current += 1;
    pausedTurnIdxRef.current = cur.turnIndex;
    clearTurnTimersAndVoice();
    audioMixer.stopMusicBed(0.45);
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

      if (sleepStopAtEndOfChapterRef.current) {
        sleepStopAtEndOfChapterRef.current = false;
        audioMixer.fadeOutAll(3.5, () => {
          setSession((prev) => ({
            ...prev,
            status: 'paused',
            sleepTimerPreset: 'off',
            sleepRemainingSec: null,
          }));
        });
        showToast('Sleep timer paused at end of chapter.');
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

      audioMixer.stopMusicBed(1.0);
      setSession((prev) => ({ ...prev, status: 'paused' }));
    },
    [onNavigateBible, showToast],
  );

  // Rolling prefetch of upcoming AI TTS turns
  const prefetchTurnBlob = useCallback(
    (
      chapterId: string,
      turn: BibleAudioTurn,
      preset: AudioNarratorPreset,
      engine: Exclude<AudioReaderEngine, 'classic-kjv'>,
    ): Promise<Blob | null> => {
      const key = `${chapterId}:${preset}:${engine}:${turn.id}`;
      const existing = prefetchMapRef.current.get(key);
      if (existing) return existing;

      const p = synthesizeBibleAudioTurn(chapterId, turn, preset, engine)
        .then((res) => res.blob)
        .catch(() => null);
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

      setSession((prev) => ({
        ...prev,
        activeVerse: turn.verseNum,
        activeSpeaker: engine === 'ai-narrator' ? 'Narrator' : turn.speaker,
        activeRole: engine === 'ai-narrator' ? 'narrator' : turn.role,
        activeMusicMood: effectiveMood,
        turnIndex: safeIdx,
        totalTurns: script.turns.length,
        errorMessage: null,
        errorSuggestsClassic: false,
      }));

      setAudioPlaybackBookmark({
        bookSlug: script.bookSlug,
        chapter: script.chapter,
        verse: turn.verseNum,
        updatedAt: new Date().toISOString(),
      });

      void audioMixer.startMusicBed(effectiveMood);

      const abort = new AbortController();
      turnAbortRef.current = abort;

      // Try cached/prefetched audio first, otherwise synthesize live via Gemini 3.8 Flash TTS
      const cacheKey = `${script.chapterId}:${preset}:${engine}:${turn.id}`;
      let audioBlob: Blob | null = null;
      let synthError: string | null = null;

      try {
        const prefetched = prefetchMapRef.current.get(cacheKey);
        if (prefetched) {
          audioBlob = await prefetched;
        }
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
        synthError = err instanceof Error ? err.message : String(err);
      }

      if (runId !== runIdRef.current) return;

      // Kick off rolling lookahead prefetch for the next 2 turns so transitions are gapless
      if (audioBlob) {
        for (let look = 1; look <= 2; look += 1) {
          const upcoming = script.turns[safeIdx + look];
          if (upcoming) {
            void prefetchTurnBlob(script.chapterId, upcoming, preset, engine);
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
        const buffer = await audioMixer.decodeAudioBlob(audioBlob);
        if (runId !== runIdRef.current) return;

        if (buffer) {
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
          );
          return;
        }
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

      // Live quota/billing/App Check error: keep music gently faded down & surface 1-tap Classic KJV fallback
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
    [handleChapterFinished, prefetchTurnBlob, setAudioPlaybackBookmark],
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
      const runtime = await getFirebaseAiRuntime().catch(() => null);
      if (runId !== runIdRef.current) return;

      const effectiveKey =
        prefsRef.current.bibleBrainApiKey?.trim() || runtime?.bibleBrainApiKey?.trim() || '';
      const track = await resolveClassicKjvAudioTrack(bookSlug, chapter, {
        dramatized: prefsRef.current.classicDramatized,
        bibleBrainApiKey: effectiveKey,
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
      const effectiveMood = resolveEffectiveMusicMood(
        prefsRef.current.musicMood,
        bookSlug,
        chapter,
      );

      // If playing already-dramatized Classic KJV (which includes its own cinematic score),
      // avoid clashing music beds unless user explicitly chose a custom mood.
      const classicMusicMood: AudioScoreMood | 'silence' =
        prefsRef.current.classicDramatized && prefsRef.current.musicMood === 'auto'
          ? 'silence'
          : effectiveMood;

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

      if (!classicAudioElRef.current) {
        const el = new Audio();
        el.preload = 'auto';
        classicAudioElRef.current = el;
      }
      const audioEl = classicAudioElRef.current;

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

        // Archive.org and Bible Brain support CORS; WordProject mirror does not send ACAO
        const useCors = !url.includes('wordproaudio.net');
        audioEl.crossOrigin = useCors ? 'anonymous' : null;
        audioEl.src = url;
        audioEl.playbackRate = prefsRef.current.playbackRate;

        if (useCors) {
          const routed = audioMixer.attachMediaElement(audioEl);
          classicRoutedViaWebAudioRef.current = routed;
          audioEl.volume = routed ? 1 : prefsRef.current.voiceVolume;
        } else {
          classicRoutedViaWebAudioRef.current = false;
          audioEl.volume = prefsRef.current.voiceVolume;
        }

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
          setSession((prev) => ({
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
          setSession((prev) => {
            if (
              prev.activeVerse === activeV &&
              Math.abs(prev.currentTimeSec - curTime) < 0.45 &&
              prev.durationSec === dur
            ) {
              return prev;
            }
            return {
              ...prev,
              activeVerse: activeV,
              currentTimeSec: curTime,
              durationSec: dur,
            };
          });
        };

        audioEl.onended = () => {
          if (runId !== runIdRef.current) return;
          audioMixer.setSpeechActive(false);
          handleChapterFinished(runId);
        };

        audioEl.onerror = () => {
          if (runId !== runIdRef.current) return;
          urlIdx += 1;
          tryLoadCurrentUrl();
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
          .catch(() => {
            if (runId !== runIdRef.current) return;
            urlIdx += 1;
            tryLoadCurrentUrl();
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

      // Unlock Web Audio synchronously inside the user tap gesture
      audioMixer.ensureContext();

      runIdRef.current += 1;
      const myRun = runIdRef.current;
      clearTurnTimersAndVoice();
      prefetchMapRef.current.clear();

      setSession((prev) => ({
        ...prev,
        status: 'loading-script',
        bookSlug: bookMeta.slug,
        bookName: bookMeta.name,
        chapter: safeChapter,
        activeVerse: Math.max(1, startVerse),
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
        const bookData = await loadBibleBook(bookMeta.slug);
        if (myRun !== runIdRef.current) return;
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
        const { script } = await getOrBuildBibleAudioScript(
          bookMeta.slug,
          bookMeta.name,
          safeChapter,
          verses,
          { allowAiDirector: engine === 'ai-dramatized' && state.liveAiEnabled },
        );
        if (myRun !== runIdRef.current) return;

        scriptRef.current = script;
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
        audioMixer.stopMusicBed(0.5);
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

  const togglePlayPause = useCallback(() => {
    const cur = sessionRef.current;
    if (cur.status === 'playing' || cur.status === 'synthesizing' || cur.status === 'loading-script') {
      pausePlayback();
      return;
    }

    if (cur.status === 'paused' && cur.bookSlug) {
      audioMixer.ensureContext();
      if (cur.activeEngine === 'classic-kjv' && classicAudioElRef.current?.src) {
        runIdRef.current += 1;
        const myRun = runIdRef.current;
        void Promise.resolve(classicAudioElRef.current.play())
          .then(() => {
            if (myRun !== runIdRef.current) return;
            audioMixer.setSpeechActive(true);
            void audioMixer.startMusicBed(cur.activeMusicMood);
            setSession((prev) => ({ ...prev, status: 'playing' }));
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
  }, [pausePlayback, playAiTurnAtIndex, playBibleChapter]);

  const jumpToVerse = useCallback(
    (verseNum: number) => {
      const cur = sessionRef.current;
      if (!cur.bookSlug) return;
      const safeVerse = Math.max(1, verseNum);

      if (cur.activeEngine === 'classic-kjv' && classicAudioElRef.current) {
        const el = classicAudioElRef.current;
        const dur = Number.isFinite(el.duration) ? el.duration : cur.durationSec;
        if (dur > 0) {
          const seekSec = resolveSeekTimeForVerse(
            safeVerse,
            dur,
            versesRef.current,
            classicTimestampsRef.current,
          );
          try {
            el.currentTime = seekSec;
            setSession((prev) => ({
              ...prev,
              activeVerse: safeVerse,
              currentTimeSec: seekSec,
            }));
          } catch {
            // ignore
          }
          return;
        }
      }

      if (scriptRef.current && cur.activeEngine !== 'classic-kjv') {
        const idx = scriptRef.current.turns.findIndex((t) => t.verseNum >= safeVerse);
        if (idx >= 0) {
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
      if (!cur.bookSlug) return;
      if (cur.activeEngine === 'classic-kjv' && classicAudioElRef.current) {
        const el = classicAudioElRef.current;
        const nextT = Math.max(0, Math.min(el.duration || 0, (el.currentTime || 0) + delta * 15));
        try {
          el.currentTime = nextT;
          setSession((prev) => ({ ...prev, currentTimeSec: nextT }));
        } catch {
          // ignore
        }
        return;
      }

      if (scriptRef.current && cur.activeEngine !== 'classic-kjv') {
        const nextIdx = Math.max(
          0,
          Math.min(scriptRef.current.turns.length - 1, cur.turnIndex + delta),
        );
        runIdRef.current += 1;
        const myRun = runIdRef.current;
        clearTurnTimersAndVoice();
        void playAiTurnAtIndex(myRun, nextIdx, cur.activeEngine);
      }
    },
    [clearTurnTimersAndVoice, playAiTurnAtIndex],
  );

  const seekClassicSeconds = useCallback((seconds: number) => {
    const el = classicAudioElRef.current;
    if (!el || !Number.isFinite(seconds)) return;
    const clamped = Math.max(0, Math.min(el.duration || seconds, seconds));
    try {
      el.currentTime = clamped;
      setSession((prev) => ({ ...prev, currentTimeSec: clamped }));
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
        setSession((prev) => ({ ...prev, sleepTimerPreset: 'off', sleepRemainingSec: null }));
        return;
      }
      if (preset === 'chapter') {
        sleepStopAtEndOfChapterRef.current = true;
        setSession((prev) => ({ ...prev, sleepTimerPreset: 'chapter', sleepRemainingSec: null }));
        showToast('Audio will fade out gently at the end of this chapter.');
        return;
      }
      const mins = preset === '10m' ? 10 : preset === '20m' ? 20 : 30;
      const endAt = Date.now() + mins * 60 * 1000;
      setSession((prev) => ({
        ...prev,
        sleepTimerPreset: preset,
        sleepRemainingSec: mins * 60,
      }));
      sleepIntervalRef.current = window.setInterval(() => {
        const rem = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
        if (rem <= 0) {
          clearSleepTimerInterval();
          audioMixer.fadeOutAll(4, () => {
            pausePlayback();
            setSession((prev) => ({
              ...prev,
              sleepTimerPreset: 'off',
              sleepRemainingSec: null,
            }));
          });
          showToast('Sleep timer complete — playback faded out.');
          return;
        }
        setSession((prev) => ({ ...prev, sleepRemainingSec: rem }));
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
    [playBibleChapter, setAudioPreferences],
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
    if (cur.bookSlug) {
      onNavigateBible(cur.bookSlug, cur.chapter, cur.activeVerse);
    }
  }, [onNavigateBible]);

  const setDrawerOpen = useCallback((open: boolean) => {
    setSession((prev) => ({ ...prev, drawerOpen: open }));
  }, []);

  // Register Media Session API metadata & hardware controls (mobile lock-screen / Bluetooth)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (session.status === 'idle' || !session.bookSlug) return;

    try {
      const modeLabel =
        session.activeEngine === 'ai-dramatized'
          ? 'AI Dramatized KJV'
          : session.activeEngine === 'ai-narrator'
            ? 'AI Narrator KJV'
            : 'Classic Human KJV';
      const scoreLabel =
        session.activeMusicMood === 'silence'
          ? 'Spoken Only'
          : getScoreBedMeta(session.activeMusicMood).shortLabel;

      if (typeof MediaMetadata !== 'undefined') {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: `${session.bookName} ${session.chapter}:${session.activeVerse}`,
          artist: `${session.activeSpeaker} · ${modeLabel}`,
          album: `RCN Academy Audio Bible (${scoreLabel})`,
          artwork: [
            { src: '/icons.svg', sizes: '512x512', type: 'image/svg+xml' },
          ],
        });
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
    session.bookSlug,
    session.bookName,
    session.chapter,
    session.activeVerse,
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
      audioMixer.stopMusicBed(0.1);
    };
  }, [clearTurnTimersAndVoice, clearSleepTimerInterval]);

  const value = useMemo<AudioReaderContextValue>(
    () => ({
      session,
      preferences,
      playBibleChapter,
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
      session,
      preferences,
      playBibleChapter,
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

  return <AudioReaderContext.Provider value={value}>{children}</AudioReaderContext.Provider>;
};

export function useAudioReader(): AudioReaderContextValue {
  const ctx = useContext(AudioReaderContext);
  if (!ctx) throw new Error('useAudioReader must be used inside <AudioReaderProvider>');
  return ctx;
}

export function useOptionalAudioReader(): AudioReaderContextValue | null {
  return useContext(AudioReaderContext);
}
