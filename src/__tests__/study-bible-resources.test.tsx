import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StudyResourceModal } from '../components/StudyResourceModal';
import { StudyResourcesDrawer } from '../components/StudyResourcesDrawer';
import { CURATED_STUDY_RESOURCES } from '../data/curatedStudyResources';
import {
  BIBLE_RESOURCES_MAP,
  buildDynamicBookTimelineResource,
  buildDynamicChapterMapResource,
  getCuratedResourcesForChapter,
  getCuratedResourcesForVerse,
  getPlacesForChapter,
  getVerseVisualBadges,
} from '../data/resourcesLoader';
import type {
  BibleGeoIndexFile,
  BiblePeopleIndexFile,
  BibleTimelineIndexFile,
  BiblicalPersonProfile,
} from '../data/types';
import { StoreProvider } from '../state/store';
import { BibleView } from '../views/BibleView';

const PUBLIC_BIBLE_DIR = path.resolve(process.cwd(), 'public', 'data', 'bible');
const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

function readPublicJson<T>(relPath: string): T {
  return JSON.parse(fs.readFileSync(path.join(PUBLIC_BIBLE_DIR, relPath), 'utf8')) as T;
}

const SAMPLE_PEOPLE_INDEX: BiblePeopleIndexFile = {
  version: 1,
  hash: 'test-people',
  stats: { people: 3, books: 2, chapters: 2, verses: 3 },
  order: ['aaron', 'amram', 'moses'],
  people: {
    aaron: {
      id: 'aaron',
      name: 'Aaron',
      title: 'First High Priest of Israel',
      gender: 'Male',
      era: 'Exodus & Wilderness',
      birthYear: '1529 BC',
      deathYear: '1406 BC',
      bio: 'Elder brother of Moses and Israel’s first high priest (see Exodus 4:14 and Exodus 28:1).',
      anchorChapterId: 'exodus-4',
      anchorVerse: 14,
      anchorRef: 'Exodus 4:14',
      keyRefs: ['Exodus 4:14', 'Exodus 28:1'],
      verseCount: 319,
      fatherId: 'amram',
      childIds: [],
      spouseIds: [],
    },
    amram: {
      id: 'amram',
      name: 'Amram',
      gender: 'Male',
      era: 'Israel in Egypt',
      bio: 'Son of Kohath and father of Miriam, Aaron, and Moses (Exodus 6:20).',
      anchorChapterId: 'exodus-6',
      anchorVerse: 20,
      anchorRef: 'Exodus 6:20',
      keyRefs: ['Exodus 6:20'],
      verseCount: 12,
      childIds: ['aaron', 'moses'],
      spouseIds: [],
    },
    moses: {
      id: 'moses',
      name: 'Moses',
      title: 'Prophet & Lawgiver',
      gender: 'Male',
      era: 'Exodus & Wilderness',
      bio: 'Delivered Israel out of Egypt and received the law at Mount Sinai (Exodus 3:10).',
      anchorChapterId: 'exodus-2',
      anchorVerse: 10,
      anchorRef: 'Exodus 2:10',
      keyRefs: ['Exodus 2:10', 'Exodus 25:1'],
      verseCount: 800,
      fatherId: 'amram',
      childIds: [],
      spouseIds: [],
    },
  },
  byChapter: { 'exodus-25': ['moses'], 'exodus-4': ['aaron', 'moses'] },
  byVerse: { 'exodus-25:1': ['moses'], 'exodus-25:23': ['moses'] },
};

const SAMPLE_GEO_INDEX: BibleGeoIndexFile = {
  version: 1,
  hash: 'test-geo',
  stats: { places: 2, books: 2, chapters: 2, verses: 2 },
  places: {
    bethlehem: {
      id: 'bethlehem',
      name: 'Bethlehem',
      type: 'settlement',
      lat: 31.7049,
      lon: 35.2038,
      modernName: 'Beit Lahm',
      confidence: 'high',
      verseCount: 41,
      sampleRefs: ['Matthew 2:1', 'Micah 5:2'],
    },
    jerusalem: {
      id: 'jerusalem',
      name: 'Jerusalem',
      type: 'settlement',
      lat: 31.7767,
      lon: 35.2345,
      modernName: 'Jerusalem',
      confidence: 'high',
      verseCount: 760,
      sampleRefs: ['Matthew 2:1', '1 Kings 6:1'],
    },
  },
  byChapter: { 'matthew-2': ['bethlehem', 'jerusalem'], '1-kings-6': ['jerusalem'] },
  byVerse: { 'matthew-2:1': ['bethlehem', 'jerusalem'] },
};

const SAMPLE_TIMELINE_INDEX: BibleTimelineIndexFile = {
  version: 1,
  hash: 'test-timeline',
  stats: { events: 2, books: 2, chapters: 2 },
  events: [
    {
      id: 'ev-sinai',
      title: 'Tabernacle Instructions Given at Sinai',
      year: -1445,
      yearLabel: '1445 BC',
      era: 'Exodus & Wilderness',
      anchorRef: 'Exodus 25:1',
      anchorChapterId: 'exodus-25',
      anchorVerse: 1,
      chapters: ['exodus-25'],
      refs: ['Exodus 25:1', 'Exodus 25:23'],
    },
    {
      id: 'ev-zech',
      title: 'Zechariah Calls Israel to Return',
      year: -520,
      yearLabel: '520 BC',
      era: 'Return from Exile',
      anchorRef: 'Zechariah 1:1',
      anchorChapterId: 'zechariah-1',
      anchorVerse: 1,
      chapters: ['zechariah-1'],
      refs: ['Zechariah 1:1', 'Zechariah 1:3'],
    },
  ],
  byBook: { exodus: ['ev-sinai'], zechariah: ['ev-zech'] },
  byChapter: { 'exodus-25': ['ev-sinai'], 'zechariah-1': ['ev-zech'] },
};

describe('Study Bible Visual Reference Resources (Illustrations, Maps, Diagrams, Charts & Profiles)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('verifies compiled 66-book open-licensed offline bundles and all 12 curated WebP study plates exist', () => {
    const geo = readPublicJson<BibleGeoIndexFile>('geo-index.json');
    const people = readPublicJson<BiblePeopleIndexFile>('people-index.json');
    const timeline = readPublicJson<BibleTimelineIndexFile>('timeline-index.json');

    expect(Object.keys(geo.places).length).toBeGreaterThanOrEqual(1200);
    expect(Object.keys(people.people).length).toBeGreaterThanOrEqual(3000);
    expect(people.stats.books).toBe(66);
    expect(timeline.events.length).toBeGreaterThanOrEqual(450);

    expect(BIBLE_RESOURCES_MAP.stats.places).toBe(Object.keys(geo.places).length);
    expect(BIBLE_RESOURCES_MAP.stats.people).toBe(Object.keys(people.people).length);
    expect(BIBLE_RESOURCES_MAP.stats.events).toBe(timeline.events.length);

    expect(CURATED_STUDY_RESOURCES).toHaveLength(40);
    const illustrations = CURATED_STUDY_RESOURCES.filter((r) => r.category === 'illustration');
    expect(illustrations).toHaveLength(12);
    for (const plate of illustrations) {
      expect(plate.imageSrc).toBeTruthy();
      const cleanRel = plate.imageSrc!.split('?')[0].replace(/^\//, '');
      const absPath = path.join(PUBLIC_DIR, cleanRel);
      expect(fs.existsSync(absPath)).toBe(true);
      expect(fs.statSync(absPath).size).toBeGreaterThan(4096);
      const header = fs.readFileSync(absPath).subarray(0, 12).toString('ascii');
      expect(header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP').toBe(true);
    }

    const upgradedIds = [
      'illus-ancient-scroll',
      'illus-altar-of-burnt-offering',
      'illus-olive-press',
      'illus-high-priest-garments',
      'illus-stone-jars-lamp',
      'illus-ark-of-the-covenant',
    ];
    for (const id of upgradedIds) {
      const plate = illustrations.find((r) => r.id === id);
      expect(plate?.imageSrc).toMatch(/\?v=2$/);
    }
  });

  it('resolves exact verse-anchored Study Bible visuals for Exodus 25:23, Matthew 2:1, 1 Kings 6:1 & Zechariah 1:3', () => {
    const ex2523 = getCuratedResourcesForVerse('exodus-25', 23);
    expect(ex2523.some((r) => r.id === 'illus-table-bread-of-presence')).toBe(true);
    const ex258 = getCuratedResourcesForVerse('exodus-25', 8);
    expect(ex258.some((r) => r.id === 'diag-tabernacle-plan')).toBe(true);

    const matt21 = getCuratedResourcesForVerse('matthew-2', 1);
    expect(matt21.some((r) => r.id === 'map-setting-of-matthew')).toBe(true);

    const kings61 = getCuratedResourcesForVerse('1-kings-6', 1);
    expect(kings61.some((r) => r.id === 'diag-solomon-temple')).toBe(true);
    expect(kings61.some((r) => r.id === 'map-jerusalem-solomon')).toBe(true);

    const zech13 = getCuratedResourcesForChapter('zechariah-1');
    expect(zech13.some((r) => r.id === 'chart-timeline-zechariah')).toBe(true);
    expect(zech13.some((r) => r.id === 'map-near-east-zechariah')).toBe(true);

    const badges = getVerseVisualBadges('exodus-25', 23, SAMPLE_GEO_INDEX, SAMPLE_PEOPLE_INDEX);
    expect(badges.hasIllustration).toBe(true);
    expect(badges.peopleCount).toBe(1);
  });

  it('synthesizes dynamic chapter atlas maps and book timelines for any chapter with geocoded places or events', () => {
    const places = getPlacesForChapter('matthew-2', SAMPLE_GEO_INDEX);
    const dynMap = buildDynamicChapterMapResource('matthew-2', 'Matthew', 2, places, places);
    expect(dynMap).not.toBeNull();
    expect(dynMap?.category).toBe('map');
    expect(dynMap?.title).toBe('Biblical Geography of Matthew 2');
    expect(dynMap?.mapConfig?.featuredPlaceNames).toEqual(['Bethlehem', 'Jerusalem']);

    const dynTimeline = buildDynamicBookTimelineResource(
      'zechariah',
      'Zechariah',
      'zechariah-1',
      SAMPLE_TIMELINE_INDEX.events.filter((e) => e.id === 'ev-zech'),
    );
    expect(dynTimeline).not.toBeNull();
    expect(dynTimeline?.category).toBe('chart');
    expect(dynTimeline?.chartRows?.[0]?.badge).toBe('This Chapter');
  });

  it('supports StudyResourcesDrawer category browsing, current-chapter pinning, search, and Profiles A–Z filter', async () => {
    const onSelect = vi.fn();
    render(
      <StudyResourcesDrawer
        open={true}
        currentBookSlug="zechariah"
        currentBookName="Zechariah"
        currentChapter={1}
        chapterPlaces={[]}
        versePlaces={[]}
        chapterPeople={[SAMPLE_PEOPLE_INDEX.people.aaron]}
        bookEvents={[SAMPLE_TIMELINE_INDEX.events[1]]}
        geoIndex={SAMPLE_GEO_INDEX}
        peopleIndex={SAMPLE_PEOPLE_INDEX}
        timelineIndex={SAMPLE_TIMELINE_INDEX}
        onSelectResource={onSelect}
        onClose={vi.fn()}
      />,
    );

    // Pinned Zechariah 1 box + 5 top-level categories
    expect(screen.getByText(/Relevant to Zechariah 1/i)).toBeTruthy();
    expect(screen.getByText(/Timeline for Zechariah/i)).toBeTruthy();
    expect(screen.getByText('Illustrations')).toBeTruthy();
    expect(screen.getByText('Maps')).toBeTruthy();
    expect(screen.getByText('Diagrams')).toBeTruthy();
    expect(screen.getByText('Charts & Timelines')).toBeTruthy();
    expect(screen.getByText('Profiles')).toBeTruthy();

    // Open Profiles A–Z directory and filter by letter 'M'
    fireEvent.click(screen.getByRole('button', { name: /Profiles/i }));
    expect(screen.getAllByText('Aaron').length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole('button', { name: /^M$/ }));
    expect(screen.getByText('Moses')).toBeTruthy();
    expect(screen.queryByText('Aaron')).toBeNull();

    // Global search across curated plates & profiles (debounced)
    const searchInput = screen.getByLabelText('Search study resources');
    fireEvent.change(searchInput, { target: { value: 'Bread of the Presence' } });
    const resultBtn = await screen.findByRole('button', {
      name: /The Table for the Bread of the Presence/i,
    });
    fireEvent.click(resultBtn);
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'curated',
        resource: expect.objectContaining({ id: 'illus-table-bread-of-presence' }),
      }),
      true,
    );
  });

  it('renders StudyResourceModal interactive viewers for Illustration, Map, Diagram, Chart, and Profile', () => {
    const onOpenScripture = vi.fn();
    const onSelectPerson = vi.fn();
    const onNavigateBible = vi.fn();

    const tableRes = CURATED_STUDY_RESOURCES.find((r) => r.id === 'illus-table-bread-of-presence')!;
    const mattMapRes = CURATED_STUDY_RESOURCES.find((r) => r.id === 'map-setting-of-matthew')!;
    const solomonDiagRes = CURATED_STUDY_RESOURCES.find((r) => r.id === 'diag-solomon-temple')!;
    const feastsChartRes = CURATED_STUDY_RESOURCES.find((r) => r.id === 'chart-seven-feasts')!;

    // 1. Museum Illustration Plate
    const { rerender } = render(
      <StoreProvider>
        <StudyResourceModal
          item={{ kind: 'curated', resource: tableRes }}
          peopleIndex={SAMPLE_PEOPLE_INDEX}
          onClose={vi.fn()}
          onSelectPerson={onSelectPerson}
          onOpenScripture={onOpenScripture}
          onNavigateBible={onNavigateBible}
        />
      </StoreProvider>,
    );
    expect(screen.getByTestId('study-illustration-plate')).toBeTruthy();
    expect(screen.getByText('100%')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Zoom in illustration'));
    expect(screen.getByText('125%')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Save to Journal/i }));
    expect(screen.getByRole('button', { name: /Saved/i })).toBeTruthy();

    // 2. Interactive StudyAtlasMap
    rerender(
      <StoreProvider>
        <StudyResourceModal
          item={{ kind: 'curated', resource: mattMapRes }}
          chapterPlaces={Object.values(SAMPLE_GEO_INDEX.places)}
          versePlaceIds={new Set(['bethlehem'])}
          peopleIndex={SAMPLE_PEOPLE_INDEX}
          onClose={vi.fn()}
          onSelectPerson={onSelectPerson}
          onOpenScripture={onOpenScripture}
          onNavigateBible={onNavigateBible}
        />
      </StoreProvider>,
    );
    expect(screen.getByTestId('study-atlas-map')).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Bethlehem/i));
    expect(screen.getByText(/Birthplace of Jesus/i)).toBeTruthy();

    // 3. Interactive StudyDiagramViewer (Solomon's Temple hotspots)
    rerender(
      <StoreProvider>
        <StudyResourceModal
          item={{ kind: 'curated', resource: solomonDiagRes }}
          peopleIndex={SAMPLE_PEOPLE_INDEX}
          onClose={vi.fn()}
          onSelectPerson={onSelectPerson}
          onOpenScripture={onOpenScripture}
          onNavigateBible={onNavigateBible}
        />
      </StoreProvider>,
    );
    expect(screen.getByTestId('study-diagram-viewer')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('1. Bronze Sea & 10 Lavers'));
    expect(screen.getByRole('button', { name: '1 Kings 7:23-26' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '1 Kings 7:23-26' }));
    expect(onOpenScripture).toHaveBeenCalledWith('1 Kings 7:23-26');

    // 4. StudyChartViewer (table layout)
    rerender(
      <StoreProvider>
        <StudyResourceModal
          item={{ kind: 'curated', resource: feastsChartRes }}
          peopleIndex={SAMPLE_PEOPLE_INDEX}
          onClose={vi.fn()}
          onSelectPerson={onSelectPerson}
          onOpenScripture={onOpenScripture}
          onNavigateBible={onNavigateBible}
        />
      </StoreProvider>,
    );
    expect(screen.getByTestId('study-chart-table')).toBeTruthy();
    expect(screen.getByText(/Passover \(Pesach\)/i)).toBeTruthy();

    // 5. StudyProfileViewer (Aaron with lineage click to Amram)
    const aaron: BiblicalPersonProfile = SAMPLE_PEOPLE_INDEX.people.aaron;
    rerender(
      <StoreProvider>
        <StudyResourceModal
          item={{ kind: 'profile', person: aaron }}
          peopleIndex={SAMPLE_PEOPLE_INDEX}
          onClose={vi.fn()}
          onSelectPerson={onSelectPerson}
          onOpenScripture={onOpenScripture}
          onNavigateBible={onNavigateBible}
        />
      </StoreProvider>,
    );
    expect(screen.getByTestId('study-profile-viewer')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Amram · Exodus 6:20/i }));
    expect(onSelectPerson).toHaveBeenCalledWith(SAMPLE_PEOPLE_INDEX.people.amram);
  });

  it('integrates Study Bible Resources cleanly inside BibleView on Exodus 25:23', async () => {
    const exodusBookData = {
      slug: 'exodus',
      name: 'Exodus',
      chapters: {
        '25': [
          { v: 1, text: 'And the LORD spake unto Moses, saying,', tokens: [] },
          {
            v: 23,
            text: 'Thou shalt also make a table of shittim wood: two cubits shall be the length thereof, and a cubit the breadth thereof, and a cubit and a half the height thereof.',
            tokens: [],
          },
          {
            v: 30,
            text: 'And thou shalt set upon the table shewbread before me alway.',
            tokens: [],
          },
        ],
      },
    };

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/data/bible/books/exodus.json')) {
        return new Response(JSON.stringify(exodusBookData), { status: 200 });
      }
      if (url.includes('/data/bible/geo-index.json')) {
        return new Response(JSON.stringify(SAMPLE_GEO_INDEX), { status: 200 });
      }
      if (url.includes('/data/bible/people-index.json')) {
        return new Response(JSON.stringify(SAMPLE_PEOPLE_INDEX), { status: 200 });
      }
      if (url.includes('/data/bible/timeline-index.json')) {
        return new Response(JSON.stringify(SAMPLE_TIMELINE_INDEX), { status: 200 });
      }
      if (url.includes('/data/bible/teachings-index.json')) {
        return new Response(
          JSON.stringify({ version: 2, stats: { books: 0, chapters: 0, passages: 0, distinctVerses: 0, byTeacher: {} }, chapters: {} }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 200 });
    });

    try {
      render(
        <StoreProvider>
          <BibleView
            bookSlug="exodus"
            chapter={25}
            selectedVerse={23}
            onNavigateBible={vi.fn()}
            onOpenLesson={vi.fn()}
            onAskPrompt={vi.fn()}
            onDockVideo={vi.fn()}
            onOpenWatch={vi.fn()}
            onOpenScripture={vi.fn()}
          />
        </StoreProvider>,
      );

      // Toolbar has Resources button and Aa Display popover containing the Study visuals toggle
      expect(
        screen.getByRole('button', {
          name: /Open Study Bible Resources/i,
        }),
      ).toBeTruthy();
      // Study visuals toggle is always visible in the overlay strip (1 tap) …
      const stripVisualsBtn = screen.getByTestId('bb-overlay-toggle-visuals');
      expect(stripVisualsBtn.getAttribute('aria-pressed')).toBe('true');
      const displayPopoverBtn = screen.getByRole('button', {
        name: /Reading display and study overlays/i,
      });
      fireEvent.click(displayPopoverBtn);
      // … and still mirrored inside the Aa Display popover.
      const studyVisualsBtns = screen.getAllByRole('button', { name: /Study visuals/i });
      expect(studyVisualsBtns.length).toBeGreaterThanOrEqual(2);
      studyVisualsBtns.forEach((btn) => expect(btn.getAttribute('aria-pressed')).toBe('true'));
      fireEvent.click(displayPopoverBtn);

      // Inline Illustration pill renders right beside Exodus 25:23
      const pill = await screen.findByTitle(
        /Open Illustrations: The Table for the Bread of the Presence/i,
      );
      expect(pill).toBeTruthy();

      // Right sidebar displays instant contextual visual card under Selected Verse
      expect(screen.getByText(/Study Visuals on Exodus 25:23/i)).toBeTruthy();
      fireEvent.click(pill);

      // StudyResourceModal opens directly on the museum illustration plate
      expect(await screen.findByTestId('study-resource-modal')).toBeTruthy();
      expect(screen.getByTestId('study-illustration-plate')).toBeTruthy();
    } finally {
      fetchMock.mockRestore();
    }
  });
});
