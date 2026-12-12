import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CORE_LESSONS,
  LESSON_MAP,
  SOM_ALL_LESSONS,
  SOM_DAY_LESSONS,
  SOM_DAYS,
  SOM_MODULES,
  SOM_PHASES,
} from '../data';
import { getActiveNavTab } from '../router/router';
import { StoreProvider, useStore } from '../state/store';
import { HomeView } from '../views/HomeView';
import { LessonView } from '../views/LessonView';
import { SchoolOfMinistryView } from '../views/SchoolOfMinistryView';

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
    }

    for (const mod of SOM_MODULES) {
      const lesson = LESSON_MAP.get(mod.lessonId);
      expect(lesson, `Module ${mod.id} missing lesson ${mod.lessonId}`).toBeDefined();
      expect(lesson!.pathId).toBe('som-2026');
      expect(lesson!.learnSections.length).toBeGreaterThanOrEqual(4);
      expect(lesson!.quiz.length).toBeGreaterThanOrEqual(3);
      expect(lesson!.takeaways?.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('renders reading-first cards in SchoolOfMinistryView with collapsed Source Broadcasts, working faculty filter, and mode tabs', () => {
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

    // Reset filter and switch to Faculty Seminars tab -> includes Christian Apologetics & Personal Deliverance
    fireEvent.click(screen.getByRole('button', { name: 'All Faculty' }));
    fireEvent.click(screen.getByTestId('som-tab-seminars'));
    expect(screen.getByTestId('som-read-seminar-som-christian-apologetics')).toBeInTheDocument();
    expect(screen.getByTestId('som-read-seminar-som-personal-deliverance')).toBeInTheDocument();

    // Switch to Broadcast Archive tab -> raw recordings remain accessible
    fireEvent.click(screen.getByTestId('som-tab-archive'));
    expect(screen.getByRole('heading', { name: /Convocation Broadcast Archive/i })).toBeInTheDocument();
  });

  it('renders full SOM Syllabus Sidebar in LessonView, collapses video clips by default, and toggles Ministerial Field Checklist items', () => {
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

    // Source video clips are collapsed by default on SOM lessons
    const clipToggle = screen.getByTestId('lesson-clip-toggle-0');
    expect(clipToggle).toHaveTextContent(/Watch source clip/i);
    expect(screen.queryByText(/Hide source clip/i)).toBeNull();

    // Clicking the pill expands the VideoPlayer wrapper and reveals "Hide source clip"
    fireEvent.click(clipToggle);
    expect(screen.getByText(/Hide source clip/i)).toBeInTheDocument();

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

  it('displays 4 valid featured SOM Study Guides on HomeView (fixing the trends-threats typo)', () => {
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
        name: 'lesson',
        pathId: 'consecrated-life',
        lessonId: 'core-consecrated-life-01',
        step: 'learn',
      }),
    ).toBe('home');
  });
});
