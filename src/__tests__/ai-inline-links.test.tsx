import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScriptureModal } from '../components/ScriptureModal';
import type { BibleBookData, BibleTeachingsIndexFile } from '../data/types';
import {
  type CitedClipRef,
  extractScripturesFromMarkdown,
  parseInlineAiTokens,
  stripAiTokensForPlainText,
} from '../services/aiInlineParser';
import { StoreProvider } from '../state/store';
import { AskTeachersView } from '../views/AskTeachersView';
import { WatchView } from '../views/WatchView';

const COMPILED_INDEX = JSON.parse(
  fs.readFileSync(
    path.join(process.cwd(), 'public', 'data', 'bible', 'teachings-index.json'),
    'utf8',
  ),
) as BibleTeachingsIndexFile;

const OBADIAH_BOOK = JSON.parse(
  fs.readFileSync(
    path.join(process.cwd(), 'public', 'data', 'bible', 'books', 'obadiah.json'),
    'utf8',
  ),
) as BibleBookData;

const SAMPLE_CLIPS: CitedClipRef[] = [
  {
    videoId: 'qfidaD8ta5s',
    seconds: 830,
    clipEnd: 885,
    teacher: 'Apostle Daniel Ogidi',
    title: 'How to Hear God Clearly',
    lessonId: 'hear-god-clearly',
  },
  {
    videoId: 'r02Tub8G0ec',
    seconds: 1200,
    clipEnd: 1255,
    teacher: 'Apostle Gideon Odoma',
    title: 'Total Deliverance',
    lessonId: 'total-deliverance',
  },
];

describe('AI Inline Bible Overlays & Grounded In-App Video Deep Links', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('tokenizes grounded [[clip:N]], [[Ref]], plain KJV refs inside bold, and matched timestamps without false positives', () => {
    const line =
      'In **Romans 12:1-2** and [[Ezekiel 8]], Apostle Daniel Ogidi [[clip:1]] teaches about Acts of mercy and Mark 2 points (13:50) plus hallucinated [[clip:99]].';
    const tokens = parseInlineAiTokens(line, SAMPLE_CLIPS);

    const flat = (list: typeof tokens): typeof tokens =>
      list.flatMap((t) =>
        t.type === 'bold' || t.type === 'italic' ? flat(t.children) : [t],
      );
    const leaves = flat(tokens);

    const scriptures = leaves.filter((t) => t.type === 'scripture');
    expect(scriptures.map((s) => s.ref)).toEqual(['Romans 12:1-2', 'Ezekiel 8']);

    // Both [[clip:1]] and matched (13:50) == 830s resolve to index 0; [[clip:99]] is stripped
    const clips = leaves.filter((t) => t.type === 'clip');
    expect(clips).toHaveLength(2);
    expect(clips[0].clipIndex).toBe(0);
    expect(clips[1].clipIndex).toBe(0);

    // "Acts of mercy" and "Mark 2 points" remain plain text (no false scripture match)
    const plainText = leaves
      .filter((t) => t.type === 'text')
      .map((t) => t.value)
      .join('');
    expect(plainText).toContain('Acts of mercy');
    expect(plainText).toContain('Mark 2 points');
    expect(plainText).not.toContain('clip:99');
  });

  it('sanitizes [[clip:N]] and [[Ref]] tokens cleanly for Copy & Journal saves and extracts all cited scriptures', () => {
    const md =
      'Anchor in **[[Obadiah 1:17]]** and Ephesians 2:8-9 [[clip:1]] — verify [[clip:2|20:00 clip]].';
    const clean = stripAiTokensForPlainText(md, SAMPLE_CLIPS);
    expect(clean).not.toContain('[[');
    expect(clean).toContain('Obadiah 1:17');
    expect(clean).toContain('(13:50 · How to Hear God Clearly)');
    expect(clean).toContain('(20:00 clip)');

    const extracted = extractScripturesFromMarkdown(md);
    expect(extracted.map((s) => s.ref)).toEqual(['Obadiah 1:17', 'Ephesians 2:8-9']);
  });

  it('renders interactive inline .sref and .vref pills in AskTeachersView (Offline RAG) and triggers overlay + top-docked video', async () => {
    const onOpenScripture = vi.fn();
    const onDockVideo = vi.fn();
    const onOpenWatch = vi.fn();

    render(
      <StoreProvider>
        <AskTeachersView
          onClearPendingPrompt={vi.fn()}
          onSelectThread={vi.fn()}
          onOpenScripture={onOpenScripture}
          onOpenLesson={vi.fn()}
          onOpenWatch={onOpenWatch}
          onDockVideo={onDockVideo}
        />
      </StoreProvider>,
    );

    // Switch to Offline RAG Only so tests never touch network
    fireEvent.click(screen.getByRole('button', { name: /Live AI: On/i }));
    expect(screen.getByRole('button', { name: /Offline RAG Only/i })).toBeInTheDocument();

    // Run the Obadiah 1:17 starter prompt
    fireEvent.click(screen.getByRole('button', { name: /Obadiah 1:17 Deliverance/i }));

    await waitFor(() => {
      expect(screen.getByText(/Local RAG · Grounded Offline/i)).toBeInTheDocument();
    });

    // Click an inline Bible reference (.sref) inside the rendered AI answer
    const inlineSrefs = document.querySelectorAll('button.sref');
    expect(inlineSrefs.length).toBeGreaterThan(0);
    fireEvent.click(inlineSrefs[0]);
    expect(onOpenScripture).toHaveBeenCalledTimes(1);

    // Click an inline grounded video deep-link pill (.vref) inside the rendered AI answer
    const inlineVrefs = document.querySelectorAll('button.vref');
    expect(inlineVrefs.length).toBeGreaterThan(0);
    fireEvent.click(inlineVrefs[0]);
    expect(onDockVideo).toHaveBeenCalledTimes(1);
    expect(onDockVideo.mock.calls[0][0]).toMatchObject({
      from: 'ask',
    });

    // Expand the first inline VideoPlayer clip card and click its in-app "Watch with outline" button
    const clipPosters = document.querySelectorAll('button.clip-poster');
    expect(clipPosters.length).toBeGreaterThan(0);
    fireEvent.click(clipPosters[0]);

    const watchOutlineBtn = screen.getByRole('button', { name: /Watch with outline/i });
    fireEvent.click(watchOutlineBtn);
    expect(onOpenWatch).toHaveBeenCalledTimes(1);
  });

  it('renders KJV text, Copy verse, and Taught in RCN Academy preview inside ScriptureModal', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('teachings-index.json')) {
        return Promise.resolve(new Response(JSON.stringify(COMPILED_INDEX), { status: 200 }));
      }
      if (url.includes('books/obadiah.json')) {
        return Promise.resolve(new Response(JSON.stringify(OBADIAH_BOOK), { status: 200 }));
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });

    const onOpenInBible = vi.fn();
    render(
      <ScriptureModal
        scriptureRef="Obadiah 1:17"
        onClose={vi.fn()}
        onOpenInBible={onOpenInBible}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/upon mount Zion shall be deliverance/i)).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(screen.getByText(/Taught in RCN Academy/i)).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: /Copy verse/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Open in Study Bible/i }));
    expect(onOpenInBible).toHaveBeenCalledWith('obadiah', 1, 17);
  });

  it('displays Back to Ask Teachers breadcrumb and auto-expands the moment matching initialSeconds in WatchView', () => {
    const onBackOrigin = vi.fn();
    render(
      <StoreProvider>
        <WatchView
          videoId="qfidaD8ta5s"
          initialSeconds={830}
          originFrom="ask"
          onBackOrigin={onBackOrigin}
          onOpenLesson={vi.fn()}
          onOpenScripture={vi.fn()}
          onAskPrompt={vi.fn()}
        />
      </StoreProvider>,
    );

    const backBtn = screen.getByRole('button', { name: /← Back to Ask Teachers/i });
    expect(backBtn).toBeInTheDocument();
    // Moment at 830s ("The Warfare of the Mind") should be auto-expanded showing its summary
    expect(
      screen.getByText(/Inspecting the arena where divine signals are processed/i),
    ).toBeInTheDocument();

    fireEvent.click(backBtn);
    expect(onBackOrigin).toHaveBeenCalledTimes(1);
  });
});
