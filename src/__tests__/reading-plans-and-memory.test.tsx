import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GuidedPrayerStudio } from '../components/GuidedPrayerStudio';
import { ScriptureMemoryDrill } from '../components/ScriptureMemoryDrill';
import { BOOK_BY_SLUG } from '../data/bibleLoader';
import {
  CURATED_MEMORY_PACKS,
  CURATED_READING_PLANS,
  buildCustomReadingPlan,
} from '../data/readingPlans';
import { StoreProvider, useStore } from '../state/store';
import { HomeView } from '../views/HomeView';
import { ReadingPlansView } from '../views/ReadingPlansView';

describe('Reading Plans, Scripture Memory & Guided Prayer Studio', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('validates all 5 curated reading plans against the 66 KJV books, covers all 1,189 chapters in chronological-365, and distributes custom plans cleanly', () => {
    expect(CURATED_READING_PLANS).toHaveLength(5);

    for (const plan of CURATED_READING_PLANS) {
      expect(plan.days.length).toBe(plan.durationDays);
      for (const day of plan.days) {
        expect(day.chapters.length).toBeGreaterThan(0);
        for (const ch of day.chapters) {
          const meta = BOOK_BY_SLUG.get(ch.bookSlug);
          expect(meta, `Unknown bookSlug ${ch.bookSlug} in plan ${plan.id}`).toBeDefined();
          expect(ch.chapter).toBeGreaterThanOrEqual(1);
          expect(ch.chapter).toBeLessThanOrEqual(meta!.chapters);
        }
      }
    }

    const fullBible = CURATED_READING_PLANS.find((p) => p.id === 'chronological-365');
    expect(fullBible).toBeDefined();
    const uniqueChapters = new Set<string>();
    for (const day of fullBible!.days) {
      for (const ch of day.chapters) {
        uniqueChapters.add(`${ch.bookSlug}-${ch.chapter}`);
      }
    }
    expect(uniqueChapters.size).toBe(1189);

    // Custom plan builder distributes all chapters of John (21) + Romans (16) = 37 chapters across 14 days
    const custom = buildCustomReadingPlan(['john', 'romans'], 14, 'John & Romans Focus');
    expect(custom.title).toBe('John & Romans Focus');
    expect(custom.durationDays).toBe(14);
    expect(custom.days).toHaveLength(14);
    expect(custom.isCustom).toBe(true);
    const customChapters = custom.days.flatMap((d) => d.chapters);
    expect(customChapters).toHaveLength(21 + 16);
    expect(customChapters[0]).toMatchObject({ bookSlug: 'john', chapter: 1 });
    expect(customChapters[customChapters.length - 1]).toMatchObject({
      bookSlug: 'romans',
      chapter: 16,
    });
  });

  it('starts a reading plan in ReadingPlansView, marks Day 1 complete, and updates the progress bar', () => {
    render(
      <StoreProvider>
        <ReadingPlansView onOpenBible={vi.fn()} onBackHome={vi.fn()} />
      </StoreProvider>,
    );

    // Start the 14-Day Apostolic Foundations plan
    const startBtn = screen.getByTestId('start-plan-apostolic-foundations-14');
    fireEvent.click(startBtn);

    // Active Plan Hero Card appears with 0% progress
    expect(screen.getByTestId('active-plan-hero')).toBeInTheDocument();
    expect(screen.getByTestId('active-plan-progress-text')).toHaveTextContent(
      '0% complete · 0 of 14 days',
    );

    // Mark Day 1 Complete
    const toggleBtn = screen.getByTestId('toggle-day-complete-btn');
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggleBtn);

    // Progress updates to 1 of 14 days (7%)
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('active-plan-progress-text')).toHaveTextContent(
      '7% complete · 1 of 14 days',
    );
    const progressBar = screen.getByRole('progressbar');
    expect(progressBar).toHaveAttribute('aria-valuenow', '7');
  });

  it('adds a curated Memory Pack in ScriptureMemoryDrill, switches to Stage 2/3 blanks, reveals a word, and awards +10 pts on Mastered', () => {
    let storeSnapshot!: ReturnType<typeof useStore>;
    const Probe: React.FC = () => {
      storeSnapshot = useStore();
      return <ScriptureMemoryDrill onOpenBible={vi.fn()} />;
    };

    render(
      <StoreProvider>
        <Probe />
      </StoreProvider>,
    );

    const firstPack = CURATED_MEMORY_PACKS[0];
    expect(firstPack).toBeDefined();

    // Add first curated memory pack
    fireEvent.click(screen.getByTestId(`add-memory-pack-${firstPack.id}`));
    expect(screen.getByTestId('memory-drill-card')).toBeInTheDocument();
    expect(storeSnapshot.state.memoryVerses.length).toBe(firstPack.verses.length);

    // Switch to Stage 2 (Key-Word Blanks)
    fireEvent.click(screen.getByTestId('memory-stage-btn-2'));
    const stage2Blanks = screen.getAllByTestId(/^memory-blank-/);
    expect(stage2Blanks.length).toBeGreaterThan(0);

    // Click a blank pill to reveal the word
    expect(stage2Blanks[0]).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(stage2Blanks[0]);
    expect(stage2Blanks[0]).toHaveAttribute('aria-pressed', 'true');

    // Switch to Stage 3 (First-Letter Recall) — more blanks than stage 2
    fireEvent.click(screen.getByTestId('memory-stage-btn-3'));
    const stage3Blanks = screen.getAllByTestId(/^memory-blank-/);
    expect(stage3Blanks.length).toBeGreaterThanOrEqual(stage2Blanks.length);

    // Click Mastered (+10 pts)
    const pointsBefore = storeSnapshot.state.points;
    fireEvent.click(screen.getByTestId('memory-mastered-btn'));
    expect(storeSnapshot.state.points).toBe(pointsBefore + 10);
    const masteredCard = storeSnapshot.state.memoryVerses.find(
      (v) => v.id === firstPack.verses[0].id,
    );
    expect(masteredCard?.masteredCount).toBe(1);
    expect(screen.getByTestId('memory-mastered-badge')).toHaveTextContent('Mastered 1×');
  });

  it('selects timer presets in GuidedPrayerStudio and saves a prayer reflection to Study Journal (+10 pts)', () => {
    let storeSnapshot!: ReturnType<typeof useStore>;
    const Probe: React.FC = () => {
      storeSnapshot = useStore();
      return <GuidedPrayerStudio />;
    };

    render(
      <StoreProvider>
        <Probe />
      </StoreProvider>,
    );

    // Default is 10:00; select 15m preset
    expect(screen.getByTestId('prayer-timer-display')).toHaveTextContent('10:00');
    fireEvent.click(screen.getByTestId('prayer-preset-15m'));
    expect(screen.getByTestId('prayer-timer-display')).toHaveTextContent('15:00');
    expect(screen.getByTestId('prayer-preset-15m')).toHaveAttribute('aria-pressed', 'true');

    // Enter reflection and complete session
    const reflectionInput = screen.getByLabelText('Prayer reflection');
    fireEvent.change(reflectionInput, {
      target: { value: 'Lord, establish my heart in Your Word today.' },
    });

    const pointsBefore = storeSnapshot.state.points;
    fireEvent.click(screen.getByTestId('prayer-complete-btn'));

    expect(storeSnapshot.state.points).toBe(pointsBefore + 10);
    expect(storeSnapshot.state.prayerSessionsCount).toBe(1);
    expect(
      storeSnapshot.state.journalEntries.some(
        (e) =>
          e.title.startsWith('Prayer Reflection · ') &&
          e.body.includes('Lord, establish my heart in Your Word today.'),
      ),
    ).toBe(true);
  });

  it('wires HomeView Daily Practice strip buttons to onOpenPlans tabs', () => {
    const onOpenPlans = vi.fn();
    render(
      <StoreProvider>
        <HomeView
          onOpenDevotion={vi.fn()}
          onOpenPath={vi.fn()}
          onOpenLesson={vi.fn()}
          onOpenSom={vi.fn()}
          onOpenCertificate={vi.fn()}
          onOpenPlans={onOpenPlans}
        />
      </StoreProvider>,
    );

    expect(screen.getByTestId('home-daily-practice-card')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('home-open-plans-btn'));
    expect(onOpenPlans).toHaveBeenCalledWith('plans');

    fireEvent.click(screen.getByTestId('home-open-memory-btn'));
    expect(onOpenPlans).toHaveBeenCalledWith('memory');

    fireEvent.click(screen.getByTestId('home-open-prayer-btn'));
    expect(onOpenPlans).toHaveBeenCalledWith('prayer');
  });
});
