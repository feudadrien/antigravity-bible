import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AIError,
  AIErrorCode,
  FinishReason,
  ResponseModality,
  getGenerativeModel,
  type ModelParams,
} from 'firebase/ai';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { doc, getDoc, getFirestore, setDoc, updateDoc, writeBatch } from 'firebase/firestore/lite';
import { GenerateStudyPlateModal } from '../components/GenerateStudyPlateModal';
import { StudyAnnotatedImageViewer } from '../components/StudyAnnotatedImageViewer';
import { StudyResourceModal } from '../components/StudyResourceModal';
import type { BibleVerse, CustomStudyResourceRecord } from '../data/types';
import {
  DEFAULT_IMAGE_MODEL,
  FALLBACK_GEMINI_MODELS,
  FALLBACK_IMAGE_MODELS,
  buildImageModelCandidates,
  describeNoImageResponse,
  extractImageInlinePart,
  formatFirebaseAiError,
  getFirebaseAiRuntime,
} from '../services/firebaseAi';
import {
  MAX_DATA_URL_CHARS,
  MAX_FIRESTORE_MEDIA_BYTES,
  MAX_MEDIA_BYTES,
  buildCanonicalPlateId,
  ensureAnonymousAuthUid,
  fetchSharedStudyPlateById,
  publishSharedStudyPlate,
  updateSharedStudyPlate,
} from '../services/sharedStudyPlateStore';
import {
  buildStudyPlateArtGuardrails,
  defaultFinishForFormat,
  generateStudyPlateResource,
  recommendStudyPlateFormat,
  refineStudyPlateResource,
} from '../services/studyPlateGeneratorAi';
import { clearAllVisualBlobs, loadVisualBlob, saveVisualBlob } from '../state/mediaStore';
import { DEFAULT_STATE, STORAGE_KEY, StoreProvider, useStore } from '../state/store';
import { BibleView } from '../views/BibleView';
import { JournalView } from '../views/JournalView';

vi.mock('firebase/ai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/ai')>();
  return {
    ...actual,
    getAI: vi.fn(() => ({ mockAi: true })),
    getGenerativeModel: vi.fn(),
  };
});

vi.mock('firebase/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/auth')>();
  return {
    ...actual,
    getAuth: vi.fn(actual.getAuth),
    signInAnonymously: vi.fn(actual.signInAnonymously),
  };
});

vi.mock('firebase/firestore/lite', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore/lite')>();
  return {
    ...actual,
    getFirestore: vi.fn(actual.getFirestore),
    doc: vi.fn(actual.doc),
    getDoc: vi.fn(actual.getDoc),
    setDoc: vi.fn(actual.setDoc),
    updateDoc: vi.fn(actual.updateDoc),
    writeBatch: vi.fn(() => ({ set: vi.fn(), commit: vi.fn(async () => {}) })),
  };
});

vi.mock('../services/firebaseAi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/firebaseAi')>();
  return {
    ...actual,
    getFirebaseAiRuntime: vi.fn(actual.getFirebaseAiRuntime),
  };
});

vi.mock('../services/sharedStudyPlateStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/sharedStudyPlateStore')>();
  return {
    ...actual,
    ensureAnonymousAuthUid: vi.fn(actual.ensureAnonymousAuthUid),
    fetchSharedStudyPlateById: vi.fn(actual.fetchSharedStudyPlateById),
    publishSharedStudyPlate: vi.fn(actual.publishSharedStudyPlate),
    updateSharedStudyPlate: vi.fn(actual.updateSharedStudyPlate),
  };
});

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
    const ownedDiagram: CustomStudyResourceRecord = {
      ...SAMPLE_CUSTOM_DIAGRAM,
      creatorUid: 'creator-uid-1',
    };
    vi.mocked(ensureAnonymousAuthUid).mockResolvedValue('creator-uid-1');

    try {
      await saveVisualBlob(
        ownedDiagram.mediaKey!,
        new Blob(['fake-webp'], { type: 'image/webp' }),
      );
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          ...DEFAULT_STATE,
          customStudyResources: [ownedDiagram],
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
            item={{ kind: 'curated', resource: ownedDiagram }}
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
      const refineTrigger = await screen.findByRole('button', { name: /Refine Plate/i });
      expect(refineTrigger).toBeTruthy();
      fireEvent.click(refineTrigger);
      expect(screen.getByText(/One-Turn Plate Refinement/i)).toBeTruthy();
      expect(screen.queryByText(/Nano Banana 2\.1/i)).toBeNull();
    } finally {
      vi.mocked(ensureAnonymousAuthUid).mockReset();
    }
  });

  it('sets gemini-nano-banana-3 as DEFAULT_IMAGE_MODEL and builds deduplicated fallback image model candidates', () => {
    expect(DEFAULT_IMAGE_MODEL).toBe('gemini-nano-banana-3');
    expect(FALLBACK_IMAGE_MODELS).toEqual([
      'gemini-nano-banana-3',
      'gemini-nano-banana-2.1',
      'gemini-3.1-flash-image',
    ]);
    expect(FALLBACK_GEMINI_MODELS).toEqual([
      'gemini-3.5-flash-lite',
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
    ]);
    expect(buildImageModelCandidates()).toEqual([
      'gemini-nano-banana-3',
      'gemini-nano-banana-2.1',
      'gemini-3.1-flash-image',
    ]);
    expect(buildImageModelCandidates('gemini-nano-banana-2.1')).toEqual([
      'gemini-nano-banana-2.1',
      'gemini-nano-banana-3',
      'gemini-3.1-flash-image',
    ]);
    expect(buildImageModelCandidates('  gemini-custom-preview  ')).toEqual([
      'gemini-custom-preview',
      'gemini-nano-banana-3',
      'gemini-nano-banana-2.1',
      'gemini-3.1-flash-image',
    ]);
  });

  it('strips long Firebase AI URL prefixes in formatFirebaseAiError and preserves full HTTP 429 prepayment-credits links and status classifications', () => {
    const prepayErr = Object.assign(
      new Error(
        'AI: Error fetching from https://firebasevertexai.googleapis.com/v1beta/projects/antigravity-68c54/models/gemini-nano-banana-3:generateContent: [429 Too Many Requests] Your prepayment credits are depleted. Please go to AI Studio at https://ai.studio/projects to manage your project and billing. Learn more at https://ai.google.dev/gemini-api/docs/billing#prepay. (AI/fetch-error)',
      ),
      {
        code: 'AI/fetch-error',
        customErrorData: {
          status: 429,
          statusText: 'Too Many Requests',
          errorDetails: [{ reason: 'RESOURCE_EXHAUSTED' }],
        },
      },
    );
    const prepay = formatFirebaseAiError(prepayErr);
    expect(prepay.status).toBe(429);
    expect(prepay.statusText).toBe('Too Many Requests');
    expect(prepay.reason).toBe('RESOURCE_EXHAUSTED');
    expect(prepay.isBillingOrQuota).toBe(true);
    expect(prepay.isAppCheck).toBe(false);
    expect(prepay.isPermission).toBe(false);
    expect(prepay.cleanMessage).not.toContain('firebasevertexai.googleapis.com');
    expect(prepay.summary).toContain('[HTTP 429 Too Many Requests · RESOURCE_EXHAUSTED]');
    expect(prepay.summary).toContain('Your prepayment credits are depleted.');
    expect(prepay.summary).toContain('https://ai.studio/projects');
    expect(prepay.summary).toContain('https://ai.google.dev/gemini-api/docs/billing#prepay');

    const appCheck401 = formatFirebaseAiError(
      Object.assign(
        new Error(
          'AI: Error fetching from https://firebasevertexai.googleapis.com/v1beta/projects/antigravity-68c54/models/gemini-nano-banana-3:generateContent: [401 Unauthorized] Firebase App Check token is invalid. (AI/fetch-error)',
        ),
        { customErrorData: { status: 401, statusText: 'Unauthorized' } },
      ),
    );
    expect(appCheck401.isAppCheck).toBe(true);
    expect(appCheck401.isBillingOrQuota).toBe(false);
    expect(appCheck401.isPermission).toBe(false);
    expect(appCheck401.summary).toContain('[HTTP 401 Unauthorized]');

    const appCheck403 = formatFirebaseAiError(
      Object.assign(new Error('App Check token rejected'), {
        customErrorData: { status: 403, statusText: 'Forbidden' },
      }),
    );
    expect(appCheck403.isAppCheck).toBe(true);
    expect(appCheck403.isPermission).toBe(false);

    const perm403 = formatFirebaseAiError(
      Object.assign(
        new Error(
          'AI: Error fetching from https://firebasevertexai.googleapis.com/v1beta/projects/antigravity-68c54/models/gemini-nano-banana-3:generateContent: [403 Forbidden] Agent Platform API is disabled. (AI/fetch-error)',
        ),
        {
          customErrorData: {
            status: 403,
            statusText: 'Forbidden',
            errorDetails: [{ reason: 'SERVICE_DISABLED' }],
          },
        },
      ),
    );
    expect(perm403.isPermission).toBe(true);
    expect(perm403.isAppCheck).toBe(false);
    expect(perm403.isBillingOrQuota).toBe(false);
    expect(perm403.summary).toContain('[HTTP 403 Forbidden · SERVICE_DISABLED]');

    const notFound404 = formatFirebaseAiError(
      Object.assign(new Error('[404 Not Found] models/bad-model is not found for API version v1beta'), {
        customErrorData: { status: 404, statusText: 'Not Found' },
      }),
    );
    expect(notFound404.isModelNotFound).toBe(true);
  });

  it('calls gemini-nano-banana-3 with explicit 1K imageConfig, falls back on transient failure, and stamps generatedModel on refineStudyPlateResource', async () => {
    const fakeImgBase64 = 'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const mockRuntime = {
      ready: true,
      app: { name: 'mock-app' } as never,
      model: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-nano-banana-3',
      imageGenEnabled: true,
      imageDailyLimit: 50,
      reason: 'ready' as const,
    };

    vi.mocked(getFirebaseAiRuntime).mockResolvedValue(mockRuntime);
    vi.mocked(fetchSharedStudyPlateById).mockResolvedValue(null);
    vi.mocked(publishSharedStudyPlate).mockImplementation(async (rec) => ({
      record: { ...rec, isSharedCloud: true },
      syncedToCloud: true,
    }));
    vi.mocked(updateSharedStudyPlate).mockResolvedValue(true);

    const capturedModelCalls: Array<{ model: string; generationConfig?: Record<string, unknown> }> = [];
    vi.mocked(getGenerativeModel).mockImplementation((_ai, rawParams) => {
      const params = rawParams as ModelParams;
      capturedModelCalls.push({
        model: params.model,
        generationConfig: params.generationConfig as Record<string, unknown> | undefined,
      });

      if (params.model === 'gemini-3.5-flash-lite') {
        return {
          generateContent: vi.fn().mockResolvedValue({
            response: {
              text: () =>
                JSON.stringify({
                  title: 'Nebuchadnezzar’s Metallic Statue',
                  subtitle: 'Daniel 2:31-33',
                  summary: 'Four successive kingdoms revealed in Daniel 2:31-33.',
                  artPrompt: 'Museum study illustration of metallic statue.',
                  hotspots: [
                    {
                      label: 'Head of Fine Gold',
                      summary: 'Babylon',
                      refs: ['Daniel 2:32'],
                      visualCue: 'Golden head at top',
                    },
                  ],
                  points: [{ index: 0, x: 500, y: 150 }],
                }),
            },
          }),
        } as never;
      }

      if (params.model === 'gemini-nano-banana-3') {
        return {
          generateContent: vi.fn().mockResolvedValue({
            response: {
              candidates: [{ finishReason: FinishReason.NO_IMAGE, finishMessage: 'Busy retry' }],
              inlineDataParts: () => undefined,
              text: () => 'Declined temporarily',
            },
          }),
        } as never;
      }

      return {
        generateContent: vi.fn().mockResolvedValue({
          response: {
            candidates: [{ finishReason: FinishReason.STOP }],
            inlineDataParts: () => [
              { inlineData: { data: fakeImgBase64, mimeType: 'image/jpeg' } },
            ],
          },
        }),
      } as never;
    });

    try {
      const result = await generateStudyPlateResource({
        bookSlug: 'daniel',
        bookName: 'Daniel',
        chapter: 2,
        verses: DANIEL_2_VERSES,
        verseStart: 31,
        verseEnd: 33,
        format: 'annotated-diagram',
        finish: 'museum-white',
      });

      const nb3Call = capturedModelCalls.find((c) => c.model === 'gemini-nano-banana-3');
      expect(nb3Call?.generationConfig).toMatchObject({
        responseModalities: [ResponseModality.IMAGE],
        imageConfig: { aspectRatio: '1:1', imageSize: '1K' },
      });
      // Fell back cleanly from NB3 (NO_IMAGE) to NB 2.1
      expect(result.record.generatedModel).toBe('gemini-nano-banana-2.1');

      // Now test artifact 4:3 aspectRatio + refineStudyPlateResource omitting aspectRatio & stamping generatedModel
      capturedModelCalls.length = 0;
      vi.mocked(getGenerativeModel).mockImplementation((_ai, rawParams) => {
        const params = rawParams as ModelParams;
        capturedModelCalls.push({
          model: params.model,
          generationConfig: params.generationConfig as Record<string, unknown> | undefined,
        });
        return {
          generateContent: vi.fn().mockResolvedValue({
            response: {
              candidates: [{ finishReason: FinishReason.STOP }],
              inlineDataParts: () => [
                { inlineData: { data: fakeImgBase64, mimeType: 'image/jpeg' } },
              ],
            },
          }),
        } as never;
      });

      await saveVisualBlob(
        SAMPLE_CUSTOM_DIAGRAM.mediaKey!,
        new Blob(['fake-webp'], { type: 'image/webp' }),
      );

      const refined = await refineStudyPlateResource(
        { ...SAMPLE_CUSTOM_DIAGRAM, plateFormat: 'artifact', hotspots: undefined },
        'Sharpen the hammered bronze texture',
      );
      expect(capturedModelCalls[0]?.model).toBe('gemini-nano-banana-3');
      expect(capturedModelCalls[0]?.generationConfig).toEqual({
        responseModalities: [ResponseModality.IMAGE],
        imageConfig: { imageSize: '1K' },
      });
      expect(refined.record.generatedModel).toBe('gemini-nano-banana-3');

      // Verify artifact format passes 4:3 aspectRatio and surfaces IMAGE_SAFETY cleanly when all models block
      capturedModelCalls.length = 0;
      vi.mocked(getGenerativeModel).mockImplementation((_ai, rawParams) => {
        const params = rawParams as ModelParams;
        capturedModelCalls.push({
          model: params.model,
          generationConfig: params.generationConfig as Record<string, unknown> | undefined,
        });
        if (params.model === 'gemini-3.5-flash-lite') {
          return {
            generateContent: vi.fn().mockResolvedValue({
              response: {
                text: () =>
                  JSON.stringify({
                    title: 'Altar of Burnt Offering',
                    subtitle: 'Exodus 27:1-8',
                    summary: 'Brazen altar in Exodus 27:1-8.',
                    artPrompt: 'Museum artifact of bronze altar.',
                  }),
              },
            }),
          } as never;
        }
        return {
          generateContent: vi.fn().mockResolvedValue({
            response: {
              candidates: [{ finishReason: FinishReason.IMAGE_SAFETY, finishMessage: 'Policy block' }],
              inlineDataParts: () => undefined,
            },
          }),
        } as never;
      });

      await expect(
        generateStudyPlateResource({
          bookSlug: 'daniel',
          bookName: 'Daniel',
          chapter: 2,
          verses: DANIEL_2_VERSES,
          verseStart: 31,
          verseEnd: 31,
          format: 'artifact',
          finish: 'museum-white',
        }),
      ).rejects.toThrow(/IMAGE_SAFETY.*Policy block/);

      const artifactNb3Call = capturedModelCalls.find((c) => c.model === 'gemini-nano-banana-3');
      expect(artifactNb3Call?.generationConfig).toEqual({
        responseModalities: [ResponseModality.IMAGE],
        imageConfig: { aspectRatio: '4:3', imageSize: '1K' },
      });
    } finally {
      vi.mocked(getGenerativeModel).mockReset();
      vi.mocked(getFirebaseAiRuntime).mockReset();
      vi.mocked(fetchSharedStudyPlateById).mockReset();
      vi.mocked(publishSharedStudyPlate).mockReset();
      vi.mocked(updateSharedStudyPlate).mockReset();
    }
  });

  it('enforces Firestore MAX_MEDIA_BYTES base64 headroom invariant and evicts stale IndexedDB blobs when shared plates update', async () => {
    // 23-char `data:image/webp;base64,` prefix + 4/3 base64 inflation must stay strictly <= 450,000 chars
    const maxDataUrlLen = 23 + Math.ceil(MAX_MEDIA_BYTES / 3) * 4;
    expect(MAX_MEDIA_BYTES).toBe(330_000);
    expect(MAX_MEDIA_BYTES).toBeLessThanOrEqual(MAX_FIRESTORE_MEDIA_BYTES);
    expect(maxDataUrlLen).toBeLessThanOrEqual(MAX_DATA_URL_CHARS);

    const mediaKey = SAMPLE_CUSTOM_DIAGRAM.mediaKey!;
    await saveVisualBlob(mediaKey, new Blob(['stale-plate-v1'], { type: 'image/webp' }));
    expect(await loadVisualBlob(mediaKey)).not.toBeNull();

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...DEFAULT_STATE,
        customStudyResources: [SAMPLE_CUSTOM_DIAGRAM],
      }),
    );

    const MergeHarness: React.FC = () => {
      const { mergeSharedStudyResources } = useStore();
      return (
        <button
          type="button"
          onClick={() =>
            mergeSharedStudyResources([
              {
                ...SAMPLE_CUSTOM_DIAGRAM,
                generatedModel: 'antigravity-image-studio',
                updatedAt: '2026-12-10T10:30:00.000Z',
              },
            ])
          }
        >
          Trigger Cloud Merge
        </button>
      );
    };

    render(
      <StoreProvider>
        <MergeHarness />
      </StoreProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Trigger Cloud Merge/i }));

    await waitFor(async () => {
      expect(await loadVisualBlob(mediaKey)).toBeNull();
    });
  });

  it('strips HTTP/2 empty-statusText brackets cleanly on real AIError and plain Error without customErrorData', () => {
    const h2PrepayErr = new AIError(
      AIErrorCode.FETCH_ERROR,
      'Error fetching from https://firebasevertexai.googleapis.com/v1beta/projects/antigravity-68c54/models/gemini-nano-banana-3:generateContent: [429 ] Your prepayment credits are depleted. Please go to AI Studio at https://ai.studio/projects to manage your project and billing. Learn more at https://ai.google.dev/gemini-api/docs/billing#prepay.',
      { status: 429, statusText: '' },
    );
    const h2Prepay = formatFirebaseAiError(h2PrepayErr);
    expect(h2Prepay.status).toBe(429);
    expect(h2Prepay.statusText).toBeUndefined();
    expect(h2Prepay.reason).toBe('RESOURCE_EXHAUSTED');
    expect(h2Prepay.isBillingOrQuota).toBe(true);
    expect(h2Prepay.cleanMessage).not.toContain('[429 ]');
    expect(h2Prepay.summary).not.toContain('[429 ]');
    expect(h2Prepay.summary).toContain('[HTTP 429 · RESOURCE_EXHAUSTED]');
    expect(h2Prepay.summary).toContain('https://ai.studio/projects');
    expect(h2Prepay.summary).toContain('https://ai.google.dev/gemini-api/docs/billing#prepay');

    const plain401 = formatFirebaseAiError(
      new Error(
        'AI: Error fetching from https://firebasevertexai.googleapis.com/v1beta/projects/antigravity-68c54/models/gemini-nano-banana-3:generateContent: [401 ] Request had invalid authentication credentials. (AI/fetch-error)',
      ),
    );
    expect(plain401.status).toBe(401);
    expect(plain401.statusText).toBeUndefined();
    expect(plain401.isAppCheck).toBe(true);
    expect(plain401.isPermission).toBe(false);
    expect(plain401.isBillingOrQuota).toBe(false);
    expect(plain401.isModelNotFound).toBe(false);
    expect(plain401.summary).not.toContain('[401 ]');
    expect(plain401.summary).toBe('[HTTP 401] Request had invalid authentication credentials.');

    const plain403 = formatFirebaseAiError(
      new Error(
        'AI: Error fetching from https://firebasevertexai.googleapis.com/v1beta/projects/antigravity-68c54/models/gemini-nano-banana-3:generateContent: [403 ] The caller does not have permission. (AI/fetch-error)',
      ),
    );
    expect(plain403.status).toBe(403);
    expect(plain403.isPermission).toBe(true);
    expect(plain403.isAppCheck).toBe(false);
    expect(plain403.isBillingOrQuota).toBe(false);
    expect(plain403.summary).not.toContain('[403 ]');

    const plain404 = formatFirebaseAiError(
      new Error(
        'AI: Error fetching from https://firebasevertexai.googleapis.com/v1beta/projects/antigravity-68c54/models/gemini-nano-banana-3:generateContent: [404 ] Requested entity was not found. (AI/fetch-error)',
      ),
    );
    expect(plain404.status).toBe(404);
    expect(plain404.isModelNotFound).toBe(true);
    expect(plain404.summary).not.toContain('[404 ]');

    const plain429 = formatFirebaseAiError(
      new Error(
        'AI: Error fetching from https://firebasevertexai.googleapis.com/v1beta/projects/antigravity-68c54/models/gemini-nano-banana-3:generateContent: [429 ] Too many requests. Please slow down. (AI/fetch-error)',
      ),
    );
    expect(plain429.status).toBe(429);
    expect(plain429.isBillingOrQuota).toBe(true);
    expect(plain429.summary).not.toContain('[429 ]');
  });

  it('handles null-prototype objects, throwing toString(), plain code objects, and empty Errors safely in formatFirebaseAiError', () => {
    const nullProto = Object.create(null) as unknown;
    const fromNullProto = formatFirebaseAiError(nullProto);
    expect(fromNullProto.summary).toBe('Unknown AI error');
    expect(fromNullProto.summary).not.toContain('[object Object]');

    const codeOnly = formatFirebaseAiError({ code: 'AI/fetch-error' });
    expect(codeOnly.code).toBe('AI/fetch-error');
    expect(codeOnly.cleanMessage).toBe('Unknown AI error');
    expect(codeOnly.summary).toBe('[AI/fetch-error] Unknown AI error');
    expect(codeOnly.summary).not.toContain('[object Object]');

    const throwingToString = {
      toString() {
        throw new Error('toString exploded');
      },
    };
    const fromThrowing = formatFirebaseAiError(throwingToString);
    expect(fromThrowing.summary).toBe('Unknown AI error');
    expect(fromThrowing.summary).not.toContain('[object Object]');

    const fromEmptyError = formatFirebaseAiError(new Error(''));
    expect(fromEmptyError.cleanMessage).toBe('Unknown AI error');
    expect(fromEmptyError.summary).toBe('Unknown AI error');
  });

  it('does not misclassify HTTP 5xx server errors containing "plan" as billing/quota and allows image model fallback', async () => {
    const err500Plan = new AIError(
      AIErrorCode.FETCH_ERROR,
      'Error fetching from https://firebasevertexai.googleapis.com/v1beta/projects/antigravity-68c54/models/gemini-nano-banana-3:generateContent: [500 Internal Server Error] Failed to compile execution plan for graph',
      { status: 500, statusText: 'Internal Server Error' },
    );
    const formatted500 = formatFirebaseAiError(err500Plan);
    expect(formatted500.status).toBe(500);
    expect(formatted500.isBillingOrQuota).toBe(false);
    expect(formatted500.isAppCheck).toBe(false);
    expect(formatted500.isPermission).toBe(false);

    expect(formatFirebaseAiError(new Error('Failed to compile execution plan for graph')).isBillingOrQuota).toBe(
      false,
    );
    expect(formatFirebaseAiError(new Error('Accredited source temporarily unavailable')).isBillingOrQuota).toBe(
      false,
    );
    expect(
      formatFirebaseAiError(
        new AIError(AIErrorCode.FETCH_ERROR, 'Upgrade from Spark plan to Blaze plan', {
          status: 403,
        }),
      ).isBillingOrQuota,
    ).toBe(true);

    // End-to-end check: HTTP 500 execution-plan error on NB3 falls back cleanly to NB2.1
    const fakeImgBase64 = 'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    vi.mocked(getFirebaseAiRuntime).mockResolvedValue({
      ready: true,
      app: { name: 'mock-app' } as never,
      model: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-nano-banana-3',
      imageGenEnabled: true,
      imageDailyLimit: 50,
      reason: 'ready',
    });
    vi.mocked(fetchSharedStudyPlateById).mockResolvedValue(null);
    vi.mocked(publishSharedStudyPlate).mockImplementation(async (rec) => ({
      record: { ...rec, isSharedCloud: true },
      syncedToCloud: true,
    }));

    vi.mocked(getGenerativeModel).mockImplementation((_ai, rawParams) => {
      const params = rawParams as ModelParams;
      if (params.model === 'gemini-3.5-flash-lite') {
        return {
          generateContent: vi.fn().mockResolvedValue({
            response: {
              text: () =>
                JSON.stringify({
                  title: 'Bronze Altar',
                  subtitle: 'Exodus 27:1-8',
                  summary: 'Brazen altar in Exodus 27:1-8.',
                  artPrompt: 'Museum artifact of bronze altar.',
                }),
            },
          }),
        } as never;
      }
      if (params.model === 'gemini-nano-banana-3') {
        return {
          generateContent: vi.fn().mockRejectedValue(err500Plan),
        } as never;
      }
      return {
        generateContent: vi.fn().mockResolvedValue({
          response: {
            candidates: [
              {
                finishReason: FinishReason.STOP,
                content: {
                  role: 'model',
                  parts: [{ inlineData: { data: fakeImgBase64, mimeType: 'image/jpeg' } }],
                },
              },
            ],
          },
        }),
      } as never;
    });

    try {
      const generated = await generateStudyPlateResource({
        bookSlug: 'daniel',
        bookName: 'Daniel',
        chapter: 2,
        verses: DANIEL_2_VERSES,
        verseStart: 31,
        verseEnd: 31,
        format: 'artifact',
        finish: 'museum-white',
      });
      expect(generated.record.generatedModel).toBe('gemini-nano-banana-2.1');
    } finally {
      vi.mocked(getGenerativeModel).mockReset();
      vi.mocked(getFirebaseAiRuntime).mockReset();
      vi.mocked(fetchSharedStudyPlateById).mockReset();
      vi.mocked(publishSharedStudyPlate).mockReset();
    }
  });

  it('handles real @firebase/ai AIError(RESPONSE_ERROR) thrown by inlineDataParts() on NO_IMAGE and IMAGE_SAFETY without leaking raw SDK strings', async () => {
    const fakeImgBase64 = 'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const safetyResp = {
      candidates: [{ finishReason: FinishReason.IMAGE_SAFETY }],
    };
    const safetyAiError = new AIError(
      AIErrorCode.RESPONSE_ERROR,
      'Candidate was blocked due to IMAGE_SAFETY. Response body stored in error.response',
      { response: safetyResp as never },
    );
    const noImageResp = {
      candidates: [{ finishReason: FinishReason.NO_IMAGE }],
    };
    const noImageAiError = new AIError(
      AIErrorCode.RESPONSE_ERROR,
      'Candidate was blocked due to NO_IMAGE. Response body stored in error.response',
      { response: noImageResp as never },
    );

    // Direct formatFirebaseAiError and extractImageInlinePart verification
    const formattedSafety = formatFirebaseAiError(safetyAiError);
    expect(formattedSafety.reason).toBe(FinishReason.IMAGE_SAFETY);
    expect(formattedSafety.summary).toContain('[IMAGE_SAFETY] Image blocked by safety filter');
    expect(formattedSafety.summary).not.toContain('Response body stored in error.response');

    const extractedSafety = extractImageInlinePart({
      candidates: safetyResp.candidates as never,
      inlineDataParts: () => {
        throw safetyAiError;
      },
    });
    expect(extractedSafety.inlineData).toBeUndefined();
    expect(extractedSafety.noImageReason).toContain('[IMAGE_SAFETY] Image blocked by safety filter');
    expect(extractedSafety.noImageReason).not.toContain('Response body stored in error.response');

    vi.mocked(getFirebaseAiRuntime).mockResolvedValue({
      ready: true,
      app: { name: 'mock-app' } as never,
      model: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-nano-banana-3',
      imageGenEnabled: true,
      imageDailyLimit: 50,
      reason: 'ready',
    });
    vi.mocked(fetchSharedStudyPlateById).mockResolvedValue(null);
    vi.mocked(publishSharedStudyPlate).mockImplementation(async (rec) => ({
      record: { ...rec, isSharedCloud: true },
      syncedToCloud: true,
    }));
    vi.mocked(updateSharedStudyPlate).mockResolvedValue(true);

    try {
      // 1. generateStudyPlateResource: NB3 inlineDataParts() throws NO_IMAGE RESPONSE_ERROR -> clean fallback to NB2.1
      vi.mocked(getGenerativeModel).mockImplementation((_ai, rawParams) => {
        const params = rawParams as ModelParams;
        if (params.model === 'gemini-3.5-flash-lite') {
          return {
            generateContent: vi.fn().mockResolvedValue({
              response: {
                text: () =>
                  JSON.stringify({
                    title: 'Four-Kingdom Statue',
                    subtitle: 'Daniel 2:31-33',
                    summary: 'Prophetic vision in Daniel 2:31-33.',
                    artPrompt: 'Museum study illustration.',
                  }),
              },
            }),
          } as never;
        }
        if (params.model === 'gemini-nano-banana-3') {
          return {
            generateContent: vi.fn().mockResolvedValue({
              response: {
                candidates: noImageResp.candidates,
                inlineDataParts: () => {
                  throw noImageAiError;
                },
              },
            }),
          } as never;
        }
        return {
          generateContent: vi.fn().mockResolvedValue({
            response: {
              candidates: [{ finishReason: FinishReason.STOP }],
              inlineDataParts: () => [
                { inlineData: { data: fakeImgBase64, mimeType: 'image/jpeg' } },
              ],
            },
          }),
        } as never;
      });

      const recovered = await generateStudyPlateResource({
        bookSlug: 'daniel',
        bookName: 'Daniel',
        chapter: 2,
        verses: DANIEL_2_VERSES,
        verseStart: 31,
        verseEnd: 33,
        format: 'artifact',
        finish: 'museum-white',
      });
      expect(recovered.record.generatedModel).toBe('gemini-nano-banana-2.1');

      // 2. generateStudyPlateResource: all candidates throw IMAGE_SAFETY RESPONSE_ERROR -> clean message without SDK leak
      vi.mocked(getGenerativeModel).mockImplementation((_ai, rawParams) => {
        const params = rawParams as ModelParams;
        if (params.model === 'gemini-3.5-flash-lite') {
          return {
            generateContent: vi.fn().mockResolvedValue({
              response: {
                text: () =>
                  JSON.stringify({
                    title: 'Four-Kingdom Statue',
                    subtitle: 'Daniel 2:31-33',
                    summary: 'Prophetic vision in Daniel 2:31-33.',
                    artPrompt: 'Museum study illustration.',
                  }),
              },
            }),
          } as never;
        }
        return {
          generateContent: vi.fn().mockResolvedValue({
            response: {
              candidates: safetyResp.candidates,
              inlineDataParts: () => {
                throw safetyAiError;
              },
            },
          }),
        } as never;
      });

      let caughtStudyErr: Error | null = null;
      try {
        await generateStudyPlateResource({
          bookSlug: 'daniel',
          bookName: 'Daniel',
          chapter: 2,
          verses: DANIEL_2_VERSES,
          verseStart: 31,
          verseEnd: 33,
          format: 'artifact',
          finish: 'museum-white',
        });
      } catch (e) {
        caughtStudyErr = e as Error;
      }
      expect(caughtStudyErr).not.toBeNull();
      expect(caughtStudyErr?.message).toContain('[IMAGE_SAFETY] Image blocked by safety filter');
      expect(caughtStudyErr?.message).not.toContain('Response body stored in error.response');

      // 3. refineStudyPlateResource: all candidates throw IMAGE_SAFETY RESPONSE_ERROR -> clean message without SDK leak
      await saveVisualBlob(
        SAMPLE_CUSTOM_DIAGRAM.mediaKey!,
        new Blob(['fake-webp'], { type: 'image/webp' }),
      );
      let caughtRefineErr: Error | null = null;
      try {
        await refineStudyPlateResource(
          { ...SAMPLE_CUSTOM_DIAGRAM, plateFormat: 'artifact', hotspots: undefined },
          'Adjust lighting on bronze pedestal',
        );
      } catch (e) {
        caughtRefineErr = e as Error;
      }
      expect(caughtRefineErr).not.toBeNull();
      expect(caughtRefineErr?.message).toContain('[IMAGE_SAFETY] Image blocked by safety filter');
      expect(caughtRefineErr?.message).not.toContain('Response body stored in error.response');
    } finally {
      vi.mocked(getGenerativeModel).mockReset();
      vi.mocked(getFirebaseAiRuntime).mockReset();
      vi.mocked(fetchSharedStudyPlateById).mockReset();
      vi.mocked(publishSharedStudyPlate).mockReset();
      vi.mocked(updateSharedStudyPlate).mockReset();
    }
  });

  it('enforces Remote Config imageGenEnabled=false kill switch in refineStudyPlateResource without calling getGenerativeModel', async () => {
    vi.mocked(getFirebaseAiRuntime).mockResolvedValue({
      ready: true,
      app: { name: 'mock-app' } as never,
      model: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-nano-banana-3',
      imageGenEnabled: false,
      imageDailyLimit: 50,
      reason: 'ready',
    });
    vi.mocked(getGenerativeModel).mockClear();

    try {
      await expect(
        refineStudyPlateResource(SAMPLE_CUSTOM_DIAGRAM, 'Darken the forged iron feet'),
      ).rejects.toThrow(/paused by site configuration/i);
      expect(getGenerativeModel).not.toHaveBeenCalled();
    } finally {
      vi.mocked(getFirebaseAiRuntime).mockReset();
      vi.mocked(getGenerativeModel).mockReset();
    }
  });

  it('refuses to publish an oversized >350 KB blob in publishSharedStudyPlate without writing Firestore /studyPlates metadata', async () => {
    const actualStore = await vi.importActual<typeof import('../services/sharedStudyPlateStore')>(
      '../services/sharedStudyPlateStore',
    );

    vi.mocked(getFirebaseAiRuntime).mockResolvedValue({
      ready: true,
      app: { name: 'mock-app' } as never,
      model: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-nano-banana-3',
      imageGenEnabled: true,
      imageDailyLimit: 50,
      reason: 'ready',
    });
    vi.mocked(getAuth).mockReturnValue({
      currentUser: { uid: 'anon-test-uid' },
    } as never);
    vi.mocked(signInAnonymously).mockResolvedValue({
      user: { uid: 'anon-test-uid' },
    } as never);
    vi.mocked(getFirestore).mockReturnValue({ mockDb: true } as never);
    vi.mocked(doc).mockImplementation((_db, col, id) => ({ path: `${col}/${id}` }) as never);
    vi.mocked(getDoc).mockResolvedValue({ exists: () => false } as never);
    vi.mocked(setDoc).mockClear();
    vi.mocked(updateDoc).mockClear();
    vi.mocked(writeBatch).mockClear();

    const oversizedBlob = new Blob([new Uint8Array(360_000)], { type: 'image/webp' });
    try {
      const result = await actualStore.publishSharedStudyPlate(SAMPLE_CUSTOM_DIAGRAM, oversizedBlob);
      expect(getDoc).toHaveBeenCalledTimes(1);
      expect(result.syncedToCloud).toBe(false);
      expect(result.record.isSharedCloud).toBe(false);
      expect(setDoc).not.toHaveBeenCalled();
      expect(updateDoc).not.toHaveBeenCalled();
      expect(writeBatch).not.toHaveBeenCalled();
    } finally {
      vi.mocked(getFirebaseAiRuntime).mockReset();
      vi.mocked(getAuth).mockReset();
      vi.mocked(signInAnonymously).mockReset();
      vi.mocked(getFirestore).mockReset();
      vi.mocked(doc).mockReset();
      vi.mocked(getDoc).mockReset();
      vi.mocked(setDoc).mockReset();
      vi.mocked(updateDoc).mockReset();
      vi.mocked(writeBatch).mockReset();
    }
  });

  it('extracts GoogleAIBackend response.prompt safety blocks in describeNoImageResponse, extractImageInlinePart, and formatFirebaseAiError', () => {
    const inlinePartsSpy = vi.fn(() => undefined);
    const googleAiPromptBlocked = {
      candidates: undefined,
      promptFeedback: undefined,
      prompt: {
        blockReason: 'SAFETY',
        blockReasonMessage: 'Prompt blocked.',
        safetyRatings: [],
      },
      inlineDataParts: inlinePartsSpy,
    };

    const described = describeNoImageResponse(googleAiPromptBlocked);
    expect(described.finishReason).toBe('SAFETY');
    expect(described.isSafety).toBe(true);
    expect(described.detail).toBe('[SAFETY] Image blocked by safety filter: Prompt blocked.');

    const extracted = extractImageInlinePart(googleAiPromptBlocked);
    expect(extracted.inlineData).toBeUndefined();
    expect(extracted.finishReason).toBe('SAFETY');
    expect(extracted.isSafety).toBe(true);
    expect(extracted.noImageReason).toBe('[SAFETY] Image blocked by safety filter: Prompt blocked.');
    expect(inlinePartsSpy).not.toHaveBeenCalled();

    const formatted = formatFirebaseAiError(
      new AIError(AIErrorCode.RESPONSE_ERROR, 'Data not available. Response body stored in error.response', {
        response: googleAiPromptBlocked as never,
      }),
    );
    expect(formatted.reason).toBe('SAFETY');
    expect(formatted.cleanMessage).toBe('[SAFETY] Image blocked by safety filter: Prompt blocked.');
    expect(formatted.summary).toBe('[SAFETY] Image blocked by safety filter: Prompt blocked.');

    const prohibitedPrompt = extractImageInlinePart({
      candidates: undefined,
      prompt: {
        blockReason: 'PROHIBITED_CONTENT',
        blockReasonMessage: 'Policy block.',
        safetyRatings: [],
      },
    });
    expect(prohibitedPrompt.inlineData).toBeUndefined();
    expect(prohibitedPrompt.isSafety).toBe(true);
    expect(prohibitedPrompt.noImageReason).toBe(
      '[PROHIBITED_CONTENT] Image blocked by safety filter: Policy block.',
    );
  });

  it('rejects inlineData immediately on bad finish reasons (IMAGE_SAFETY, IMAGE_RECITATION, NO_IMAGE, BLOCKLIST, SPII, IMAGE_OTHER) without invoking inlineDataParts()', () => {
    const bogusPng =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    // (a) IMAGE_SAFETY + bogus inlineData + non-throwing inlineDataParts() must be rejected immediately
    const nonThrowingHelper = vi.fn(() => [
      { inlineData: { data: bogusPng, mimeType: 'image/png' } },
    ]);
    const blockedSafety = extractImageInlinePart({
      candidates: [
        {
          index: 0,
          finishReason: FinishReason.IMAGE_SAFETY,
          content: {
            role: 'model',
            parts: [{ inlineData: { data: bogusPng, mimeType: 'image/png' } }],
          },
        },
      ],
      inlineDataParts: nonThrowingHelper,
    });
    expect(blockedSafety.inlineData).toBeUndefined();
    expect(blockedSafety.finishReason).toBe(FinishReason.IMAGE_SAFETY);
    expect(blockedSafety.isSafety).toBe(true);
    expect(blockedSafety.noImageReason).toBe('[IMAGE_SAFETY] Image blocked by safety filter.');
    expect(nonThrowingHelper).not.toHaveBeenCalled();

    // (b) IMAGE_RECITATION + bogus inlineData must be rejected
    const recitationHelper = vi.fn(() => [
      { inlineData: { data: bogusPng, mimeType: 'image/png' } },
    ]);
    const blockedRecitation = extractImageInlinePart({
      candidates: [
        {
          index: 0,
          finishReason: FinishReason.IMAGE_RECITATION,
          content: {
            role: 'model',
            parts: [{ inlineData: { data: bogusPng, mimeType: 'image/png' } }],
          },
        },
      ],
      inlineDataParts: recitationHelper,
    });
    expect(blockedRecitation.inlineData).toBeUndefined();
    expect(blockedRecitation.finishReason).toBe(FinishReason.IMAGE_RECITATION);
    expect(blockedRecitation.isSafety).toBe(false);
    expect(blockedRecitation.noImageReason).toBe('[IMAGE_RECITATION] Image blocked due to recitation.');
    expect(recitationHelper).not.toHaveBeenCalled();

    // (c) NO_IMAGE + thought inlineData must be rejected
    const blockedNoImage = extractImageInlinePart({
      candidates: [
        {
          index: 0,
          finishReason: FinishReason.NO_IMAGE,
          content: {
            role: 'model',
            parts: [{ thought: true, inlineData: { data: bogusPng, mimeType: 'image/png' } }],
          },
        },
      ],
    });
    expect(blockedNoImage.inlineData).toBeUndefined();
    expect(blockedNoImage.finishReason).toBe(FinishReason.NO_IMAGE);
    expect(blockedNoImage.isSafety).toBe(false);
    expect(blockedNoImage.noImageReason).toBe('[NO_IMAGE] Model declined to render artwork.');

    // Additional SDK badFinishReasons formatting checks
    const blockedBlocklist = extractImageInlinePart({
      candidates: [
        {
          index: 0,
          finishReason: FinishReason.BLOCKLIST,
          content: {
            role: 'model',
            parts: [{ inlineData: { data: bogusPng, mimeType: 'image/png' } }],
          },
        },
      ],
    });
    expect(blockedBlocklist.inlineData).toBeUndefined();
    expect(blockedBlocklist).toMatchObject({
      finishReason: FinishReason.BLOCKLIST,
      isSafety: true,
      noImageReason: '[BLOCKLIST] Image blocked by blocklist filter.',
    });

    const blockedSpii = extractImageInlinePart({
      candidates: [
        {
          index: 0,
          finishReason: FinishReason.SPII,
          content: {
            role: 'model',
            parts: [{ inlineData: { data: bogusPng, mimeType: 'image/png' } }],
          },
        },
      ],
    });
    expect(blockedSpii.inlineData).toBeUndefined();
    expect(blockedSpii).toMatchObject({
      finishReason: FinishReason.SPII,
      isSafety: true,
      noImageReason: '[SPII] Image blocked due to sensitive personal information.',
    });

    const blockedImageOther = extractImageInlinePart({
      candidates: [
        {
          index: 0,
          finishReason: FinishReason.IMAGE_OTHER,
          content: {
            role: 'model',
            parts: [{ inlineData: { data: bogusPng, mimeType: 'image/png' } }],
          },
        },
      ],
    });
    expect(blockedImageOther.inlineData).toBeUndefined();
    expect(blockedImageOther).toMatchObject({
      finishReason: FinishReason.IMAGE_OTHER,
      isSafety: false,
      noImageReason: '[IMAGE_OTHER] Image generation stopped unexpectedly.',
    });
  });

  it('skips interim { thought: true } draft images in both directParts and inlineDataParts() on STOP', () => {
    const draftB64 = 'RFJBRlRfVEhPVUdIVA==';
    const finalB64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    // Direct candidates[0].content.parts path
    const fromDirectParts = extractImageInlinePart({
      candidates: [
        {
          index: 0,
          finishReason: FinishReason.STOP,
          content: {
            role: 'model',
            parts: [
              { thought: true, inlineData: { data: draftB64, mimeType: 'image/png' } },
              { inlineData: { data: finalB64, mimeType: 'image/png' } },
            ],
          },
        },
      ],
    });
    expect(fromDirectParts.inlineData).toEqual({ data: finalB64, mimeType: 'image/png' });

    // Fallback response.inlineDataParts() path
    const fromHelper = extractImageInlinePart({
      candidates: [
        {
          index: 0,
          finishReason: FinishReason.STOP,
          content: { role: 'model', parts: [] },
        },
      ],
      inlineDataParts: () => [
        { thought: true, inlineData: { data: draftB64, mimeType: 'image/png' } },
        { inlineData: { data: finalB64, mimeType: 'image/webp' } },
      ],
    });
    expect(fromHelper.inlineData).toEqual({ data: finalB64, mimeType: 'image/webp' });

    // Thought-only STOP response must NOT leak draft image
    const thoughtOnly = extractImageInlinePart({
      candidates: [
        {
          index: 0,
          finishReason: FinishReason.STOP,
          content: {
            role: 'model',
            parts: [{ thought: true, inlineData: { data: draftB64, mimeType: 'image/png' } }],
          },
        },
      ],
      inlineDataParts: () => [
        { thought: true, inlineData: { data: draftB64, mimeType: 'image/png' } },
      ],
    });
    expect(thoughtOnly.inlineData).toBeUndefined();
    expect(thoughtOnly.finishReason).toBe(FinishReason.STOP);
    expect(thoughtOnly.noImageReason).toContain('No inline image returned.');
  });

  it('never throws in formatFirebaseAiError, describeNoImageResponse, or extractImageInlinePart on hostile throwing getters and Proxies', () => {
    const errorWithThrowingMessage = new Error('hidden');
    Object.defineProperty(errorWithThrowingMessage, 'message', {
      get() {
        throw new Error('error-message-getter');
      },
    });

    const hostileErrors: Array<[string, unknown]> = [
      [
        'throwing get message()',
        {
          get message() {
            throw new Error('getter');
          },
        },
      ],
      [
        'throwing get customErrorData()',
        {
          get customErrorData() {
            throw new Error('getter');
          },
        },
      ],
      [
        'throwing get customData()',
        {
          get customData() {
            throw new Error('getter');
          },
        },
      ],
      [
        'throwing get code()',
        {
          get code() {
            throw new Error('getter');
          },
        },
      ],
      ['Error with throwing message getter', errorWithThrowingMessage],
      [
        'customErrorData with throwing status getter',
        {
          customErrorData: {
            get status() {
              throw new Error('status-getter');
            },
            get statusText() {
              throw new Error('statusText-getter');
            },
          },
        },
      ],
      [
        'customErrorData with throwing errorDetails getter',
        {
          customErrorData: {
            get errorDetails() {
              throw new Error('details-getter');
            },
          },
        },
      ],
      [
        'throwing Proxy',
        new Proxy(
          {},
          {
            get() {
              throw new Error('proxy-trap');
            },
          },
        ),
      ],
      [
        'response-error with throwing response.candidates getter',
        {
          code: 'response-error',
          customErrorData: {
            response: {
              get candidates() {
                throw new Error('cand-getter');
              },
            },
          },
        },
      ],
    ];

    for (const [_label, input] of hostileErrors) {
      let formatted: ReturnType<typeof formatFirebaseAiError> | undefined;
      expect(() => {
        formatted = formatFirebaseAiError(input);
      }).not.toThrow();
      expect(formatted?.cleanMessage.trim().length).toBeGreaterThan(0);
      expect(formatted?.summary.trim().length).toBeGreaterThan(0);
      expect(formatted?.summary).not.toContain('[object Object]');
    }

    const throwingResponseProxy = new Proxy(
      {},
      {
        get() {
          throw new Error('response-proxy-trap');
        },
      },
    );
    expect(() => describeNoImageResponse(throwingResponseProxy as never)).not.toThrow();
    let proxyExtracted: ReturnType<typeof extractImageInlinePart> | undefined;
    expect(() => {
      proxyExtracted = extractImageInlinePart(throwingResponseProxy as never);
    }).not.toThrow();
    expect(proxyExtracted?.inlineData).toBeUndefined();
    expect(proxyExtracted).toMatchObject({
      noImageReason: 'No inline image returned.',
      isSafety: false,
    });
  });

  it('prevents raw firebasevertexai.googleapis.com URL leaks on statusless empty network fetch errors', () => {
    const rawNetEmpty =
      'AI: Error fetching from https://firebasevertexai.googleapis.com/v1beta/projects/antigravity-68c54/models/gemini-nano-banana-3:generateContent:  (AI/error)';

    const fromPlainError = formatFirebaseAiError(new Error(rawNetEmpty));
    expect(fromPlainError.status).toBeUndefined();
    expect(fromPlainError.cleanMessage).toBe('Request failed.');
    expect(fromPlainError.summary).toBe('Request failed.');
    expect(fromPlainError.cleanMessage).not.toContain('firebasevertexai.googleapis.com');
    expect(fromPlainError.summary).not.toContain('firebasevertexai.googleapis.com');

    const fromSdkError = formatFirebaseAiError(
      new AIError(
        AIErrorCode.ERROR,
        'Error fetching from https://firebasevertexai.googleapis.com/v1beta/projects/antigravity-68c54/models/gemini-nano-banana-3:generateContent: ',
      ),
    );
    expect(fromSdkError.status).toBeUndefined();
    expect(fromSdkError.cleanMessage).toBe('Request failed.');
    expect(fromSdkError.summary).toBe('[error] Request failed.');
    expect(fromSdkError.cleanMessage).not.toContain('firebasevertexai.googleapis.com');
    expect(fromSdkError.summary).not.toContain('firebasevertexai.googleapis.com');
  });
});
