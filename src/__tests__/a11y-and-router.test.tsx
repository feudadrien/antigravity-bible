import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VideoPlayer } from '../components/VideoPlayer';
import { findBook, parseScriptureRef } from '../data/bibleLoader';
import { useModalDialog } from '../hooks/useModalDialog';
import { getDocumentTitle, parseRoute, serializeRoute } from '../router/router';

describe('Router, Scripture Parser, VideoPlayer Stability & Modal Dialog A11y', () => {
  afterEach(() => {
    delete window.YT;
    vi.restoreAllMocks();
  });

  it('handles malformed URLs without throwing URIError, maps /paths to home#paths, maps unknown routes to not-found, and builds parameterized Bible titles', () => {
    expect(() => parseRoute('/bible/%E0%A4%A', '')).not.toThrow();
    expect(parseRoute('/bible/%E0%A4%A', '')).toMatchObject({
      name: 'bible',
      bookSlug: '%E0%A4%A',
      chapter: 1,
    });

    expect(() => parseRoute('/ask/%ZZ', '')).not.toThrow();
    expect(parseRoute('/ask/%ZZ', '')).toEqual({
      name: 'ask',
      threadId: '%ZZ',
    });

    const pathsRoute = parseRoute('/paths', '');
    expect(pathsRoute).toEqual({ name: 'home', hash: 'paths' });
    expect(serializeRoute(pathsRoute)).toBe('/#paths');

    const unknownRoute = parseRoute('/nonexistent/page', '');
    expect(unknownRoute).toEqual({ name: 'not-found', path: '/nonexistent/page' });
    expect(getDocumentTitle(unknownRoute)).toContain('Page Not Found');

    const psalm23Title = getDocumentTitle({
      name: 'bible',
      bookSlug: 'psalms',
      chapter: 23,
    });
    expect(psalm23Title).toContain('Psalms 23 (KJV)');

    const psalm23Verse1Title = getDocumentTitle({
      name: 'bible',
      bookSlug: 'psalms',
      chapter: 23,
      verse: 1,
    });
    expect(psalm23Verse1Title).toContain('Psalms 23:1 (KJV)');
  });

  it('parses dotted and compact scripture abbreviations accurately while rejecting ambiguous short book prefixes', () => {
    const rom = parseScriptureRef('Rom. 8:28');
    expect(rom).toMatchObject({
      bookSlug: 'romans',
      bookName: 'Romans',
      chapter: 8,
      verseStart: 28,
      verseEnd: 28,
    });

    const corSpaced = parseScriptureRef('1 Cor. 13:4');
    expect(corSpaced).toMatchObject({
      bookSlug: '1-corinthians',
      bookName: '1 Corinthians',
      chapter: 13,
      verseStart: 4,
      verseEnd: 4,
    });

    const corCompact = parseScriptureRef('1cor 13:4');
    expect(corCompact).toMatchObject({
      bookSlug: '1-corinthians',
      bookName: '1 Corinthians',
      chapter: 13,
      verseStart: 4,
      verseEnd: 4,
    });

    expect(findBook('A')).toBeNull();
    expect(findBook('He')).toBeNull();
  });

  it('does not destroy or recreate YT.Player when onTimeUpdate callback identity changes on re-render', async () => {
    const destroySpy = vi.fn();
    const playerCtorSpy = vi.fn().mockImplementation(function MockYTPlayer() {
      return {
        seekTo: vi.fn(),
        playVideo: vi.fn(),
        getCurrentTime: vi.fn(() => 42),
        destroy: destroySpy,
      };
    });

    window.YT = {
      Player: playerCtorSpy as unknown as NonNullable<typeof window.YT>['Player'],
      PlayerState: { ENDED: 0, PLAYING: 1 },
    };

    const cb1 = vi.fn();
    const cb2 = vi.fn();

    const { rerender, unmount } = render(
      <VideoPlayer
        videoId="qfidaD8ta5s"
        startSeconds={10}
        title="How to Hear God Clearly"
        initiallyExpanded={true}
        onTimeUpdate={cb1}
      />,
    );

    await waitFor(() => {
      expect(playerCtorSpy).toHaveBeenCalledTimes(1);
    });
    expect(destroySpy).not.toHaveBeenCalled();

    // Re-render with a fresh onTimeUpdate callback identity
    rerender(
      <VideoPlayer
        videoId="qfidaD8ta5s"
        startSeconds={10}
        title="How to Hear God Clearly"
        initiallyExpanded={true}
        onTimeUpdate={cb2}
      />,
    );

    expect(playerCtorSpy).toHaveBeenCalledTimes(1);
    expect(destroySpy).not.toHaveBeenCalled();

    unmount();
    expect(destroySpy).toHaveBeenCalledTimes(1);
  });

  it('moves focus into dialog on open, closes only the top-most stacked dialog on Escape (LIFO), and restores focus to trigger on close', () => {
    const onClosePrimary = vi.fn();
    const onCloseSecondary = vi.fn();

    const StackedModalHarness: React.FC = () => {
      const [primaryOpen, setPrimaryOpen] = React.useState(false);
      const [secondaryOpen, setSecondaryOpen] = React.useState(false);

      const primaryRef = useModalDialog(primaryOpen, () => {
        onClosePrimary();
        setPrimaryOpen(false);
      });
      const secondaryRef = useModalDialog(secondaryOpen, () => {
        onCloseSecondary();
        setSecondaryOpen(false);
      });

      return (
        <div>
          <button type="button" onClick={() => setPrimaryOpen(true)}>
            Open Primary Modal
          </button>

          {primaryOpen && (
            <div ref={primaryRef} role="dialog" aria-label="Primary Dialog">
              <button type="button" onClick={() => setSecondaryOpen(true)}>
                Open Secondary Modal
              </button>
              <button type="button" onClick={() => setPrimaryOpen(false)}>
                Close Primary
              </button>
            </div>
          )}

          {secondaryOpen && (
            <div ref={secondaryRef} role="dialog" aria-label="Secondary Dialog">
              <button type="button" onClick={() => setSecondaryOpen(false)}>
                Close Secondary
              </button>
            </div>
          )}
        </div>
      );
    };

    render(<StackedModalHarness />);

    const primaryTrigger = screen.getByRole('button', { name: 'Open Primary Modal' });
    primaryTrigger.focus();
    expect(document.activeElement).toBe(primaryTrigger);

    // Open primary modal -> focus moves inside primary dialog
    fireEvent.click(primaryTrigger);
    const openSecondaryBtn = screen.getByRole('button', { name: 'Open Secondary Modal' });
    expect(document.activeElement).toBe(openSecondaryBtn);

    // Open secondary modal on top -> focus moves inside secondary dialog
    fireEvent.click(openSecondaryBtn);
    const closeSecondaryBtn = screen.getByRole('button', { name: 'Close Secondary' });
    expect(document.activeElement).toBe(closeSecondaryBtn);

    // First Escape closes ONLY the top-most (secondary) modal and restores focus to its trigger
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCloseSecondary).toHaveBeenCalledTimes(1);
    expect(onClosePrimary).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Secondary Dialog' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Primary Dialog' })).toBeInTheDocument();
    expect(document.activeElement).toBe(openSecondaryBtn);

    // Second Escape closes the primary modal and restores focus to the original trigger
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClosePrimary).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: 'Primary Dialog' })).toBeNull();
    expect(document.activeElement).toBe(primaryTrigger);
  });
});
