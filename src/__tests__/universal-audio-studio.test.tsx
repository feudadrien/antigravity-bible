import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ALL_LESSONS, DEVOTIONS } from '../data';
import type { ChatMessage } from '../data/types';
import {
  buildAskAnswerAudioSource,
  buildDevotionAudioSource,
  buildLessonAudioSource,
} from '../services/spokenPassageBuilder';
import { speakTurnWithBrowserFallback } from '../services/bibleAudioTts';
import { AudioMiniPlayer } from '../components/AudioMiniPlayer';
import { AudioReaderProvider, useAudioReader } from '../state/AudioReaderContext';
import { StoreProvider, useStore } from '../state/store';
import { AskTeachersView } from '../views/AskTeachersView';
import { DevotionView } from '../views/DevotionView';
import { HomeView } from '../views/HomeView';
import { LessonView } from '../views/LessonView';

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

vi.mock('../services/firebaseAi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/firebaseAi')>();
  return {
    ...actual,
    ensureFirebaseAiReady: vi.fn(async () => ({
      ready: false,
      label: 'Offline Study Index',
    })),
  };
});

const AudioSessionProbe: React.FC = () => {
  const { session } = useAudioReader();
  return (
    <div data-testid="audio-probe">
      <span data-testid="probe-source-kind">{session.sourceKind}</span>
      <span data-testid="probe-passage-id">{session.passageId ?? ''}</span>
      <span data-testid="probe-section-key">{session.activeSectionKey ?? ''}</span>
      <span data-testid="probe-status">{session.status}</span>
      <span data-testid="probe-fallback">{String(session.usingBrowserFallback)}</span>
    </div>
  );
};

describe('Universal Audio Studio — Spoken Passage Builders & Surface Integrations', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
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

  it('builds structured spoken passages for Devotion, Ask Teachers (stripping [[clip:1]] & markdown), and Lesson with matching moods', () => {
    const devotion = DEVOTIONS[0];
    const devotionSource = buildDevotionAudioSource(devotion, '2026-12-10');

    expect(devotionSource.kind).toBe('spoken-passage');
    expect(devotionSource.surface).toBe('devotion');
    expect(devotionSource.recommendedMood).toBe('sanctuary-strings');
    expect(devotionSource.turns.length).toBeGreaterThanOrEqual(4);
    expect(devotionSource.turns[0].sectionKey).toBe('verse');
    expect(devotionSource.turns.some((t) => t.sectionKey === 'para-0')).toBe(true);
    expect(devotionSource.turns.some((t) => t.sectionKey === 'quote')).toBe(true);
    expect(devotionSource.turns.some((t) => t.sectionKey === 'prompt')).toBe(true);

    const askMessage: ChatMessage = {
      id: 'a-test-42',
      role: 'assistant',
      text: [
        '## Walking in Consecration',
        '**True consecration** begins at the altar of prayer [[clip:1]] and is anchored in [[Romans 12:1]].',
        '> "I beseech you therefore, brethren, by the mercies of God, that ye present your bodies a living sacrifice."',
        '- Keep a *daily* watch with `scripture` and [study notes](https://example.com).',
      ].join('\n\n'),
      modeLabel: 'Grounded Q&A',
      source: 'local-rag',
      createdAt: '2026-12-10T10:00:00Z',
    };
    const askSource = buildAskAnswerAudioSource(askMessage, 'sess-1', 'Consecration Study');

    expect(askSource.kind).toBe('spoken-passage');
    expect(askSource.id).toBe('ask-a-test-42');
    expect(askSource.surface).toBe('ask');
    expect(askSource.recommendedMood).toBe('epistles-piano');
    expect(askSource.turns[0].sectionKey).toBe('para-0');

    const combinedAskText = askSource.turns.map((t) => t.text).join(' ');
    expect(combinedAskText).not.toContain('[[clip:1]]');
    expect(combinedAskText).not.toContain('[[');
    expect(combinedAskText).not.toContain('**');
    expect(combinedAskText).not.toContain('##');
    expect(combinedAskText).not.toContain('`');
    expect(combinedAskText).not.toContain('https://example.com');
    expect(combinedAskText).toContain('True consecration begins at the altar of prayer');
    expect(combinedAskText).toContain('Romans 12:1');
    expect(combinedAskText).toContain('study notes');

    const lesson = ALL_LESSONS[0];
    const lessonSource = buildLessonAudioSource(lesson, lesson.pathId);

    expect(lessonSource.kind).toBe('spoken-passage');
    expect(lessonSource.id).toBe(`lesson-${lesson.id}`);
    expect(lessonSource.surface).toBe('lesson');
    expect(lessonSource.recommendedMood).toBe('epistles-piano');
    expect(lessonSource.turns[0].sectionKey).toBe('key-idea');
    expect(lessonSource.turns.some((t) => t.sectionKey === 'sec-0')).toBe(true);
  });

  it('launches AudioMiniPlayer from DevotionView, highlights active verse/paragraph, and falls back to offline Web Speech when TTS throws', async () => {
    const isoDate = '2026-12-10';
    const { container } = render(
      <StoreProvider>
        <AudioReaderProvider onNavigateBible={vi.fn()}>
          <DevotionView
            isoDate={isoDate}
            onSelectDate={vi.fn()}
            onBackHome={vi.fn()}
            onOpenBible={vi.fn()}
            onOpenLesson={vi.fn()}
            onAskPrompt={vi.fn()}
            onDockVideo={vi.fn()}
            onOpenWatch={vi.fn()}
          />
          <AudioMiniPlayer />
          <AudioSessionProbe />
        </AudioReaderProvider>
      </StoreProvider>,
    );

    const listenBtn = screen.getByTestId('devotion-listen-btn');
    expect(listenBtn).toHaveTextContent('Listen · 3 min');

    fireEvent.click(listenBtn);

    const miniPlayer = await screen.findByTestId('audio-mini-player');
    expect(miniPlayer).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId('probe-source-kind')).toHaveTextContent('spoken-passage');
      expect(screen.getByTestId('probe-status')).toHaveTextContent('playing');
      expect(screen.getByTestId('probe-fallback')).toHaveTextContent('true');
    });

    expect(speakTurnWithBrowserFallback).toHaveBeenCalled();

    // First turn is the anchor verse; verify spoken-block--active is applied
    const verseBlock = container.querySelector('[data-section-key="verse"]');
    expect(verseBlock).toHaveClass('spoken-block--active');

    // Clicking a paragraph while active jumps to that paragraph and highlights it
    const para0 = container.querySelector('[data-section-key="para-0"]') as HTMLElement;
    expect(para0).toBeTruthy();
    fireEvent.click(para0);

    await waitFor(() => {
      expect(screen.getByTestId('probe-section-key')).toHaveTextContent('para-0');
    });
    expect(para0).toHaveClass('spoken-block--active');
  });

  it('allows listening to Today’s Word directly from HomeView', async () => {
    render(
      <StoreProvider>
        <AudioReaderProvider onNavigateBible={vi.fn()}>
          <HomeView
            onOpenDevotion={vi.fn()}
            onOpenPath={vi.fn()}
            onOpenLesson={vi.fn()}
            onOpenSom={vi.fn()}
            onOpenCertificate={vi.fn()}
          />
          <AudioMiniPlayer />
          <AudioSessionProbe />
        </AudioReaderProvider>
      </StoreProvider>,
    );

    const homeListenBtn = screen.getByTestId('home-devotion-listen-btn');
    fireEvent.click(homeListenBtn);

    await waitFor(() => {
      expect(screen.getByTestId('probe-source-kind')).toHaveTextContent('spoken-passage');
      expect(screen.getByTestId('probe-status')).toHaveTextContent('playing');
    });
    expect(screen.getByTestId('audio-mini-player')).toBeInTheDocument();
  });

  it('starts spoken-passage playback when clicking Listen on an assistant answer in AskTeachersView', async () => {
    const SeededAskHarness: React.FC = () => {
      const { createChatSession, appendChatMessages } = useStore();
      const [seededId, setSeededId] = React.useState<string | undefined>(undefined);

      React.useEffect(() => {
        const id = createChatSession('All Teachers', 'Prayer and Consecration');
        appendChatMessages(
          id,
          [
            {
              id: 'u-100',
              role: 'user',
              text: 'How do we build a consistent altar of prayer?',
              createdAt: '2026-12-10T10:00:00Z',
            },
            {
              id: 'a-101',
              role: 'assistant',
              text: '**Consistency** grows when you set a fixed watch [[clip:1]] and stay in the Word.',
              modeLabel: 'Grounded Q&A',
              source: 'local-rag',
              createdAt: '2026-12-10T10:00:01Z',
            },
          ],
          'Prayer and Consecration',
          'All Teachers',
        );
        setSeededId(id);
      }, []);

      return (
        <>
          <AskTeachersView
            threadId={seededId}
            pendingPrompt={null}
            onClearPendingPrompt={vi.fn()}
            onSelectThread={vi.fn()}
            onOpenScripture={vi.fn()}
            onOpenLesson={vi.fn()}
            onOpenWatch={vi.fn()}
            onDockVideo={vi.fn()}
          />
          <AudioMiniPlayer />
          <AudioSessionProbe />
        </>
      );
    };

    render(
      <StoreProvider>
        <AudioReaderProvider onNavigateBible={vi.fn()}>
          <SeededAskHarness />
        </AudioReaderProvider>
      </StoreProvider>,
    );

    const askListenBtn = await screen.findByTestId('ask-listen-btn');
    expect(askListenBtn).toHaveTextContent('Listen');

    fireEvent.click(askListenBtn);

    await waitFor(() => {
      expect(screen.getByTestId('probe-source-kind')).toHaveTextContent('spoken-passage');
      expect(screen.getByTestId('probe-passage-id')).toHaveTextContent('ask-a-101');
      expect(screen.getByTestId('probe-status')).toHaveTextContent('playing');
    });

    expect(askListenBtn).toHaveClass('is-playing');
    expect(askListenBtn).toHaveTextContent('Listening');
  });

  it('starts spoken-passage playback from LessonView and highlights key-idea', async () => {
    const lesson = ALL_LESSONS[0];
    const { container } = render(
      <StoreProvider>
        <AudioReaderProvider onNavigateBible={vi.fn()}>
          <LessonView
            pathId={lesson.pathId}
            lessonId={lesson.id}
            step="learn"
            onChangeStep={vi.fn()}
            onSelectLesson={vi.fn()}
            onOpenPath={vi.fn()}
            onOpenScripture={vi.fn()}
            onAskPrompt={vi.fn()}
            onDockVideo={vi.fn()}
            onOpenWatch={vi.fn()}
            onOpenCertificate={vi.fn()}
          />
          <AudioMiniPlayer />
          <AudioSessionProbe />
        </AudioReaderProvider>
      </StoreProvider>,
    );

    const lessonListenBtn = screen.getByTestId('lesson-listen-btn');
    expect(lessonListenBtn).toHaveTextContent('Listen to Lesson');

    fireEvent.click(lessonListenBtn);

    await waitFor(() => {
      expect(screen.getByTestId('probe-source-kind')).toHaveTextContent('spoken-passage');
      expect(screen.getByTestId('probe-passage-id')).toHaveTextContent(`lesson-${lesson.id}`);
      expect(screen.getByTestId('probe-section-key')).toHaveTextContent('key-idea');
      expect(screen.getByTestId('probe-status')).toHaveTextContent('playing');
    });

    const keyIdeaBox = container.querySelector('.key-idea');
    expect(keyIdeaBox).toHaveClass('spoken-block--active');
    expect(lessonListenBtn).toHaveTextContent('Listening');
  });
});
