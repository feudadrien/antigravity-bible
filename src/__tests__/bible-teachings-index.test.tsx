import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BIBLE_TEACHINGS_MAP,
  getChapterRangePills,
  getPassagesForVerse,
  getTaughtChaptersMap,
  isVerseTaughtInMap,
} from '../data';
import { parseAllScriptureRefs } from '../data/bibleLoader';
import type { BibleBookData, BibleTeachingsIndexFile } from '../data/types';
import { searchExploreCorpus } from '../services/searchClient';
import { StoreProvider } from '../state/store';
import { BibleView } from '../views/BibleView';

const COMPILED_INDEX = JSON.parse(
  fs.readFileSync(
    path.join(process.cwd(), 'public', 'data', 'bible', 'teachings-index.json'),
    'utf8',
  ),
) as BibleTeachingsIndexFile;

const EPHESIANS_BOOK = JSON.parse(
  fs.readFileSync(
    path.join(process.cwd(), 'public', 'data', 'bible', 'books', 'ephesians.json'),
    'utf8',
  ),
) as BibleBookData;

const ROMANS_BOOK = JSON.parse(
  fs.readFileSync(
    path.join(process.cwd(), 'public', 'data', 'bible', 'books', 'romans.json'),
    'utf8',
  ),
) as BibleBookData;

describe('Compiled Study Bible Teachings Index & Range UX', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('parses semicolon lists, comma verse lists, multi-verse ranges, whole chapters, and single-chapter books', () => {
    const multi = parseAllScriptureRefs('Rom 3:24; Eph 2:8-9');
    expect(multi).toHaveLength(2);
    expect(multi[0]).toMatchObject({ bookSlug: 'romans', chapter: 3, verseStart: 24, verseEnd: 24 });
    expect(multi[1]).toMatchObject({ bookSlug: 'ephesians', chapter: 2, verseStart: 8, verseEnd: 9 });

    const comma = parseAllScriptureRefs('Genesis 1:1, 26–27');
    expect(comma).toHaveLength(2);
    expect(comma[0]).toMatchObject({ bookSlug: 'genesis', chapter: 1, verseStart: 1, verseEnd: 1 });
    expect(comma[1]).toMatchObject({ bookSlug: 'genesis', chapter: 1, verseStart: 26, verseEnd: 27 });

    const wholeCh = parseAllScriptureRefs('Ezek 8; 1 Tim 3');
    expect(wholeCh).toHaveLength(2);
    expect(wholeCh[0]).toMatchObject({ bookSlug: 'ezekiel', chapter: 8, verseStart: null, verseEnd: null });
    expect(wholeCh[1]).toMatchObject({ bookSlug: '1-timothy', chapter: 3, verseStart: null, verseEnd: null });

    const singleCh = parseAllScriptureRefs('Obadiah 17; Jude 20');
    expect(singleCh).toHaveLength(2);
    expect(singleCh[0]).toMatchObject({ bookSlug: 'obadiah', chapter: 1, verseStart: 17, verseEnd: 17 });
    expect(singleCh[1]).toMatchObject({ bookSlug: 'jude', chapter: 1, verseStart: 20, verseEnd: 20 });
  });

  it('surpasses original site coverage across books, chapters, distinct verses, and Apostle Arome Osayi entries', () => {
    expect(BIBLE_TEACHINGS_MAP.stats.books).toBeGreaterThanOrEqual(48);
    expect(BIBLE_TEACHINGS_MAP.stats.chapters).toBeGreaterThanOrEqual(230);
    expect(BIBLE_TEACHINGS_MAP.stats.distinctVerses).toBeGreaterThanOrEqual(700);
    expect(BIBLE_TEACHINGS_MAP.stats.rangePassages).toBeGreaterThanOrEqual(200);
    expect(BIBLE_TEACHINGS_MAP.stats.wholeChapterPassages).toBeGreaterThanOrEqual(1);
    expect(BIBLE_TEACHINGS_MAP.stats.byTeacher['Arome Osayi']).toBeGreaterThanOrEqual(300);

    const taughtMap = getTaughtChaptersMap();
    expect(taughtMap.size).toBe(BIBLE_TEACHINGS_MAP.stats.books);
    expect((taughtMap.get('psalms') || []).length).toBeGreaterThanOrEqual(18);
    expect((taughtMap.get('romans') || []).length).toBeGreaterThanOrEqual(10);
  });

  it('matches every verse within a multi-verse range (e.g. Ephesians 2:8 and 2:9) and whole-chapter notes (Ezekiel 8)', () => {
    expect(isVerseTaughtInMap('ephesians-2', 8)).toBe(true);
    expect(isVerseTaughtInMap('ephesians-2', 9)).toBe(true);

    const eph2 = COMPILED_INDEX.chapters['ephesians-2'];
    const v9Passages = getPassagesForVerse(eph2, 9);
    expect(v9Passages.length).toBeGreaterThan(0);
    expect(v9Passages.some((p) => p.label === '2:8-9' && p.teacher === 'Arome Osayi')).toBe(true);

    const ezek8 = COMPILED_INDEX.chapters['ezekiel-8'];
    const pills = getChapterRangePills(ezek8);
    expect(pills[0].isWholeChapter).toBe(true);
    expect(pills[0].label).toBe('Whole chapter');

    const v1Passages = getPassagesForVerse(ezek8, 1);
    expect(v1Passages.some((p) => p.verseStart === null)).toBe(true);
  });

  it('searches compiled passages in Explore including Apostle Arome Osayi and range matches', () => {
    const res = searchExploreCorpus('Ephesians 2:9', 'Arome Osayi', COMPILED_INDEX);
    expect(res.bibleMatches.length).toBeGreaterThan(0);
    expect(res.bibleMatches[0].ref).toBe('Ephesians 2:8-9');
    expect(res.bibleMatches[0].entry.teacher).toBe('Arome Osayi');
    expect(res.bibleMatches[0].entry.sourceKind).toBe('core-lesson');
  });

  it('renders range pills, Apostle Arome Osayi Core Track attribution, and collapsible companion clip toggle in BibleView', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('teachings-index.json')) {
        return Promise.resolve(new Response(JSON.stringify(COMPILED_INDEX), { status: 200 }));
      }
      if (url.includes('books/ephesians.json')) {
        return Promise.resolve(new Response(JSON.stringify(EPHESIANS_BOOK), { status: 200 }));
      }
      if (url.includes('books/romans.json')) {
        return Promise.resolve(new Response(JSON.stringify(ROMANS_BOOK), { status: 200 }));
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });

    const onOpenLesson = vi.fn();
    render(
      <StoreProvider>
        <BibleView
          bookSlug="ephesians"
          chapter={2}
          selectedVerse={9}
          onNavigateBible={vi.fn()}
          onOpenLesson={onOpenLesson}
          onAskPrompt={vi.fn()}
          onDockVideo={vi.fn()}
          onOpenWatch={vi.fn()}
        />
      </StoreProvider>,
    );

    // Wait for Ephesians 2:8-9 range pill and Core Track teaching card
    await waitFor(() => {
      expect(screen.getAllByText('2:8-9').length).toBeGreaterThanOrEqual(2);
    });
    expect(screen.getByText(/Core Track · Apostle Arome Osayi/i)).toBeInTheDocument();

    // Primary Open Core Lesson CTA works
    const openCoreBtn = screen.getByRole('button', { name: /Open Core Lesson/i });
    fireEvent.click(openCoreBtn);
    expect(onOpenLesson).toHaveBeenCalledWith('consecrated-life', 'core-consecrated-life-01');

    // Companion video clip starts collapsed and expands on demand
    expect(screen.queryByText(/Full companion message/i)).not.toBeInTheDocument();
    const companionToggle = screen.getByRole('button', { name: /Watch companion clip/i });
    fireEvent.click(companionToggle);
    expect(screen.getByText(/Full companion message/i)).toBeInTheDocument();
  });

  it('renders teacher filter chips and top-3 pagination on heavily taught verses (Romans 12:1)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('teachings-index.json')) {
        return Promise.resolve(new Response(JSON.stringify(COMPILED_INDEX), { status: 200 }));
      }
      if (url.includes('books/romans.json')) {
        return Promise.resolve(new Response(JSON.stringify(ROMANS_BOOK), { status: 200 }));
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });

    render(
      <StoreProvider>
        <BibleView
          bookSlug="romans"
          chapter={12}
          selectedVerse={1}
          onNavigateBible={vi.fn()}
          onOpenLesson={vi.fn()}
          onAskPrompt={vi.fn()}
          onDockVideo={vi.fn()}
          onOpenWatch={vi.fn()}
        />
      </StoreProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Show \d+ more teachings/i })).toBeInTheDocument();
    });

    // Speaker filter bar should include Arome Osayi and Gideon Odoma
    const aromeFilterBtn = screen.getByRole('button', { name: /Arome Osayi \(\d+\)/i });
    fireEvent.click(aromeFilterBtn);
    expect(screen.getAllByText(/Core Track · Apostle Arome Osayi/i).length).toBeGreaterThan(0);
  });
});
