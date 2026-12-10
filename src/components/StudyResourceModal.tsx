import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import type {
  BiblePeopleIndexFile,
  BiblicalPersonProfile,
  BiblicalPlaceRecord,
  CuratedStudyResource,
} from '../data/types';
import { getCategoryLabel, parseAnchorChapter } from '../data/resourcesLoader';
import { useStore } from '../state/store';
import { MarkdownBlock } from './RichScriptureText';
import { StudyAtlasMap } from './StudyAtlasMap';
import { StudyChartViewer } from './StudyChartViewer';
import { StudyDiagramViewer } from './StudyDiagramViewer';
import { StudyProfileViewer } from './StudyProfileViewer';

export type ActiveStudyResourceItem =
  | { kind: 'curated'; resource: CuratedStudyResource }
  | { kind: 'profile'; person: BiblicalPersonProfile };

interface StudyResourceModalProps {
  item: ActiveStudyResourceItem | null;
  chapterPlaces?: BiblicalPlaceRecord[];
  versePlaceIds?: Set<string>;
  peopleIndex: BiblePeopleIndexFile | null;
  canGoBack?: boolean;
  onBack?: () => void;
  onClose: () => void;
  onSelectPerson: (person: BiblicalPersonProfile) => void;
  onOpenScripture: (ref: string) => void;
  onNavigateBible: (bookSlug: string, chapter: number, verse?: number) => void;
}

export const StudyResourceModal: React.FC<StudyResourceModalProps> = ({
  item,
  chapterPlaces = [],
  versePlaceIds,
  peopleIndex,
  canGoBack = false,
  onBack,
  onClose,
  onSelectPerson,
  onOpenScripture,
  onNavigateBible,
}) => {
  const { isItemSaved, toggleSavedItem, showToast } = useStore();
  const [imgZoom, setImgZoom] = useState(1);

  useEffect(() => {
    setImgZoom(1);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  if (!item) return null;

  const isProfile = item.kind === 'profile';
  const title = isProfile ? item.person.name : item.resource.title;
  const subtitle = isProfile ? item.person.title || item.person.era : item.resource.subtitle;
  const category = isProfile ? 'profile' : item.resource.category;
  const savedId = isProfile ? `res-profile-${item.person.id}` : `res-${item.resource.id}`;
  const saved = isItemSaved(savedId);

  const anchorTarget = isProfile
    ? {
        ...parseAnchorChapter(item.person.anchorChapterId),
        verse: item.person.anchorVerse,
        label: item.person.anchorRef,
      }
    : {
        ...parseAnchorChapter(item.resource.anchor.chapterId),
        verse: item.resource.anchor.verseStart,
        label: item.resource.anchor.label,
      };

  const handleToggleSave = () => {
    toggleSavedItem({
      id: savedId,
      kind: 'passage',
      title: `${getCategoryLabel(category)}: ${title}`,
      subtitle: `${anchorTarget.label}${subtitle ? ` · ${subtitle}` : ''}`,
      chapterId: isProfile ? item.person.anchorChapterId : item.resource.anchor.chapterId,
      verse: anchorTarget.verse,
    });
    showToast(saved ? 'Removed from Saved Study Resources' : 'Saved to Study Journal');
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="rcn-dialog-panel rcn-dialog-panel--wide"
        data-testid="study-resource-modal"
      >
        <div className="dialog-head no-print">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            {canGoBack && onBack && (
              <button
                type="button"
                className="icon-btn"
                aria-label="Back to Resources"
                onClick={onBack}
              >
                <ArrowLeft size={16} />
              </button>
            )}
            <div style={{ minWidth: 0 }}>
              <div className="chip-row" style={{ gap: 6, marginBottom: 3 }}>
                <span className="pill-badge pill-badge--gold">{getCategoryLabel(category)}</span>
                <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  {anchorTarget.label}
                </span>
              </div>
              <h3 style={{ fontSize: 22, lineHeight: 1.2 }}>{title}</h3>
            </div>
          </div>

          <button
            type="button"
            className="icon-btn"
            aria-label="Close Study Resource"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="dialog-body sres-modal-body">
          {isProfile ? (
            <StudyProfileViewer
              person={item.person}
              peopleIndex={peopleIndex}
              onSelectPerson={onSelectPerson}
              onSelectScripture={onOpenScripture}
              onJumpToAnchor={(chapterId, verse) => {
                const parsed = parseAnchorChapter(chapterId);
                onClose();
                onNavigateBible(parsed.bookSlug, parsed.chapter, verse);
              }}
            />
          ) : (
            <>
              {/* Scholarly Overview Prose with Live Clickable KJV References */}
              <div className="sres-prose-block">
                {item.resource.subtitle && (
                  <span className="eyebrow" style={{ color: 'var(--gold)', display: 'block', marginBottom: 6 }}>
                    {item.resource.subtitle}
                  </span>
                )}
                <div className="sres-summary">
                  <MarkdownBlock
                    text={item.resource.summary}
                    onOpenScripture={onOpenScripture}
                  />
                </div>
                {(item.resource.dimensions || item.resource.materialNote) && (
                  <div className="sres-specs">
                    {item.resource.dimensions && (
                      <div>
                        <span className="eyebrow">Dimensions</span>
                        <p>{item.resource.dimensions}</p>
                      </div>
                    )}
                    {item.resource.materialNote && (
                      <div>
                        <span className="eyebrow">Materials &amp; Craft</span>
                        <p>{item.resource.materialNote}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Category-Specific Interactive Visual Plate */}
              {item.resource.category === 'illustration' && item.resource.imageSrc && (
                <div className="sres-plate-wrap">
                  <div className="atlas-toolbar no-print">
                    <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                      Museum Study Plate · Click + / − to Inspect Detail
                    </span>
                    <div className="chip-row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Zoom out illustration"
                        onClick={() => setImgZoom((z) => Math.max(1, Number((z / 1.25).toFixed(2))))}
                      >
                        <Minus size={14} />
                      </button>
                      <span className="mono" style={{ fontSize: 11.5, minWidth: 40, textAlign: 'center' }}>
                        {Math.round(imgZoom * 100)}%
                      </span>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Zoom in illustration"
                        onClick={() => setImgZoom((z) => Math.min(2.5, Number((z * 1.25).toFixed(2))))}
                      >
                        <Plus size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Reset illustration zoom"
                        onClick={() => setImgZoom(1)}
                      >
                        <RotateCcw size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="sres-illustration-stage" data-testid="study-illustration-plate">
                    <img
                      src={item.resource.imageSrc}
                      alt={item.resource.title}
                      style={
                        imgZoom === 1
                          ? { width: 'auto', maxWidth: '100%', maxHeight: '355px', objectFit: 'contain' }
                          : { width: `${imgZoom * 100}%`, maxWidth: 'none' }
                      }
                    />
                  </div>
                </div>
              )}

              {item.resource.category === 'map' && item.resource.mapConfig && (
                <StudyAtlasMap
                  config={item.resource.mapConfig}
                  chapterPlaces={chapterPlaces}
                  versePlaceIds={versePlaceIds}
                  onSelectScripture={onOpenScripture}
                />
              )}

              {item.resource.category === 'diagram' && item.resource.diagramKey && (
                <StudyDiagramViewer
                  diagramKey={item.resource.diagramKey}
                  title={item.resource.title}
                  hotspots={item.resource.hotspots || []}
                  onSelectScripture={onOpenScripture}
                />
              )}

              {item.resource.category === 'chart' && item.resource.chartRows && (
                <StudyChartViewer
                  layout={item.resource.chartLayout || 'timeline'}
                  columns={item.resource.chartColumns}
                  rows={item.resource.chartRows}
                  onSelectScripture={onOpenScripture}
                />
              )}

              {/* Related Scripture Passages */}
              {item.resource.relatedAnchors.length > 0 && (
                <div className="sres-related-bar no-print">
                  <span className="eyebrow" style={{ marginRight: 6 }}>
                    Related Passages:
                  </span>
                  <div className="chip-row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="chip gold"
                      style={{ padding: '4px 10px', fontSize: 12 }}
                      onClick={() => onOpenScripture(item.resource.anchor.label)}
                    >
                      {item.resource.anchor.label}
                    </button>
                    {item.resource.relatedAnchors.map((anc) => (
                      <button
                        key={`${anc.chapterId}-${anc.label}`}
                        type="button"
                        className="chip"
                        style={{ padding: '4px 10px', fontSize: 12 }}
                        onClick={() => onOpenScripture(anc.label)}
                      >
                        {anc.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="dialog-foot no-print">
          <button
            type="button"
            className="btn ghost sm"
            style={{ marginRight: 'auto' }}
            onClick={() => {
              onClose();
              onNavigateBible(anchorTarget.bookSlug, anchorTarget.chapter, anchorTarget.verse);
            }}
          >
            <BookOpen size={14} /> Open {anchorTarget.label} in Study Bible
          </button>

          <button type="button" className="btn secondary sm" onClick={() => window.print()}>
            <Printer size={14} /> Print / PDF
          </button>

          <button type="button" className="btn sm" onClick={handleToggleSave}>
            {saved ? (
              <>
                <BookmarkCheck size={14} /> Saved
              </>
            ) : (
              <>
                <Bookmark size={14} /> Save to Journal
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
