import fs from 'node:fs';
import path from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BibleBookData, BibleTeachingsIndexFile } from '../data/types';
import {
  TTS_REQUEST_TIMEOUT_MS,
  TTS_TRANSIENT_RETRIES,
  buildAudioBlobCacheKey,
  buildTtsTranscriptInput,
  withTtsTimeout,
} from '../services/bibleAudioTts';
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

function mockBibleFetch() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = String(input);
    if (url.includes('teachings-index.json')) {
      return Promise.resolve(new Response(JSON.stringify(COMPILED_INDEX), { status: 200 }));
    }
    if (url.includes('books/ephesians.json')) {
      return Promise.resolve(new Response(JSON.stringify(EPHESIANS_BOOK), { status: 200 }));
    }
    return Promise.resolve(new Response('{}', { status: 404 }));
  });
}

function renderEphesians() {
  return render(
    <StoreProvider>
      <BibleView
        bookSlug="ephesians"
        chapter={2}
        selectedVerse={8}
        onNavigateBible={vi.fn()}
        onOpenLesson={vi.fn()}
        onAskPrompt={vi.fn()}
        onDockVideo={vi.fn()}
        onOpenWatch={vi.fn()}
      />
    </StoreProvider>,
  );
}

function mockViewport(mobile: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: mobile && query.includes('max-width'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('AI narrator transcript hygiene & TTS reliability', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('never speaks instruction prefixes or stage directions, but keeps KJV text verbatim', () => {
    const base = { id: 't-1', verseNum: 1, speaker: 'Narrator', role: 'narrator' as const, style: 'reverent' };

    expect(
      buildTtsTranscriptInput({
        ...base,
        text: 'Speak the following in a calm, reverent tone: In the beginning was the Word.',
      }),
    ).toBe('In the beginning was the Word.');

    expect(
      buildTtsTranscriptInput({
        ...base,
        text: 'Read this passage slowly: [softly] The LORD is my shepherd; I shall not want.',
      }),
    ).toBe('The LORD is my shepherd; I shall not want.');

    expect(
      buildTtsTranscriptInput({ ...base, text: '"Jesus wept."' }),
    ).toBe('Jesus wept.');

    // Genuine KJV wording that happens to start with "Speak" must stay untouched.
    const kjv = 'Speak unto the children of Israel, that they bring me an offering.';
    expect(buildTtsTranscriptInput({ ...base, text: kjv })).toBe(kjv);
  });

  it('bumps the audio cache namespace so stale v1/v2 clips with spoken instructions are not replayed', () => {
    expect(buildAudioBlobCacheKey('john-3', 'classic-deep', 'ai-narrator', 't-9')).toBe(
      'tts:v3:john-3:classic-deep:ai-narrator:t-9',
    );
    expect(TTS_REQUEST_TIMEOUT_MS).toBeGreaterThanOrEqual(10_000);
    expect(TTS_TRANSIENT_RETRIES).toBeGreaterThanOrEqual(1);
  });

  it('withTtsTimeout resolves fast tasks, rejects hung requests, and honours abort', async () => {
    await expect(withTtsTimeout(Promise.resolve('ok'), 1000)).resolves.toBe('ok');

    vi.useFakeTimers();
    const hung = withTtsTimeout(new Promise<string>(() => {}), 500);
    const hungAssertion = expect(hung).rejects.toThrow(/timeout/i);
    await vi.advanceTimersByTimeAsync(600);
    await hungAssertion;
    vi.useRealTimers();

    const controller = new AbortController();
    const aborted = withTtsTimeout(new Promise<string>(() => {}), 10_000, controller.signal);
    controller.abort();
    await expect(aborted).rejects.toThrow(/cancel/i);
  });
});

describe('Bible header Study Overlay toggles (regression: Word study could not be disabled)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('shows an always-visible overlay strip with Teachings, Visuals and Word study toggles', async () => {
    mockViewport(false);
    mockBibleFetch();
    renderEphesians();

    const strip = await screen.findByTestId('bb-overlay-strip');
    expect(within(strip).getByTestId('bb-overlay-toggle-teachings')).toBeInTheDocument();
    expect(within(strip).getByTestId('bb-overlay-toggle-visuals')).toBeInTheDocument();
    expect(within(strip).getByTestId('bb-overlay-toggle-word-study')).toBeInTheDocument();
  });

  it('turns Word study ON and OFF in one tap each, adding and removing tappable word links', async () => {
    mockViewport(false);
    mockBibleFetch();
    const { container } = renderEphesians();

    const wordToggle = await screen.findByTestId('bb-overlay-toggle-word-study');
    await waitFor(() => {
      expect(container.querySelectorAll('.bb-verse, [data-verse]').length).toBeGreaterThan(0);
    });

    // Default is OFF → no word links
    expect(wordToggle).toHaveAttribute('aria-pressed', 'false');
    expect(container.querySelectorAll('.bb-word').length).toBe(0);

    // ON
    fireEvent.click(wordToggle);
    await waitFor(() => {
      expect(screen.getByTestId('bb-overlay-toggle-word-study')).toHaveAttribute('aria-pressed', 'true');
    });
    expect(screen.getByTestId('bb-overlay-toggle-word-study')).toHaveAccessibleName('Word study: On');
    await waitFor(() => {
      expect(container.querySelectorAll('.bb-word').length).toBeGreaterThan(0);
    });

    // OFF again (the regression)
    fireEvent.click(screen.getByTestId('bb-overlay-toggle-word-study'));
    await waitFor(() => {
      expect(screen.getByTestId('bb-overlay-toggle-word-study')).toHaveAttribute('aria-pressed', 'false');
    });
    expect(screen.getByTestId('bb-overlay-toggle-word-study')).toHaveAccessibleName('Word study: Off');
    expect(container.querySelectorAll('.bb-word').length).toBe(0);
  });

  it("toggles Apostles' Teachings off and back on from the strip", async () => {
    mockViewport(false);
    mockBibleFetch();
    renderEphesians();

    const teachings = await screen.findByTestId('bb-overlay-toggle-teachings');
    const initial = teachings.getAttribute('aria-pressed');
    fireEvent.click(teachings);
    await waitFor(() => {
      expect(screen.getByTestId('bb-overlay-toggle-teachings').getAttribute('aria-pressed')).not.toBe(
        initial,
      );
    });
    fireEvent.click(screen.getByTestId('bb-overlay-toggle-teachings'));
    await waitFor(() => {
      expect(screen.getByTestId('bb-overlay-toggle-teachings').getAttribute('aria-pressed')).toBe(initial);
    });
  });

  it('mobile study sheet has handle/head/body and its Word study panel switch can turn the overlay off', async () => {
    mockViewport(true);
    mockBibleFetch();
    renderEphesians();

    const fab = await screen.findByRole('button', { name: /Open study inspector for Ephesians 2:8/i });
    expect(fab).toHaveTextContent('Study 2:8');
    fireEvent.click(fab);

    const sheet = await screen.findByTestId('bb-mobile-sheet');
    expect(sheet.querySelector('.bb-mobile-sheet-handle')).not.toBeNull();
    expect(sheet.querySelector('.bb-mobile-sheet-head')).not.toBeNull();
    expect(sheet.querySelector('.bb-mobile-sheet-body')).not.toBeNull();

    // Turn Word study ON from the header strip, then OFF from the sheet's panel switch
    fireEvent.click(screen.getByTestId('bb-overlay-toggle-word-study'));
    await waitFor(() => {
      expect(screen.getByTestId('bb-overlay-toggle-word-study')).toHaveAttribute('aria-pressed', 'true');
    });

    fireEvent.click(within(sheet).getByRole('tab', { name: /Word/i }));
    const panelToggle = await within(sheet).findByTestId('bb-word-study-panel-toggle');
    expect(panelToggle).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(panelToggle);
    await waitFor(() => {
      expect(screen.getByTestId('bb-overlay-toggle-word-study')).toHaveAttribute('aria-pressed', 'false');
    });
    expect(within(sheet).getByText(/Word study is off/i)).toBeInTheDocument();
  });
});
