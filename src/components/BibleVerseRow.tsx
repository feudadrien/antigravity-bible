import React from 'react';
import { BarChart3, Compass, Frame, Layers, MapPin, Volume2 } from 'lucide-react';
import { getCategoryLabel } from '../data/resourcesLoader';
import type {
  BibleVerse,
  CuratedStudyResource,
  HighlightCategory,
  PhraseHighlight,
} from '../data/types';

export interface BibleVerseRowProps {
  verse: BibleVerse;
  chapterId: string;
  bookName: string;
  chapter: number;
  layout: 'verse' | 'paragraph';
  fontSizePx: number;
  isSelected: boolean;
  isSpeaking: boolean;
  speakingSpeaker?: string;
  isTaught: boolean;
  highlight?: HighlightCategory;
  hasNote: boolean;
  phrases: PhraseHighlight[];
  wordStudyEnabled: boolean;
  activeStrongsCode?: string;
  primaryCurated?: CuratedStudyResource;
  geoLabel?: string;
  geoTitle?: string;
  hasDynamicMap: boolean;
  onSelectVerse: (verseNum: number) => void;
  onSelectWord: (code: string, surfaceWord: string, verseNum: number) => void;
  onVerseMouseUp: (verse: BibleVerse) => void;
  onOpenCurated: (verseNum: number, resource: CuratedStudyResource) => void;
  onOpenGeoMap: (verseNum: number) => void;
}

interface PhraseRange {
  start: number;
  end: number;
  category: HighlightCategory;
}

function buildPhraseRanges(text: string, phrases: PhraseHighlight[]): PhraseRange[] {
  if (phrases.length === 0) return [];
  const rawRanges: PhraseRange[] = [];
  for (const ph of phrases) {
    let s = ph.startOffset;
    let e = ph.endOffset;
    if (s == null || e == null || s < 0 || e > text.length) {
      const foundIdx = text.indexOf(ph.text);
      if (foundIdx >= 0) {
        s = foundIdx;
        e = foundIdx + ph.text.length;
      }
    }
    if (s != null && e != null && e > s) {
      rawRanges.push({ start: s, end: e, category: ph.category });
    }
  }
  if (rawRanges.length === 0) return [];
  rawRanges.sort((a, b) => a.start - b.start);

  // Deduplicate overlapping ranges so cursor always moves monotonically forward
  const nonOverlapping: PhraseRange[] = [];
  let lastEnd = 0;
  for (const r of rawRanges) {
    if (r.start < lastEnd) continue;
    nonOverlapping.push(r);
    lastEnd = r.end;
  }
  return nonOverlapping;
}

function renderTextSliceWithMarks(
  sliceText: string,
  sliceStart: number,
  ranges: PhraseRange[],
  keyPrefix: string,
): React.ReactNode {
  if (ranges.length === 0) return sliceText;
  const sliceEnd = sliceStart + sliceText.length;
  const nodes: React.ReactNode[] = [];
  let cursor = sliceStart;

  for (let i = 0; i < ranges.length; i += 1) {
    const r = ranges[i];
    if (r.end <= cursor) continue;
    if (r.start >= sliceEnd) break;

    const overlapStart = Math.max(cursor, r.start);
    const overlapEnd = Math.min(sliceEnd, r.end);

    if (overlapStart > cursor) {
      nodes.push(sliceText.slice(cursor - sliceStart, overlapStart - sliceStart));
    }
    if (overlapEnd > overlapStart) {
      nodes.push(
        <mark
          key={`${keyPrefix}-m-${i}`}
          className={`bb-phrase-mark bb-phrase-mark--${r.category}`}
        >
          {sliceText.slice(overlapStart - sliceStart, overlapEnd - sliceStart)}
        </mark>,
      );
    }
    cursor = overlapEnd;
  }

  if (nodes.length === 0) return sliceText;
  if (cursor < sliceEnd) {
    nodes.push(sliceText.slice(cursor - sliceStart));
  }
  return nodes;
}

function renderVerseContent(
  verse: BibleVerse,
  phrases: PhraseHighlight[],
  wordStudyEnabled: boolean,
  activeStrongsCode: string | undefined,
): React.ReactNode {
  const ranges = buildPhraseRanges(verse.text, phrases);

  if (wordStudyEnabled && verse.tokens && verse.tokens.length > 0) {
    let charOffset = 0;
    return verse.tokens.map((tok, idx) => {
      const tokText = tok.t;
      let tokStart = charOffset;
      if (ranges.length > 0 && tokText.length > 0) {
        const found = verse.text.indexOf(tokText, charOffset);
        if (found >= 0) {
          tokStart = found;
        }
      }
      charOffset = tokStart + tokText.length;

      const inner = renderTextSliceWithMarks(tokText, tokStart, ranges, `t${idx}`);
      const code = tok.s?.[0];
      if (!code) {
        return <React.Fragment key={idx}>{inner}</React.Fragment>;
      }
      const active = activeStrongsCode === code;
      return (
        <button
          key={idx}
          type="button"
          className={`bb-word ${active ? 'active' : ''}`}
          data-strongs={code}
          data-word={tokText.trim()}
        >
          {inner}
        </button>
      );
    });
  }

  if (ranges.length === 0) return verse.text;
  return renderTextSliceWithMarks(verse.text, 0, ranges, 'p');
}

const BibleVerseRowInner: React.FC<BibleVerseRowProps> = ({
  verse,
  chapterId,
  bookName,
  chapter,
  layout,
  fontSizePx,
  isSelected,
  isSpeaking,
  speakingSpeaker,
  isTaught,
  highlight,
  hasNote,
  phrases,
  wordStudyEnabled,
  activeStrongsCode,
  primaryCurated,
  geoLabel,
  geoTitle,
  hasDynamicMap,
  onSelectVerse,
  onSelectWord,
  onVerseMouseUp,
  onOpenCurated,
  onOpenGeoMap,
}) => {
  const showGeoBadge = !primaryCurated && Boolean(geoLabel) && hasDynamicMap;

  const handleContainerClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    const wordBtn = target?.closest?.('button[data-strongs]') as HTMLButtonElement | null;
    if (wordBtn && wordBtn.dataset.strongs) {
      e.stopPropagation();
      onSelectWord(wordBtn.dataset.strongs, wordBtn.dataset.word || wordBtn.textContent?.trim() || '', verse.v);
      return;
    }
    onSelectVerse(verse.v);
  };

  const verseButtonLabel = `${bookName} ${chapter}:${verse.v}${
    isTaught ? ', taught in Academy' : ''
  }${highlight ? `, highlighted as ${highlight}` : ''}${hasNote ? ', has study note' : ''}`;

  const srCues = (
    <>
      {isTaught && <span className="sr-only"> (Taught in Academy)</span>}
      {highlight && <span className="sr-only"> (Highlighted: {highlight})</span>}
    </>
  );

  const inlineBadges = (
    <>
      {isSpeaking && speakingSpeaker && (
        <span
          className="bb-speaking-badge"
          data-testid="bible-speaking-badge"
          title={`Currently reading aloud (${speakingSpeaker})`}
        >
          <Volume2 size={11} aria-hidden="true" />
          <span>{speakingSpeaker}</span>
        </span>
      )}
      {primaryCurated && (
        <button
          type="button"
          className="bb-visual-pill"
          title={`Open ${getCategoryLabel(primaryCurated.category)}: ${primaryCurated.title}`}
          onClick={(e) => {
            e.stopPropagation();
            onOpenCurated(verse.v, primaryCurated);
          }}
        >
          {primaryCurated.category === 'illustration' ? (
            <Frame size={11} aria-hidden="true" />
          ) : primaryCurated.category === 'diagram' ? (
            <Layers size={11} aria-hidden="true" />
          ) : primaryCurated.category === 'map' ? (
            <Compass size={11} aria-hidden="true" />
          ) : (
            <BarChart3 size={11} aria-hidden="true" />
          )}
          <span>
            {primaryCurated.category === 'illustration'
              ? 'Illustration'
              : primaryCurated.category === 'diagram'
                ? 'Diagram'
                : primaryCurated.category === 'map'
                  ? 'Map'
                  : 'Timeline'}
          </span>
        </button>
      )}
      {showGeoBadge && geoLabel && (
        <button
          type="button"
          className="bb-visual-pill bb-visual-pill--map"
          title={geoTitle || `Map sites in v.${verse.v}`}
          onClick={(e) => {
            e.stopPropagation();
            onOpenGeoMap(verse.v);
          }}
        >
          <MapPin size={11} aria-hidden="true" />
          <span>{geoLabel}</span>
        </button>
      )}
      {hasNote && (
        <span
          className="pill-badge pill-badge--primary"
          style={{ marginLeft: 8, verticalAlign: 'middle' }}
        >
          Note
        </span>
      )}
    </>
  );

  if (layout === 'paragraph') {
    return (
      <span
        data-bible-verse={`${chapterId}:${verse.v}`}
        onClick={handleContainerClick}
        onMouseUp={() => onVerseMouseUp(verse)}
        style={{
          background: highlight ? `var(--hl-${highlight}-bg)` : undefined,
          cursor: 'pointer',
          borderRadius: 4,
          padding: '1px 2px',
        }}
        className={`${isTaught ? 'bb-taught-line' : ''} ${isSelected ? 'bb-verse--selected-inline' : ''} ${isSpeaking ? 'bb-verse--speaking-inline' : ''}`}
      >
        <button
          type="button"
          className={`bb-vnum bb-vnum--inline ${isTaught ? 'bb-vnum--taught' : ''}`}
          aria-pressed={isSelected}
          aria-label={verseButtonLabel}
          onClick={(e) => {
            e.stopPropagation();
            onSelectVerse(verse.v);
          }}
        >
          {verse.v}
        </button>
        {renderVerseContent(verse, phrases, wordStudyEnabled, activeStrongsCode)}
        {srCues}
        {inlineBadges}{' '}
      </span>
    );
  }

  return (
    <div
      data-bible-verse={`${chapterId}:${verse.v}`}
      className={`bb-verse ${isSelected ? 'selected' : ''} ${isSpeaking ? 'bb-verse--speaking' : ''} ${highlight ? `hl-${highlight}` : ''}`}
      style={{ fontFamily: 'var(--serif)', fontSize: fontSizePx, lineHeight: 1.66 }}
      onClick={handleContainerClick}
      onMouseUp={() => onVerseMouseUp(verse)}
    >
      <button
        type="button"
        className={`bb-vnum ${isTaught ? 'bb-vnum--taught' : ''}`}
        aria-pressed={isSelected}
        aria-label={verseButtonLabel}
        onClick={(e) => {
          e.stopPropagation();
          onSelectVerse(verse.v);
        }}
      >
        {verse.v}
      </button>
      <span className={isTaught ? 'bb-taught-line' : ''}>
        {renderVerseContent(verse, phrases, wordStudyEnabled, activeStrongsCode)}
      </span>
      {srCues}
      {inlineBadges}
    </div>
  );
};

export const BibleVerseRow = React.memo(BibleVerseRowInner);
