import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GenerateStudyPlateModal } from '../components/GenerateStudyPlateModal';
import { StudyAnnotatedImageViewer } from '../components/StudyAnnotatedImageViewer';
import { StudyResourceModal } from '../components/StudyResourceModal';
import type { BibleVerse, CustomStudyResourceRecord } from '../data/types';
import { buildCanonicalPlateId } from '../services/sharedStudyPlateStore';
import {
  buildStudyPlateArtGuardrails,
  defaultFinishForFormat,
  recommendStudyPlateFormat,
} from '../services/studyPlateGeneratorAi';
import { clearAllVisualBlobs, saveVisualBlob } from '../state/mediaStore';
import { DEFAULT_STATE, STORAGE_KEY, StoreProvider } from '../state/store';
import { BibleView } from '../views/BibleView';
import { JournalView } from '../views/JournalView';

const DANIEL_2_VERSES: BibleVerse[] = [
  {
    v: 31,
    text: 'Thou, O king, sawest, and behold a great image. This great image, whose brightness was excellent, stood before thee; and the form thereof was terrible.',
    tokens: [],
  },
  {
    v: 32,
    text: 'This image’s head was of fine gold, his breast and his arms of silver, his belly and his thighs of brass,',
    tokens: [],
  },
  {
    v: 33,
    text: 'His legs of iron, his feet part of iron and part of clay.',
    tokens: [],
  },
];

const SAMPLE_CUSTOM_DIAGRAM: CustomStudyResourceRecord = {
  id: 'daniel-2_31-33__annotated-diagram',
  category: 'diagram',
  plateFormat: 'annotated-diagram',
  plateFinish: 'museum-white',
  title: 'Nebuchadnezzar’s Four-Kingdom Statue',
  subtitle: 'Prophetic Dream in Babylon (Daniel 2:31–35)',
  summary:
    'Daniel interprets the metallic statue of Daniel 2:31-35 as four successive world empires culminating in God’s everlasting kingdom (Daniel 2:44).',
  anchor: {
    chapterId: 'daniel-2',
    verseStart: 31,
    verseEnd: 33,
    label: 'Daniel 2:31-33',
  },
  relatedAnchors: [
    { chapterId: 'daniel-2', verseStart: 44, verseEnd: 45, label: 'Daniel 2:44-45' },
  ],
  tags: ['daniel', 'statue', 'babylon', 'prophecy'],
  hotspots: [
    {
      id: 'hs-1',
      num: 1,
      label: 'Head of Fine Gold (Babylon)',
      summary: 'Represents Nebuchadnezzar’s Neo-Babylonian empire (Daniel 2:37-38).',
      refs: ['Daniel 2:37-38'],
      x: 500,
      y: 165,
    },
    {
      id: 'hs-2',
      num: 2,
      label: 'Chest & Arms of Silver (Medo-Persia)',
      summary: 'Inferior metallic value yet broader dual-kingdom reach (Daniel 2:39).',
      refs: ['Daniel 2:39'],
      x: 500,
      y: 340,
    },
  ],
  isCustom: true,
  isSharedCloud: true,
  hasImage: true,
  mediaKey: 'study-plate-daniel-2_31-33__annotated-diagram',
  generatedModel: 'gemini-nano-banana-2.1',
  createdAt: '2026-12-10T08:00:00.000Z',
  updatedAt: '2026-12-10T08:00:00.000Z',
};

describe('On-Demand Study Bible Plate Generator & Shared Consistent Library', () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearAllVisualBlobs();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('auto-recommends the best Study Bible plate format per verse and generates canonical plate IDs', () => {
    expect(
      recommendStudyPlateFormat(
        'daniel',
        'This image’s head was of fine gold, his breast and his arms of silver, his belly and his thighs of brass,',
      ),
    ).toBe('annotated-diagram');

    expect(
      recommendStudyPlateFormat(
        '1-samuel',
        'And he took his staff in his hand, and chose him five smooth stones out of the brook, and put them in a shepherd’s bag, and his sling was in his hand.',
      ),
    ).toBe('artifact');

    expect(
      recommendStudyPlateFormat(
        'galatians',
        'But the fruit of the Spirit is love, joy, peace, longsuffering, gentleness, goodness, faith,',
      ),
    ).toBe('study-chart');

    expect(
      recommendStudyPlateFormat(
        'ruth',
        'And Ruth said, Intreat me not to leave thee, or to return from following after thee.',
      ),
    ).toBe('historical-scene');

    expect(defaultFinishForFormat('artifact')).toBe('museum-white');
    expect(defaultFinishForFormat('annotated-diagram')).toBe('museum-white');
    expect(defaultFinishForFormat('historical-scene')).toBe('historical-oil');

    const canonicalId = buildCanonicalPlateId('daniel-2', 31, 35, 'annotated-diagram');
    expect(canonicalId).toBe('daniel-2_31-35__annotated-diagram');
    expect(canonicalId).toMatch(
      /^[a-z0-9-]+_[0-9]+(-[0-9]+)?__(artifact|annotated-diagram|historical-scene|study-chart)$/,
    );
    expect(buildCanonicalPlateId('ezekiel-1', 16, 16, 'artifact')).toBe('ezekiel-1_16__artifact');
  });

  it('enforces strict ZERO-TEXT, zero-manga, and museum-grade guardrails for generated plates', () => {
    const guardrails = buildStudyPlateArtGuardrails('annotated-diagram', 'museum-white');
    expect(guardrails).toContain('ZERO text');
    expect(guardrails).toContain('NO manga');
    expect(guardrails).toContain('Never depict God the Father');
    expect(guardrails).toContain('#FFFFFF');
  });

  it('renders interactive Vision-grounded pins and drag-adjust controls in StudyAnnotatedImageViewer', () => {
    const onSelectScripture = vi.fn();
    const onSaveHotspots = vi.fn();

    render(
      <StudyAnnotatedImageViewer
        imageUrl="data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA="
        title={SAMPLE_CUSTOM_DIAGRAM.title}
        hotspots={SAMPLE_CUSTOM_DIAGRAM.hotspots!}
        canEditPins={true}
        onSaveHotspots={onSaveHotspots}
        onSelectScripture={onSelectScripture}
      />,
    );

    expect(screen.getByTestId('study-annotated-viewer')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('2. Chest & Arms of Silver (Medo-Persia)'));
    fireEvent.click(screen.getByRole('button', { name: 'Daniel 2:39' }));
    expect(onSelectScripture).toHaveBeenCalledWith('Daniel 2:39');

    // Toggle pin adjustment mode and save
    fireEvent.click(screen.getByRole('button', { name: /Adjust pins/i }));
    expect(screen.getByRole('button', { name: /Done adjusting/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Done adjusting/i }));
    expect(onSaveHotspots).toHaveBeenCalledTimes(1);
  });

  it('opens GenerateStudyPlateModal with auto-recommended format and verse-range expansion', async () => {
    render(
      <GenerateStudyPlateModal
        open={true}
        bookSlug="daniel"
        bookName="Daniel"
        chapter={2}
        verses={DANIEL_2_VERSES}
        initialVerse={32}
        onClose={vi.fn()}
        onPlateGenerated={vi.fn()}
      />,
    );

    expect(await screen.findByTestId('generate-study-plate-modal')).toBeTruthy();
    expect(screen.getByText('Illustrate Daniel 2:32')).toBeTruthy();

    // Annotated Study Diagram should be auto-recommended & checked
    const diagRadio = screen.getByRole('radio', { name: /Annotated Study Diagram/i });
    expect(diagRadio.getAttribute('aria-checked')).toBe('true');

    // Expand range to Daniel 2:31-33
    fireEvent.click(screen.getByLabelText('Include previous verse'));
    fireEvent.click(screen.getByLabelText('Include next verse'));
    expect(screen.getByText('Illustrate Daniel 2:31-33')).toBeTruthy();

    // Switch to zero-image-cost Interactive Study Chart
    fireEvent.click(screen.getByRole('radio', { name: /Interactive Study Chart/i }));
    expect(await screen.findByRole('button', { name: /Generate Study Chart/i })).toBeTruthy();
  });

  it('shows On-Demand Illustrate CTA on uncovered Daniel 2:32, and attaches persisted shared plate seamlessly', async () => {
    const danielBookJson = {
      slug: 'daniel',
      name: 'Daniel',
      chapters: { '2': DANIEL_2_VERSES },
    };

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/data/bible/books/daniel.json')) {
        return new Response(JSON.stringify(danielBookJson), { status: 200 });
      }
      if (url.includes('index.json')) {
        return new Response(
          JSON.stringify({
            version: 1,
            hash: 't',
            stats: { places: 0, people: 0, events: 0, books: 0, chapters: 0, verses: 0, passages: 0, distinctVerses: 0, byTeacher: {} },
            places: {},
            people: {},
            order: [],
            events: [],
            byBook: {},
            byChapter: {},
            byVerse: {},
            chapters: {},
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 200 });
    });

    try {
      // 1. Uncovered verse shows prominent On-Demand Illustrate CTA
      const { unmount } = render(
        <StoreProvider>
          <BibleView
            bookSlug="daniel"
            chapter={2}
            selectedVerse={32}
            onNavigateBible={vi.fn()}
            onOpenLesson={vi.fn()}
            onAskPrompt={vi.fn()}
            onDockVideo={vi.fn()}
            onOpenWatch={vi.fn()}
            onOpenScripture={vi.fn()}
          />
        </StoreProvider>,
      );

      expect(await screen.findByTestId('uncovered-verse-illustrate-cta')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: /Illustrate Daniel 2:32/i }));
      expect(await screen.findByTestId('generate-study-plate-modal')).toBeTruthy();
      unmount();

      // 2. Once generated/shared in store + IndexedDB, Daniel 2:31-33 shows inline pill & opens Annotated Viewer
      await saveVisualBlob(
        SAMPLE_CUSTOM_DIAGRAM.mediaKey!,
        new Blob(['fake-webp'], { type: 'image/webp' }),
      );
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          ...DEFAULT_STATE,
          customStudyResources: [SAMPLE_CUSTOM_DIAGRAM],
        }),
      );

      render(
        <StoreProvider>
          <BibleView
            bookSlug="daniel"
            chapter={2}
            selectedVerse={32}
            onNavigateBible={vi.fn()}
            onOpenLesson={vi.fn()}
            onAskPrompt={vi.fn()}
            onDockVideo={vi.fn()}
            onOpenWatch={vi.fn()}
            onOpenScripture={vi.fn()}
          />
        </StoreProvider>,
      );

      const inlinePill = await screen.findByTitle(
        /Open Diagrams: Nebuchadnezzar’s Four-Kingdom Statue/i,
      );
      expect(inlinePill).toBeTruthy();
      expect(screen.getByText(/Nebuchadnezzar’s Four-Kingdom Statue/i)).toBeTruthy();

      fireEvent.click(inlinePill);
      expect(await screen.findByTestId('study-resource-modal')).toBeTruthy();
      expect(await screen.findByTestId('study-annotated-viewer')).toBeTruthy();
      expect(screen.getByText(/Shared AI Plate/i)).toBeTruthy();
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('unifies On-Demand Study Bible Plates inside Journal Visuals tab and renders custom plate refinement controls', async () => {
    await saveVisualBlob(
      SAMPLE_CUSTOM_DIAGRAM.mediaKey!,
      new Blob(['fake-webp'], { type: 'image/webp' }),
    );
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...DEFAULT_STATE,
        customStudyResources: [SAMPLE_CUSTOM_DIAGRAM],
      }),
    );

    render(
      <StoreProvider>
        <JournalView
          initialTab="visuals"
          onOpenBible={vi.fn()}
          onOpenLesson={vi.fn()}
          onOpenDevotion={vi.fn()}
          onOpenWatch={vi.fn()}
          onOpenAsk={vi.fn()}
          onOpenCertificate={vi.fn()}
        />
        <StudyResourceModal
          item={{ kind: 'curated', resource: SAMPLE_CUSTOM_DIAGRAM }}
          peopleIndex={null}
          onClose={vi.fn()}
          onSelectPerson={vi.fn()}
          onOpenScripture={vi.fn()}
          onNavigateBible={vi.fn()}
        />
      </StoreProvider>,
    );

    expect(screen.getByRole('tab', { name: /Visuals \(1\)/i })).toBeTruthy();
    expect(screen.getByText(/On-Demand Study Bible Plates \(1\)/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Refine \/ Adjust Plate/i })).toBeTruthy();
  });
});
