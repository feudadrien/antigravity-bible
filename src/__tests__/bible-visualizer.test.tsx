import { fireEvent, render, screen } from '@testing-library/react';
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
import type { BibleVerse } from '../data/types';
import { BibleVisualizerModal } from '../components/BibleVisualizerModal';
import {
  VISUAL_STYLE_CATALOG,
  buildGlobalArtGuardrails,
  buildLocalVisualSpec,
  classifyBibleBookGenre,
  generateBibleVisualPanels,
  getDailyVisualQuota,
  getRecommendedVisualStyle,
  incrementDailyVisualQuota,
  resetDailyVisualQuota,
} from '../services/bibleVisualizerAi';
import { getFirebaseAiRuntime } from '../services/firebaseAi';
import {
  ASPECT_DIMENSIONS,
  computeVisualLayoutMetrics,
  wrapTextLines,
} from '../services/verseCanvasCompositor';
import {
  clearAllVisualBlobs,
  deleteVisualBlob,
  loadVisualBlob,
  saveVisualBlob,
} from '../state/mediaStore';
import { StoreProvider } from '../state/store';
import { JournalView } from '../views/JournalView';

vi.mock('firebase/ai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/ai')>();
  return {
    ...actual,
    getAI: vi.fn(() => ({ mockAi: true })),
    getGenerativeModel: vi.fn(),
  };
});

vi.mock('../services/firebaseAi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/firebaseAi')>();
  return {
    ...actual,
    getFirebaseAiRuntime: vi.fn(actual.getFirebaseAiRuntime),
  };
});

const PSALM_23_VERSES: BibleVerse[] = [
  { v: 1, text: 'A Psalm of David. The LORD is my shepherd; I shall not want.', tokens: [] },
  {
    v: 2,
    text: 'He maketh me to lie down in green pastures: he leadeth me beside the still waters.',
    tokens: [],
  },
  {
    v: 3,
    text: 'He restoreth my soul: he leadeth me in the paths of righteousness for his name’s sake.',
    tokens: [],
  },
  {
    v: 4,
    text: 'Yea, though I walk through the valley of the shadow of death, I will fear no evil: for thou art with me; thy rod and thy staff they comfort me.',
    tokens: [],
  },
  {
    v: 5,
    text: 'Thou preparest a table before me in the presence of mine enemies: thou anointest my head with oil; my cup runneth over.',
    tokens: [],
  },
  {
    v: 6,
    text: 'Surely goodness and mercy shall follow me all the days of my life: and I will dwell in the house of the LORD for ever.',
    tokens: [],
  },
];

describe('Study Bible Visualizer — AI Specs, Media Store, Canvas Layout & Journal Flow', () => {
  beforeEach(async () => {
    localStorage.clear();
    resetDailyVisualQuota();
    await clearAllVisualBlobs();
  });

  it('classifies genres accurately and offers scholarly Study Bible styles (no manga)', () => {
    expect(classifyBibleBookGenre('1-samuel')).toBe('narrative');
    expect(getRecommendedVisualStyle('1-samuel')).toBe('historical-oil');

    expect(classifyBibleBookGenre('romans')).toBe('epistle');
    expect(getRecommendedVisualStyle('romans')).toBe('editorial-wash');

    expect(classifyBibleBookGenre('psalms')).toBe('poetry');
    expect(getRecommendedVisualStyle('psalms')).toBe('editorial-wash');

    expect(VISUAL_STYLE_CATALOG.map((s) => s.id)).toEqual([
      'editorial-wash',
      'historical-oil',
      'archival-plate',
      'symbolic-study',
    ]);
    for (const style of VISUAL_STYLE_CATALOG) {
      expect(style.label.toLowerCase()).not.toContain('manga');
    }
  });

  it('enforces strict art-only zero-text guardrails and partitions chapters into 4 chronological Study Bible plates', () => {
    const guardrails = buildGlobalArtGuardrails('editorial-wash', '16:9');
    expect(guardrails).toContain('ZERO text');
    expect(guardrails).toContain('NO manga');
    expect(guardrails).toContain('Ancient Near Eastern');
    expect(guardrails).toContain('Never depict God the Father');

    const passageSpec = buildLocalVisualSpec({
      bookSlug: 'psalms',
      bookName: 'Psalms',
      chapter: 23,
      verses: PSALM_23_VERSES,
      mode: 'passage',
      verseStart: 1,
      verseEnd: 2,
      style: 'editorial-wash',
      aspectRatio: '1:1',
    });
    expect(passageSpec.panels).toHaveLength(1);
    expect(passageSpec.panels[0].verseRef).toBe('Psalms 23:1-2');
    expect(passageSpec.panels[0].sceneBrief).toContain('ZERO text');

    const boardSpec = buildLocalVisualSpec({
      bookSlug: 'psalms',
      bookName: 'Psalms',
      chapter: 23,
      verses: PSALM_23_VERSES,
      mode: 'storyboard',
      verseStart: 1,
      verseEnd: 6,
      style: 'historical-oil',
      aspectRatio: '16:9',
    });
    expect(boardSpec.panels).toHaveLength(4);
    expect(boardSpec.panels[0].verseStart).toBe(1);
    expect(boardSpec.panels[3].verseEnd).toBe(6);
  });

  it('persists, reads, and deletes binary blobs cleanly in mediaStore fallback', async () => {
    const sample = new Blob(['study-plate-bytes'], { type: 'image/webp' });
    await saveVisualBlob('plate-test-1', sample);
    const loaded = await loadVisualBlob('plate-test-1');
    expect(loaded).not.toBeNull();
    expect(loaded?.size).toBe(sample.size);

    await deleteVisualBlob('plate-test-1');
    const afterDelete = await loadVisualBlob('plate-test-1');
    expect(afterDelete).toBeNull();
  });

  it('computes accurate canvas dimensions, Study Plate split geometry, and wrapped KJV lines', () => {
    expect(ASPECT_DIMENSIONS['1:1']).toEqual({ width: 1080, height: 1080 });
    expect(ASPECT_DIMENSIONS['9:16']).toEqual({ width: 1080, height: 1920 });
    expect(ASPECT_DIMENSIONS['16:9']).toEqual({ width: 1600, height: 900 });

    const wideMetrics = computeVisualLayoutMetrics('16:9', 140, 'study-plate');
    expect(wideMetrics.artRect.x + wideMetrics.artRect.w).toBeLessThan(wideMetrics.textRect.x);

    const lines = wrapTextLines(
      'The LORD is my shepherd; I shall not want. He maketh me to lie down in green pastures.',
      160,
      (s) => s.length * 10,
      3,
    );
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines[lines.length - 1]).toContain('…');
  });

  it('tracks and resets daily visual plate usage counter cleanly', () => {
    expect(getDailyVisualQuota(50)).toEqual({ used: 0, limit: 50, remaining: 50 });
    incrementDailyVisualQuota(4);
    expect(getDailyVisualQuota(50)).toEqual({ used: 4, limit: 50, remaining: 46 });
    resetDailyVisualQuota();
    expect(getDailyVisualQuota(50)).toEqual({ used: 0, limit: 50, remaining: 50 });
  });

  it('saves an Instant Editorial Verse Card from BibleVisualizerModal into Journal Visuals tab and deletes it cleanly', async () => {
    const getCtxSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(null);

    try {
      const Harness: React.FC = () => {
        const [showModal, setShowModal] = React.useState(true);
        return (
          <>
            <BibleVisualizerModal
              open={showModal}
              bookSlug="psalms"
              bookName="Psalms"
              chapter={23}
              verses={PSALM_23_VERSES}
              initialVerse={1}
              initialScope="verse"
              onClose={() => setShowModal(false)}
            />
            <JournalView
              initialTab="visuals"
              onOpenBible={vi.fn()}
              onOpenLesson={vi.fn()}
              onOpenDevotion={vi.fn()}
              onOpenWatch={vi.fn()}
              onOpenAsk={vi.fn()}
              onOpenCertificate={vi.fn()}
            />
          </>
        );
      };

      render(
        <StoreProvider>
          <Harness />
        </StoreProvider>,
      );

      // Switch to Instant Editorial Card (zero-cost offline canvas mode)
      fireEvent.click(screen.getByRole('tab', { name: /Instant Editorial Card/i }));
      expect(await screen.findByTestId('editorial-card-preview')).toBeTruthy();

      // Select Forest Sanctuary palette and save to Journal
      fireEvent.click(screen.getByRole('button', { name: /Forest Sanctuary/i }));
      fireEvent.click(screen.getByRole('button', { name: /Save to Journal/i }));

      // Saved card immediately updates Journal Visuals tab count & gallery
      expect(await screen.findByRole('tab', { name: /Visuals \(1\)/i })).toBeTruthy();
      expect(screen.getByText(/Psalms 23:1 · Editorial Verse Card/i)).toBeTruthy();

      // Delete saved visual from Journal gallery
      fireEvent.click(screen.getByRole('button', { name: /Delete visual Psalms 23:1/i }));
      expect(await screen.findByRole('tab', { name: /Visuals \(0\)/i })).toBeTruthy();
    } finally {
      getCtxSpy.mockRestore();
    }
  });

  afterEach(() => {
    vi.mocked(getGenerativeModel).mockReset();
    vi.mocked(getFirebaseAiRuntime).mockReset();
  });

  it('passes explicit 1K imageConfig + aspectRatio to gemini-nano-banana-3, locks fallback model across storyboard panels, and preserves full HTTP 429 errors', async () => {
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

    const imageCalls: Array<{ model: string; generationConfig?: Record<string, unknown> }> = [];
    vi.mocked(getGenerativeModel).mockImplementation((_ai, rawParams) => {
      const params = rawParams as ModelParams;
      if (params.model === 'gemini-3.5-flash-lite') {
        return {
          generateContent: vi.fn().mockRejectedValue(new Error('Use local spec fallback')),
        } as never;
      }

      imageCalls.push({
        model: params.model,
        generationConfig: params.generationConfig as Record<string, unknown> | undefined,
      });

      if (params.model === 'gemini-nano-banana-3') {
        return {
          generateContent: vi.fn().mockRejectedValue(
            Object.assign(
              new Error(
                'AI: Error fetching from https://firebasevertexai.googleapis.com/v1beta/projects/antigravity-68c54/models/gemini-nano-banana-3:generateContent: [503 Service Unavailable] Overloaded (AI/fetch-error)',
              ),
              { customErrorData: { status: 503, statusText: 'Service Unavailable' } },
            ),
          ),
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

    const storyboard = await generateBibleVisualPanels({
      bookSlug: 'psalms',
      bookName: 'Psalms',
      chapter: 23,
      verses: PSALM_23_VERSES,
      mode: 'storyboard',
      verseStart: 1,
      verseEnd: 6,
      style: 'editorial-wash',
      aspectRatio: '9:16',
    });

    expect(storyboard.panels).toHaveLength(4);
    expect(storyboard.modelUsed).toBe('gemini-nano-banana-2.1');
    // Panel 1 tried NB3 (503) -> NB2.1 (success), then Panels 2-4 locked NB2.1 directly
    expect(imageCalls.map((c) => c.model)).toEqual([
      'gemini-nano-banana-3',
      'gemini-nano-banana-2.1',
      'gemini-nano-banana-2.1',
      'gemini-nano-banana-2.1',
      'gemini-nano-banana-2.1',
    ]);
    expect(imageCalls[0].generationConfig).toEqual({
      responseModalities: [ResponseModality.IMAGE],
      imageConfig: { aspectRatio: '9:16', imageSize: '1K' },
    });

    // Verify HTTP 429 prepayment-credits error preserves full AI Studio link without truncation
    vi.mocked(getGenerativeModel).mockImplementation((_ai, rawParams) => {
      const params = rawParams as ModelParams;
      if (params.model === 'gemini-3.5-flash-lite') {
        return {
          generateContent: vi.fn().mockRejectedValue(new Error('Use local spec fallback')),
        } as never;
      }
      return {
        generateContent: vi.fn().mockRejectedValue(
          Object.assign(
            new Error(
              'AI: Error fetching from https://firebasevertexai.googleapis.com/v1beta/projects/antigravity-68c54/models/gemini-nano-banana-3:generateContent: [429 Too Many Requests] Your prepayment credits are depleted. Please go to AI Studio at https://ai.studio/projects to manage your project and billing. (AI/fetch-error)',
            ),
            {
              customErrorData: {
                status: 429,
                statusText: 'Too Many Requests',
                errorDetails: [{ reason: 'RESOURCE_EXHAUSTED' }],
              },
            },
          ),
        ),
      } as never;
    });

    await expect(
      generateBibleVisualPanels({
        bookSlug: 'psalms',
        bookName: 'Psalms',
        chapter: 23,
        verses: PSALM_23_VERSES,
        mode: 'passage',
        verseStart: 1,
        verseEnd: 2,
        style: 'editorial-wash',
        aspectRatio: '16:9',
      }),
    ).rejects.toThrow(/HTTP 429 Too Many Requests · RESOURCE_EXHAUSTED.*https:\/\/ai\.studio\/projects/);
  });

  it('handles real @firebase/ai AIError(RESPONSE_ERROR) thrown by inlineDataParts() on NO_IMAGE fallback and IMAGE_SAFETY without leaking raw SDK strings', async () => {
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

    const noImageResp = { candidates: [{ finishReason: FinishReason.NO_IMAGE }] };
    const noImageAiError = new AIError(
      AIErrorCode.RESPONSE_ERROR,
      'Candidate was blocked due to NO_IMAGE. Response body stored in error.response',
      { response: noImageResp as never },
    );
    const safetyResp = { candidates: [{ finishReason: FinishReason.IMAGE_SAFETY }] };
    const safetyAiError = new AIError(
      AIErrorCode.RESPONSE_ERROR,
      'Candidate was blocked due to IMAGE_SAFETY. Response body stored in error.response',
      { response: safetyResp as never },
    );

    // 1. NB3 inlineDataParts() throws NO_IMAGE RESPONSE_ERROR -> clean fallback to NB2.1
    vi.mocked(getGenerativeModel).mockImplementation((_ai, rawParams) => {
      const params = rawParams as ModelParams;
      if (params.model === 'gemini-3.5-flash-lite') {
        return {
          generateContent: vi.fn().mockRejectedValue(new Error('Use local spec fallback')),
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

    const recovered = await generateBibleVisualPanels({
      bookSlug: 'psalms',
      bookName: 'Psalms',
      chapter: 23,
      verses: PSALM_23_VERSES,
      mode: 'passage',
      verseStart: 1,
      verseEnd: 2,
      style: 'editorial-wash',
      aspectRatio: '1:1',
    });
    expect(recovered.panels).toHaveLength(1);
    expect(recovered.modelUsed).toBe('gemini-nano-banana-2.1');

    // 2. All image candidates throw IMAGE_SAFETY RESPONSE_ERROR -> clean message without SDK leak
    vi.mocked(getGenerativeModel).mockImplementation((_ai, rawParams) => {
      const params = rawParams as ModelParams;
      if (params.model === 'gemini-3.5-flash-lite') {
        return {
          generateContent: vi.fn().mockRejectedValue(new Error('Use local spec fallback')),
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

    let caughtErr: Error | null = null;
    try {
      await generateBibleVisualPanels({
        bookSlug: 'psalms',
        bookName: 'Psalms',
        chapter: 23,
        verses: PSALM_23_VERSES,
        mode: 'passage',
        verseStart: 1,
        verseEnd: 2,
        style: 'editorial-wash',
        aspectRatio: '16:9',
      });
    } catch (e) {
      caughtErr = e as Error;
    }
    expect(caughtErr).not.toBeNull();
    expect(caughtErr?.message).toContain('[IMAGE_SAFETY] Image blocked by safety filter');
    expect(caughtErr?.message).not.toContain('Response body stored in error.response');
  });
});
