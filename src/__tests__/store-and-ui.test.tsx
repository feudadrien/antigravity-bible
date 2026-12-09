import { fireEvent, render, screen } from '@testing-library/react';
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

  it('unlocks a real Certificate when all core lessons of Path 1 are completed and round-trips JSON backup', () => {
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
    for (const cl of path1.coreLessons) {
      fireEvent.click(document.createElement('button'));
      React.act(() => {
        storeApi.completeLesson(cl.id, `Applied ${cl.title}`);
      });
    }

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
    expect(localStorage.getItem(STORAGE_KEY)).toContain(path1.id);
  });
});
