import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LEARNING_PATHS } from '../data';
import { DEFAULT_STATE, STORAGE_KEY, StoreProvider, migrateState, useStore } from '../state/store';
import { HomeView } from '../views/HomeView';
import { PathDetailView } from '../views/PathDetailView';

describe('Store, Guided Locks Consistency & Certificates', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('migrates legacy color highlights (gold/sage/clay/slate) to semantic categories', () => {
    const migrated = migrateState({
      points: 80,
      bibleHighlights: {
        'john-15:1': 'gold',
        'john-16:7': 'sage',
        'obadiah-1:17': 'clay',
        'romans-12:1': 'slate',
      },
    });
    expect(migrated.points).toBe(80);
    expect(migrated.bibleHighlights).toEqual({
      'john-15:1': 'promises',
      'john-16:7': 'life',
      'obadiah-1:17': 'warning',
      'romans-12:1': 'study',
    });
  });

  it('keeps Guided Locks Off synchronized between HomeView and PathDetailView (fixing desync bug)', () => {
    const Harness: React.FC = () => {
      const [view, setView] = React.useState<'home' | 'path'>('home');
      return view === 'home' ? (
        <HomeView
          onOpenDevotion={vi.fn()}
          onOpenPath={() => setView('path')}
          onOpenLesson={vi.fn()}
          onOpenSom={vi.fn()}
          onOpenCertificate={vi.fn()}
        />
      ) : (
        <PathDetailView
          pathId="anointing-and-power"
          onBackHome={() => setView('home')}
          onOpenPath={vi.fn()}
          onOpenLesson={vi.fn()}
          onOpenWatch={vi.fn()}
          onOpenCertificate={vi.fn()}
        />
      );
    };

    render(
      <StoreProvider>
        <Harness />
      </StoreProvider>,
    );

    // Toggle Guided Locks to Off on HomeView
    const locksBtn = screen.getByRole('button', { name: /Guided Locks: On/i });
    fireEvent.click(locksBtn);
    expect(screen.getByRole('button', { name: /Guided Locks: Off/i })).toBeInTheDocument();

    // Verify singular pluralization ("1 prerequisite") & navigate to Path 8
    const startBtns = screen.getAllByRole('button', { name: /Start path →/i });
    expect(startBtns.length).toBeGreaterThanOrEqual(8);
    // Path 8 is index 7 in LEARNING_PATHS
    fireEvent.click(startBtns[7]);

    // Inside PathDetailView, Path 8 must now be UNLOCKED (Start Core Lesson 01 visible, NO Locked message)
    expect(screen.queryByText(/Locked · Prerequisite Guided Order/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start Core Lesson 01/i })).toBeInTheDocument();
  });

  it('unlocks a real Certificate when all core lessons of Path 1 are completed and round-trips JSON backup', async () => {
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

    const path1 = LEARNING_PATHS[0];
    let lastEarned: ReturnType<typeof storeApi.completeLesson> = [];
    for (const cl of path1.coreLessons) {
      fireEvent.click(document.createElement('button'));
      React.act(() => {
        lastEarned = storeApi.completeLesson(cl.id, `Applied ${cl.title}`);
      });
    }

    // Regression: completeLesson() returns newlyEarned certificates synchronously under React 19
    expect(lastEarned).toHaveLength(1);
    expect(lastEarned[0].targetId).toBe(path1.id);

    expect(storeApi.state.certificates).toHaveLength(1);
    expect(storeApi.state.certificates[0].targetId).toBe(path1.id);
    expect(storeApi.state.points).toBe(250);

    const backup = storeApi.exportJsonBackup();
    React.act(() => {
      storeApi.resetProgress();
    });
    expect(storeApi.state).toEqual(DEFAULT_STATE);

    React.act(() => {
      expect(storeApi.importJsonBackup(backup)).toBe(true);
    });
    expect(storeApi.state.certificates).toHaveLength(1);
    await waitFor(() => {
      expect(localStorage.getItem(STORAGE_KEY)).toContain(path1.id);
    });
  });

  it('does not award points or mark devotion complete on draft save, then awards +15 pts when marked complete', () => {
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

    const iso = '2026-12-11';
    React.act(() => {
      storeApi.saveDevotionReflection(iso, 'Walking in the Spirit', 'Work-in-progress draft', false);
    });

    expect(storeApi.state.points).toBe(0);
    expect(storeApi.state.completedDevotions[iso]?.completed).toBe(false);
    expect(storeApi.state.completedDevotions[iso]?.reflection).toBe('Work-in-progress draft');

    React.act(() => {
      storeApi.saveDevotionReflection(iso, 'Walking in the Spirit', 'Final prayer & reflection', true);
    });

    expect(storeApi.state.points).toBe(15);
    expect(storeApi.state.completedDevotions[iso]?.completed).toBe(true);
    expect(storeApi.state.completedDevotions[iso]?.reflection).toBe('Final prayer & reflection');
  });

  it('strips bibleBrainApiKey in exportJsonBackup() and rejects non-object JSON arrays in importJsonBackup("[]") without wiping state', () => {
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

    React.act(() => {
      storeApi.setAudioPreferences({ bibleBrainApiKey: 'secret-bb-key-999' });
      storeApi.saveDevotionReflection('2026-12-11', 'Daily Word', 'Completed reflection', true);
    });
    expect(storeApi.state.audioPreferences.bibleBrainApiKey).toBe('secret-bb-key-999');
    expect(storeApi.state.points).toBe(15);

    const exported = storeApi.exportJsonBackup();
    expect(exported).not.toContain('secret-bb-key-999');
    const parsed = JSON.parse(exported) as typeof DEFAULT_STATE;
    expect(parsed.audioPreferences.bibleBrainApiKey).toBe('');

    let importResult = true;
    React.act(() => {
      importResult = storeApi.importJsonBackup('[]');
    });
    expect(importResult).toBe(false);
    expect(storeApi.state.points).toBe(15);
    expect(storeApi.state.audioPreferences.bibleBrainApiKey).toBe('secret-bb-key-999');
  });
});
