import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALL_SERMONS,
  CORE_LESSONS,
  CURATED_MOMENTS_BY_VIDEO,
  LESSON_MAP,
  SOM_ALL_LESSONS,
  SOM_DAY_LESSONS,
  SOM_DAYS,
  SOM_MODULES,
  SOM_PHASES,
} from '../data';
import { getActiveNavTab } from '../router/router';
import { StoreProvider, useStore } from '../state/store';
import { VideoPlayer } from '../components/VideoPlayer';
import { HomeView } from '../views/HomeView';
import { LessonView } from '../views/LessonView';
import { SchoolOfMinistryView } from '../views/SchoolOfMinistryView';
import { WatchView } from '../views/WatchView';

describe('RCN School of Ministry 2026 — Reading-First Seminary Curriculum', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('gives all 12 Convocation Days and 6 Faculty Seminars full readable 3-step Study Guides without altering the 49 Core Path lessons', () => {
    expect(CORE_LESSONS).toHaveLength(49);
    expect(SOM_PHASES).toHaveLength(3);
    expect(SOM_DAYS).toHaveLength(12);
    expect(SOM_MODULES).toHaveLength(6);
    expect(SOM_DAY_LESSONS).toHaveLength(12);
    expect(SOM_ALL_LESSONS).toHaveLength(17);

    for (const day of SOM_DAYS) {
      const lesson = LESSON_MAP.get(day.lessonId);
      expect(lesson, `Day ${day.day} missing lesson ${day.lessonId}`).toBeDefined();
      expect(lesson!.pathId).toBe('som-2026');
      expect(lesson!.learnSections.length).toBeGreaterThanOrEqual(4);
      expect(lesson!.quiz.length).toBeGreaterThanOrEqual(3);
      expect(lesson!.takeaways?.length).toBeGreaterThanOrEqual(3);
      expect(lesson!.scriptures.length).toBeGreaterThanOrEqual(2);

      // Every primary SOM Day stream has a preselected start timestamp and curated moments
      const primaryStream = day.streams[0];
      expect(primaryStream.startSeconds, `Day ${day.day} missing startSeconds`).toBeGreaterThan(0);
      expect(CURATED_MOMENTS_BY_VIDEO[primaryStream.videoId]?.length).toBeGreaterThanOrEqual(4);

      lesson!.learnSections.forEach((sec) => {
        expect(sec.momentTitle, `Lesson ${lesson!.id} missing momentTitle`).toBeTruthy();
        expect(sec.seconds).toBeGreaterThan(0);
        expect(sec.clipEnd).toBeGreaterThan(sec.seconds);
      });
    }

    for (const mod of SOM_MODULES) {
      const lesson = LESSON_MAP.get(mod.lessonId);
      expect(lesson, `Module ${mod.id} missing lesson ${mod.lessonId}`).toBeDefined();
      expect(lesson!.pathId).toBe('som-2026');
      expect(lesson!.learnSections.length).toBeGreaterThanOrEqual(4);
      expect(lesson!.quiz.length).toBeGreaterThanOrEqual(3);
      expect(lesson!.takeaways?.length).toBeGreaterThanOrEqual(3);
      expect(mod.startSeconds, `Module ${mod.id} missing startSeconds`).toBeGreaterThan(0);
      expect(CURATED_MOMENTS_BY_VIDEO[mod.videoId]?.length).toBeGreaterThanOrEqual(4);
      expect(ALL_SERMONS.find((s) => s.videoId === mod.videoId)?.startSeconds).toBe(
        mod.startSeconds,
      );
    }
  });

  it('renders reading-first cards in SchoolOfMinistryView with collapsed Source Broadcasts, working faculty filter, mode tabs, and preselected watch timestamps', () => {
    const onOpenLesson = vi.fn();
    const onOpenWatch = vi.fn();
    const onOpenScripture = vi.fn();

    render(
      <StoreProvider>
        <SchoolOfMinistryView
          onOpenWatch={onOpenWatch}
          onOpenLesson={onOpenLesson}
          onOpenCertificate={vi.fn()}
          onOpenScripture={onOpenScripture}
        />
      </StoreProvider>,
    );

    // Day 1 card renders thesis, Read Study Guide button, and collapsed Source Broadcasts disclosure
    const day1Card = screen.getByTestId('som-day-card-1');
    expect(within(day1Card).getByText(/Foundations of Consecration & Calling/i)).toBeInTheDocument();
    expect(within(day1Card).getByText(/12 min read/i)).toBeInTheDocument();

    const disclosure = day1Card.querySelector('details.som-broadcast-disclosure') as HTMLDetailsElement;
    expect(disclosure).not.toBeNull();
    expect(disclosure.open).toBe(false);
    expect(disclosure.querySelector('summary')).toHaveTextContent(/Starts @ 20:00/i);

    // Opening Source Broadcasts reveals preselected stream timestamps & Quick Jumps
    fireEvent.click(disclosure.querySelector('summary')!);
    fireEvent.click(screen.getByTestId('som-day-1-stream-0'));
    expect(onOpenWatch).toHaveBeenCalledWith('x9wEFMq9hCc', 1200);

    // Click Read Study Guide -> routes directly to som-day-01-consecration
    fireEvent.click(screen.getByTestId('som-read-day-1'));
    expect(onOpenLesson).toHaveBeenCalledWith('som-2026', 'som-day-01-consecration');

    // Click a KJV scripture chip inside Day 1 card
    fireEvent.click(within(day1Card).getByRole('button', { name: 'Romans 12:1-2' }));
    expect(onOpenScripture).toHaveBeenCalledWith('Romans 12:1-2');

    // Faculty filter pill filters days (Rev. Tony George Audu teaches Days 10, 11, 12)
    fireEvent.click(screen.getByRole('button', { name: 'Tony George Audu' }));
    expect(screen.queryByTestId('som-day-card-1')).toBeNull();
    expect(screen.getByTestId('som-day-card-12')).toBeInTheDocument();

    // Reset filter and switch to Faculty Seminars tab -> includes Christian Apologetics & Personal Deliverance + preselected video start
    fireEvent.click(screen.getByRole('button', { name: 'All Faculty' }));
    fireEvent.click(screen.getByTestId('som-tab-seminars'));
    expect(screen.getByTestId('som-read-seminar-som-christian-apologetics')).toBeInTheDocument();
    expect(screen.getByTestId('som-read-seminar-som-personal-deliverance')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('som-seminar-watch-mod-trends-threats'));
    expect(onOpenWatch).toHaveBeenCalledWith('jx_OeSdhcGI', 1600);

    // Switch to Broadcast Archive tab -> raw recordings remain accessible with Starts @ timestamp
    fireEvent.click(screen.getByTestId('som-tab-archive'));
    expect(screen.getByRole('heading', { name: /Convocation Broadcast Archive/i })).toBeInTheDocument();
  });

  it('renders full SOM Syllabus Sidebar, Preselected Video Timestamps strip, 1-click clip playback, and Field Checklist in LessonView', () => {
    const onSelectLesson = vi.fn();
    render(
      <StoreProvider>
        <LessonView
          pathId="som-2026"
          lessonId="som-day-01-consecration"
          step="learn"
          onChangeStep={vi.fn()}
          onSelectLesson={onSelectLesson}
          onOpenPath={vi.fn()}
          onOpenSom={vi.fn()}
          onOpenPlans={vi.fn()}
          onOpenScripture={vi.fn()}
          onAskPrompt={vi.fn()}
          onDockVideo={vi.fn()}
          onOpenWatch={vi.fn()}
          onOpenCertificate={vi.fn()}
        />
      </StoreProvider>,
    );

    // Populated SOM Syllabus Sidebar shows 12 Days + Electives
    const sidebar = screen.getByTestId('som-syllabus-sidebar');
    expect(sidebar).toHaveTextContent('0 of 12 Days');
    expect(sidebar).toHaveTextContent('0/17 total guides');
    expect(within(sidebar).getByText(/D12\. Commissioning & Charge/i)).toBeInTheDocument();

    // Preselected Video Timestamps strip lists all 4 teaching clips
    const tsStrip = screen.getByTestId('lesson-timestamps-strip');
    expect(tsStrip).toHaveTextContent('20:00');
    expect(tsStrip).toHaveTextContent('2:10:00');

    // Source video clips are collapsed by default on SOM lessons with range + named moment
    const clipToggle = screen.getByTestId('lesson-clip-toggle-0');
    expect(clipToggle).toHaveAttribute('aria-label', expect.stringMatching(/Watch source clip/i));
    expect(clipToggle).toHaveTextContent(/20:00–20:55/);
    expect(clipToggle).toHaveTextContent(/Opening convocation & consecration charge/i);
    expect(screen.queryByText(/Hide source clip/i)).toBeNull();
    expect(document.querySelector('iframe')).toBeNull();

    // Clicking the pill opens and starts the timestamped iframe immediately in 1 click
    fireEvent.click(clipToggle);
    expect(screen.getByText(/Hide source clip/i)).toBeInTheDocument();
    const iframe = document.querySelector('iframe') as HTMLIFrameElement;
    expect(iframe).not.toBeNull();
    expect(iframe.src).toContain('x9wEFMq9hCc');
    expect(iframe.src).toContain('start=1200');
    expect(iframe.src).toContain('end=1255');

    // Clicking section 1's chip in Preselected Video Timestamps strip opens its clip directly
    fireEvent.click(screen.getByTestId('lesson-ts-chip-1'));
    const iframesAfterChip = document.querySelectorAll('iframe');
    expect(iframesAfterChip).toHaveLength(2);
    expect(iframesAfterChip[1].src).toContain('start=7800');

    // Toggling Ministerial Field Checklist persists checked state
    const checklist = screen.getByTestId('ministerial-field-checklist');
    const firstItem = screen.getByTestId('field-checklist-item-0');
    expect(firstItem).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(firstItem);
    expect(firstItem).toHaveAttribute('aria-checked', 'true');
    expect(checklist).toHaveTextContent('1/4 checked');

    // Selecting Day 5 in sidebar navigates to som-warfare-quarry
    fireEvent.click(within(sidebar).getByText(/D5\./i));
    expect(onSelectLesson).toHaveBeenCalledWith('som-2026', 'som-warfare-quarry', 'learn');
  });

  it('auto-preselects the SOM teaching timestamp in WatchView when ?t= is omitted, respects ?t=0, and renders Back to School of Ministry', () => {
    const onBackOrigin = vi.fn();
    render(
      <StoreProvider>
        <WatchView
          videoId="NEp8qfDJoII"
          originFrom="som"
          onBackOrigin={onBackOrigin}
          onOpenLesson={vi.fn()}
          onOpenScripture={vi.fn()}
          onAskPrompt={vi.fn()}
        />
      </StoreProvider>,
    );

    const backBtn = screen.getByRole('button', { name: /← Back to School of Ministry/i });
    fireEvent.click(backBtn);
    expect(onBackOrigin).toHaveBeenCalledTimes(1);

    const iframe = document.querySelector('iframe') as HTMLIFrameElement;
    expect(iframe).not.toBeNull();
    expect(iframe.src).toContain('NEp8qfDJoII');
    expect(iframe.src).toContain('start=1200');
    expect(screen.getByTestId('video-player-timestamp-badge')).toHaveTextContent('Start @ 20:00');
    expect(screen.getByTestId('video-start-zero-btn')).toBeInTheDocument();

    // Clicking Start from 0:00 resets playback start to 0
    fireEvent.click(screen.getByTestId('video-start-zero-btn'));
    expect((document.querySelector('iframe') as HTMLIFrameElement).src).toContain('start=0');
  });

  it('seeks via YT.Player without remounting the iframe when player is ready and honors onReady initial seek', async () => {
    const seekTo = vi.fn();
    const playVideo = vi.fn();
    const destroy = vi.fn();
    let capturedEvents: { onReady?: (e: { target: unknown }) => void } | undefined;

    class MockYTPlayer {
      constructor(_elId: string, opts: { events?: { onReady?: (e: { target: unknown }) => void } }) {
        capturedEvents = opts.events;
      }
      seekTo = seekTo;
      playVideo = playVideo;
      getCurrentTime = () => 0;
      destroy = destroy;
    }

    window.YT = {
      Player: MockYTPlayer as unknown as NonNullable<Window['YT']>['Player'],
      PlayerState: { ENDED: 0, PLAYING: 1 },
    };

    try {
      const { rerender } = render(
        <VideoPlayer
          videoId="x9wEFMq9hCc"
          startSeconds={1200}
          title="Day 1"
          initiallyExpanded
          showAbLoop
        />,
      );

      const firstIframe = document.querySelector('iframe');
      expect(firstIframe?.getAttribute('src')).toContain('start=1200');

      await React.act(async () => {
        await Promise.resolve();
        capturedEvents?.onReady?.({
          target: { seekTo, playVideo, getCurrentTime: () => 0 },
        });
      });

      expect(seekTo).toHaveBeenCalledWith(1200, true);

      // Rerender with a new timestamp on the same video -> uses seekTo(7800, true) on SAME iframe node
      rerender(
        <VideoPlayer
          videoId="x9wEFMq9hCc"
          startSeconds={7800}
          title="Day 1"
          initiallyExpanded
          showAbLoop
        />,
      );
      expect(document.querySelector('iframe')).toBe(firstIframe);
      expect(seekTo).toHaveBeenCalledWith(7800, true);
      expect(playVideo).toHaveBeenCalled();
    } finally {
      delete window.YT;
    }
  });

  it('awards SOM 2026 Certificate at 12 Convocation Days and upgrades to Full Faculty Honors at 17/17 guides', () => {
    let storeApi!: ReturnType<typeof useStore>;
    const Probe: React.FC = () => {
      storeApi = useStore();
      return null;
    };

    render(
      <StoreProvider>
        <Probe />
      </StoreProvider>,
    );

    let earnedOn12th: ReturnType<typeof storeApi.completeLesson> = [];
    for (const day of SOM_DAYS) {
      React.act(() => {
        earnedOn12th = storeApi.completeLesson(day.lessonId, `Completed Day ${day.day}`);
      });
    }

    expect(earnedOn12th).toHaveLength(1);
    expect(earnedOn12th[0].targetId).toBe('som-2026');
    expect(earnedOn12th[0].lessonsCount).toBe(12);
    expect(earnedOn12th[0].subtitle).toContain('12-Day Seminary Track');

    // Finish the 5 extra Faculty Seminars -> upgrades existing certificate to Full Faculty Honors (17/17)
    for (const lesson of SOM_ALL_LESSONS) {
      if (!storeApi.state.completedLessons.includes(lesson.id)) {
        React.act(() => {
          storeApi.completeLesson(lesson.id, `Completed ${lesson.id}`);
        });
      }
    }

    const somCert = storeApi.state.certificates.find((c) => c.targetId === 'som-2026');
    expect(somCert).toBeDefined();
    expect(somCert!.lessonsCount).toBe(17);
    expect(somCert!.subtitle).toContain('Full Faculty Honors (17/17)');
  });

  it('displays 4 valid featured SOM Study Guides on HomeView and highlights SOM nav tab for ?from=som routes', () => {
    const onOpenLesson = vi.fn();
    render(
      <StoreProvider>
        <HomeView
          onOpenDevotion={vi.fn()}
          onOpenPath={vi.fn()}
          onOpenLesson={onOpenLesson}
          onOpenSom={vi.fn()}
          onOpenCertificate={vi.fn()}
        />
      </StoreProvider>,
    );

    const spotlight = screen.getByLabelText('RCN School of Ministry 2026 Spotlight');
    expect(within(spotlight).getByText('Trends and Threats')).toBeInTheDocument();
    expect(within(spotlight).getByText(/17 Readable Study Guides/i)).toBeInTheDocument();

    fireEvent.click(within(spotlight).getByText('Trends and Threats'));
    expect(onOpenLesson).toHaveBeenCalledWith('som-2026', 'trends-and-threats');

    expect(
      getActiveNavTab({
        name: 'lesson',
        pathId: 'som-2026',
        lessonId: 'som-day-01-consecration',
        step: 'learn',
      }),
    ).toBe('som');
    expect(
      getActiveNavTab({
        name: 'watch',
        videoId: 'x9wEFMq9hCc',
        t: 1200,
        from: 'som',
      }),
    ).toBe('som');
    expect(
      getActiveNavTab({
        name: 'lesson',
        pathId: 'consecrated-life',
        lessonId: 'core-consecrated-life-01',
        step: 'learn',
      }),
    ).toBe('home');
  });
});
