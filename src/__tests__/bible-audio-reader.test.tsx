import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { BibleVerse } from '../data/types';
import {
  AUDIO_SCORE_BEDS,
  resolveDefaultMusicMoodForChapter,
  resolveEffectiveMusicMood,
} from '../services/audioMixer';
import {
  buildDeterministicBibleAudioScript,
  verifyKjvVerbatimIntegrity,
} from '../services/bibleAudioDirectorAi';
import {
  buildAudioBlobCacheKey,
  buildTtsTranscriptInput,
  getVoicePresetMeta,
  resolveVoiceForTurn,
  VOICE_CAST_PRESETS,
} from '../services/bibleAudioTts';
import {
  buildPublicDomainKjvUrls,
  getClassicBooksCount,
  resolveActiveVerseForTime,
  resolveClassicKjvAudioTrack,
  resolveSeekTimeForVerse,
} from '../services/classicKjvAudio';
import {
  buildCanonicalAudioScriptId,
  buildFirestoreAudioScriptPayload,
} from '../services/sharedAudioScriptStore';
import { AudioMiniPlayer } from '../components/AudioMiniPlayer';
import { AudioStudioDrawer } from '../components/AudioStudioDrawer';
import { AudioReaderProvider, useAudioReader } from '../state/AudioReaderContext';
import { StoreProvider } from '../state/store';

vi.mock('../data/bibleLoader', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../data/bibleLoader')>();
  return {
    ...actual,
    loadBibleBook: vi.fn(async (slug: string) => ({
      slug,
      name: slug === 'psalms' ? 'Psalms' : 'John',
      chapters: {
        '23': [
          { v: 1, text: 'A Psalm of David. The LORD is my shepherd; I shall not want.' },
          { v: 2, text: 'He maketh me to lie down in green pastures: he leadeth me beside the still waters.' },
          { v: 3, text: 'He restoreth my soul: he leadeth me in the paths of righteousness for his name’s sake.' },
        ],
        '16': [
          { v: 1, text: 'These things have I spoken unto you, that ye should not be offended.' },
          {
            v: 13,
            text: 'And Jesus said unto them, Howbeit when he, the Spirit of truth, is come, he will guide you into all truth.',
          },
        ],
      },
    })),
  };
});

vi.mock('../services/bibleAudioTts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/bibleAudioTts')>();
  return {
    ...actual,
    synthesizeBibleAudioTurn: vi.fn(async () => {
      throw new Error('OFFLINE_TTS_UNAVAILABLE');
    }),
    speakTurnWithBrowserFallback: vi.fn((_turn, _rate, _vol, _onEnd) => ({
      stop: vi.fn(),
    })),
  };
});

const SAMPLE_JOHN_VERSES: BibleVerse[] = [
  {
    v: 1,
    text: 'And Jesus answered and said unto them, Verily, verily, I say unto you, Ask, and ye shall receive.',
    tokens: [],
  },
  {
    v: 2,
    text: 'For the Father himself loveth you, because ye have loved me.',
    tokens: [],
  },
  {
    v: 3,
    text: 'Then the disciples said unto him, Lo, now speakest thou plainly.',
    tokens: [],
  },
];

describe('Dramatized Audio Bible Reader & Adaptive Music Mixer', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    // Stub speechSynthesis for jsdom environment
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        cancel: vi.fn(),
        speak: vi.fn(),
        getVoices: vi.fn(() => []),
      },
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('preserves 100% verbatim KJV text and assigns reverent Christ/Narrator roles deterministically', () => {
    const script = buildDeterministicBibleAudioScript('john', 16, SAMPLE_JOHN_VERSES);
    expect(script.id).toBe('john-16__v1');
    expect(script.recommendedMood).toBe('gospels-levantine');
    expect(verifyKjvVerbatimIntegrity(SAMPLE_JOHN_VERSES, script.turns)).toBe(true);

    // Verse 1 should split into Narrator framing + Jesus (role: lord)
    const v1Turns = script.turns.filter((t) => t.verseNum === 1);
    expect(v1Turns.length).toBe(2);
    expect(v1Turns[0].role).toBe('narrator');
    expect(v1Turns[1].role).toBe('lord');
    expect(v1Turns[1].speaker).toBe('Jesus');

    // Integrity guard must reject any tampered or dropped word
    const tampered = script.turns.map((t, i) =>
      i === 0 ? { ...t, text: t.text.replace('answered', 'replied') } : t,
    );
    expect(verifyKjvVerbatimIntegrity(SAMPLE_JOHN_VERSES, tampered)).toBe(false);
  });

  it('auto-matches biblical book & chapter moods and respects manual or Silence overrides', () => {
    expect(AUDIO_SCORE_BEDS).toHaveLength(5);
    expect(resolveDefaultMusicMoodForChapter('psalms', 23)).toBe('psalms-harp');
    expect(resolveDefaultMusicMoodForChapter('john', 16)).toBe('gospels-levantine');
    expect(resolveDefaultMusicMoodForChapter('daniel', 2)).toBe('prophecy-cinematic');
    expect(resolveDefaultMusicMoodForChapter('revelation', 21)).toBe('prophecy-cinematic');
    expect(resolveDefaultMusicMoodForChapter('ephesians', 2)).toBe('epistles-piano');
    expect(resolveDefaultMusicMoodForChapter('exodus', 25)).toBe('sanctuary-strings');
    expect(resolveDefaultMusicMoodForChapter('1-corinthians', 13)).toBe('psalms-harp');

    expect(resolveEffectiveMusicMood('silence', 'psalms', 23)).toBe('silence');
    expect(resolveEffectiveMusicMood('epistles-piano', 'psalms', 23)).toBe('epistles-piano');
    expect(resolveEffectiveMusicMood('auto', 'john', 16, 'sanctuary-strings')).toBe(
      'sanctuary-strings',
    );
  });

  it('maps all 66 books for Classic Human KJV audio (including 3-digit Psalms) and Bible Brain timestamps', async () => {
    expect(getClassicBooksCount()).toBe(66);

    const ps23 = buildPublicDomainKjvUrls('psalms', 23, false);
    expect(ps23?.primaryUrl).toBe(
      'https://archive.org/download/kjvaudionondrama/A19__023_Psalms______ENGKJVO1DA.mp3',
    );

    const john16Drama = buildPublicDomainKjvUrls('john', 16, true);
    expect(john16Drama?.primaryUrl).toBe(
      'https://archive.org/download/kjvaudiodramatized1/B04___16_John________ENGKJVN2DA.mp3',
    );

    const sos2 = buildPublicDomainKjvUrls('song-of-solomon', 2, false);
    expect(sos2?.primaryUrl).toContain('A22___02_SongofSongs_ENGKJVO1DA.mp3');

    const th1 = buildPublicDomainKjvUrls('1-thessalonians', 5, false);
    expect(th1?.primaryUrl).toContain('B13___05_1Thess______ENGKJVN1DA.mp3');

    // Exact timestamps take precedence over weighted estimation
    const exactTs = [
      { verseNum: 1, startSec: 2.0 },
      { verseNum: 2, startSec: 12.5 },
      { verseNum: 3, startSec: 24.0 },
    ];
    expect(resolveActiveVerseForTime(14.0, 40, SAMPLE_JOHN_VERSES, exactTs)).toBe(2);
    expect(resolveSeekTimeForVerse(3, 40, SAMPLE_JOHN_VERSES, exactTs)).toBe(24.0);

    // Without exact timestamps, weighted estimation progresses smoothly through verses
    expect(resolveActiveVerseForTime(3, 60, SAMPLE_JOHN_VERSES, [])).toBe(1);
    expect(resolveActiveVerseForTime(55, 60, SAMPLE_JOHN_VERSES, [])).toBe(3);

    // Zero-key default resolves to public-domain provider cleanly
    const track = await resolveClassicKjvAudioTrack('psalms', 23, { dramatized: false });
    expect(track?.provider).toBe('public-domain');
    expect(track?.corsSafe).toBe(true);
  });

  it('provides 3 Reverent Voice Cast presets and builds strict 11-field Firestore script payloads', () => {
    expect(VOICE_CAST_PRESETS).toHaveLength(3);
    const classicDeep = getVoicePresetMeta('classic-deep');
    expect(classicDeep.voices.narrator).toBe('Charon');
    expect(classicDeep.voices.lord).toBe('Orus');

    const lordTurn = {
      id: 't-2',
      verseNum: 13,
      speaker: 'Jesus',
      role: 'lord' as const,
      style: 'calm authority',
      text: 'Howbeit when he, the Spirit of truth, is come.',
    };
    expect(resolveVoiceForTurn(lordTurn, 'classic-deep', 'ai-dramatized')).toBe('Orus');
    expect(resolveVoiceForTurn(lordTurn, 'classic-deep', 'ai-narrator')).toBe('Charon');
    expect(buildTtsTranscriptInput(lordTurn)).toBe(
      'Howbeit when he, the Spirit of truth, is come.',
    );
    expect(buildAudioBlobCacheKey('john-16', 'classic-deep', 'ai-dramatized', 't-2')).toBe(
      'tts:v3:john-16:classic-deep:ai-dramatized:t-2',
    );

    const script = buildDeterministicBibleAudioScript('psalms', 23, [
      { v: 1, text: 'The LORD is my shepherd; I shall not want.', tokens: [] },
    ]);
    const payload = buildFirestoreAudioScriptPayload(script, 'anon-uid-123');
    expect(buildCanonicalAudioScriptId('psalms-23')).toBe('psalms-23__v1');
    expect(Object.keys(payload).sort()).toEqual([
      'bookSlug',
      'cast',
      'chapter',
      'chapterId',
      'createdAt',
      'creatorUid',
      'generatedModel',
      'id',
      'recommendedMood',
      'turns',
      'updatedAt',
    ]);
    expect(payload.id).toBe('psalms-23__v1');
    expect(payload.creatorUid).toBe('anon-uid-123');
  });

  it('launches AudioMiniPlayer, opens AudioStudioDrawer, switches engine/mood/sleep timer, and pauses for external media', async () => {
    const Harness: React.FC = () => {
      const audio = useAudioReader();
      return (
        <div>
          <button
            type="button"
            onClick={() => void audio.playBibleChapter('john', 16, 13)}
          >
            Start John 16:13
          </button>
          <button type="button" onClick={() => audio.pauseForExternalMedia()}>
            Open Video Clip
          </button>
          <span data-testid="audio-status">{audio.session.status}</span>
          <AudioMiniPlayer />
          <AudioStudioDrawer />
        </div>
      );
    };

    render(
      <StoreProvider>
        <AudioReaderProvider onNavigateBible={vi.fn()}>
          <Harness />
        </AudioReaderProvider>
      </StoreProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Start John 16:13' }));

    const miniPlayer = await screen.findByTestId('audio-mini-player');
    expect(miniPlayer).toHaveTextContent('John 16:13');
    await waitFor(() => {
      expect(screen.getByTestId('audio-status')).toHaveTextContent('playing');
    });

    // Open Audio Studio drawer via the labeled "Audio" pill and verify toggles
    expect(screen.getByTestId('audio-mini-settings-btn')).toHaveTextContent('Audio');
    fireEvent.click(screen.getByRole('button', { name: 'Open Audio Studio controls' }));
    const drawer = await screen.findByTestId('audio-studio-drawer');
    expect(drawer).toHaveTextContent('Dramatized Narration & Music Mixer');

    // Toggle to Classic KJV mode and verify Bible Brain upgrade slot appears
    fireEvent.click(screen.getByRole('radio', { name: /Classic KJV/i }));
    expect(await screen.findByText(/Classic Human KJV Source/i)).toBeInTheDocument();
    expect(screen.getByText(/Bible Brain/i)).toBeInTheDocument();

    // Select a mood bed and Sleep Timer
    fireEvent.click(screen.getByRole('button', { name: 'Harp & Strings' }));
    fireEvent.click(screen.getByRole('button', { name: 'End of Ch.' }));
    expect(screen.getByTestId('audio-mini-player')).toHaveTextContent('Stop after ch.');

    // Close drawer and verify mutual exclusion pauses audio when a teaching video opens
    fireEvent.click(screen.getByRole('button', { name: 'Close Audio Studio' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open Video Clip' }));
    await waitFor(() => {
      expect(screen.getByTestId('audio-status')).toHaveTextContent('paused');
    });
  });
});
