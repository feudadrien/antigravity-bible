import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Cloud,
  Download,
  Loader2,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BiblePeopleIndexFile,
  BiblicalPersonProfile,
  BiblicalPlaceRecord,
  CuratedStudyResource,
  CustomStudyResourceRecord,
  StudyDiagramHotspot,
} from '../data/types';
import { getCategoryLabel, parseAnchorChapter } from '../data/resourcesLoader';
import { useModalDialog } from '../hooks/useModalDialog';
import {
  deleteSharedStudyPlate,
  ensureAnonymousAuthUid,
  getCachedAnonymousUid,
  loadStudyPlateImageUrl,
  updateSharedStudyPlate,
} from '../services/sharedStudyPlateStore';
import {
  refineStudyPlateResource,
  type StudyPlateProgress,
} from '../services/studyPlateGeneratorAi';
import { useStore } from '../state/store';
import { MarkdownBlock } from './RichScriptureText';
import { StudyAnnotatedImageViewer } from './StudyAnnotatedImageViewer';
import { StudyAtlasMap } from './StudyAtlasMap';
import { StudyChartViewer } from './StudyChartViewer';
import { StudyDiagramViewer } from './StudyDiagramViewer';
import { StudyProfileViewer } from './StudyProfileViewer';

export type ActiveStudyResourceItem =
  | { kind: 'curated'; resource: CuratedStudyResource }
  | { kind: 'profile'; person: BiblicalPersonProfile };

function isSafeDownloadImageUrl(url: string): boolean {
  return (
    url.startsWith('https://') ||
    (url.startsWith('/') && !url.startsWith('//')) ||
    url.startsWith('blob:') ||
    /^data:image\/(webp|jpeg|png);base64,/i.test(url)
  );
}

interface StudyResourceModalProps {
  item: ActiveStudyResourceItem | null;
  chapterPlaces?: BiblicalPlaceRecord[];
  versePlaceIds?: Set<string>;
  peopleIndex: BiblePeopleIndexFile | null;
  canGoBack?: boolean;
  onBack?: () => void;
  onClose: () => void;
  onSelectPerson: (person: BiblicalPersonProfile) => void;
  onUpdateResource?: (updated: CustomStudyResourceRecord) => void;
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
  onUpdateResource,
  onOpenScripture,
  onNavigateBible,
}) => {
  const {
    isItemSaved,
    toggleSavedItem,
    saveCustomStudyResource,
    updateCustomStudyResourceHotspots,
    deleteCustomStudyResource,
    showToast,
  } = useStore();
  const [imgZoom, setImgZoom] = useState(1);
  const [resolvedImgUrl, setResolvedImgUrl] = useState<string | null>(null);
  const [loadingImg, setLoadingImg] = useState(false);
  const [currentUid, setCurrentUid] = useState<string | null>(getCachedAnonymousUid());

  // 1-turn refinement UI state
  const [refineOpen, setRefineOpen] = useState(false);
  const [refineText, setRefineText] = useState('');
  const [refining, setRefining] = useState(false);
  const [refineProgress, setRefineProgress] = useState<StudyPlateProgress | null>(null);
  const [refineError, setRefineError] = useState<string | null>(null);
  const refineAbortRef = useRef<AbortController | null>(null);

  const activeResource = item?.kind === 'curated' ? item.resource : null;

  useEffect(() => {
    refineAbortRef.current?.abort();
    refineAbortRef.current = null;
    setImgZoom(1);
    setRefineOpen(false);
    setRefineText('');
    setRefining(false);
    setRefineError(null);
    setRefineProgress(null);
    return () => {
      refineAbortRef.current?.abort();
      refineAbortRef.current = null;
    };
  }, [item?.kind, activeResource?.id]);

  useEffect(() => {
    if (!activeResource?.isCustom) return;
    void ensureAnonymousAuthUid().then((uid) => {
      if (uid) setCurrentUid(uid);
    });
  }, [activeResource?.isCustom, activeResource?.id]);

  // Resolve static, IndexedDB, or shared Firestore media image
  useEffect(() => {
    if (!activeResource) {
      setResolvedImgUrl(null);
      setLoadingImg(false);
      return;
    }
    if (activeResource.imageSrc) {
      setResolvedImgUrl(activeResource.imageSrc);
      setLoadingImg(false);
      return;
    }
    if (!activeResource.hasImage && !activeResource.mediaKey) {
      setResolvedImgUrl(null);
      setLoadingImg(false);
      return;
    }

    let active = true;
    let blobUrl: string | null = null;
    setLoadingImg(true);
    void loadStudyPlateImageUrl(activeResource)
      .then((url) => {
        if (!active) {
          if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
          return;
        }
        if (url?.startsWith('blob:')) blobUrl = url;
        setResolvedImgUrl(url);
      })
      .finally(() => {
        if (active) setLoadingImg(false);
      });

    return () => {
      active = false;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [
    activeResource?.id,
    activeResource?.imageSrc,
    activeResource?.mediaKey,
    activeResource?.hasImage,
    activeResource?.updatedAt,
  ]);

  const titleId = useId();
  const dialogRef = useModalDialog(Boolean(item), () => {
    if (!refining) onClose();
  });

  if (!item) return null;

  const isProfile = item.kind === 'profile';
  const title = isProfile ? item.person.name : item.resource.title;
  const subtitle = isProfile ? item.person.title || item.person.era : item.resource.subtitle;
  const category = isProfile ? 'profile' : item.resource.category;
  const savedId = isProfile ? `res-profile-${item.person.id}` : `res-${item.resource.id}`;
  const saved = isItemSaved(savedId);

  const isCustomPlate = Boolean(activeResource?.isCustom);
  const canModifyCustom = Boolean(
    activeResource?.isCustom &&
      currentUid &&
      activeResource.creatorUid &&
      activeResource.creatorUid === currentUid,
  );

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

  const handleDownloadPlate = () => {
    if (!resolvedImgUrl || !isSafeDownloadImageUrl(resolvedImgUrl)) return;
    const a = document.createElement('a');
    a.href = resolvedImgUrl;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}.webp`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('Study Bible plate downloaded');
  };

  const handleSaveHotspots = async (updatedHotspots: StudyDiagramHotspot[]) => {
    if (isProfile || !item.resource.isCustom) return;
    const updatedRecord: CustomStudyResourceRecord = {
      ...(item.resource as CustomStudyResourceRecord),
      hotspots: updatedHotspots,
      updatedAt: new Date().toISOString(),
    };
    updateCustomStudyResourceHotspots(item.resource.id, updatedHotspots);
    onUpdateResource?.(updatedRecord);
    const synced = await updateSharedStudyPlate(updatedRecord);
    showToast(synced ? 'Pin positions saved & synced to Shared Library' : 'Pin positions saved locally');
  };

  const handleRunRefinement = async () => {
    if (isProfile || !item.resource.isCustom) return;
    refineAbortRef.current?.abort();
    const controller = new AbortController();
    refineAbortRef.current = controller;

    setRefineError(null);
    setRefining(true);
    try {
      const res = await refineStudyPlateResource(
        item.resource as CustomStudyResourceRecord,
        refineText,
        {
          onProgress: (p) => {
            if (!controller.signal.aborted) setRefineProgress(p);
          },
          signal: controller.signal,
        },
      );
      if (controller.signal.aborted) return;
      saveCustomStudyResource(res.record);
      onUpdateResource?.(res.record);
      setRefineOpen(false);
      setRefineText('');
      showToast(
        res.syncedToCloud
          ? 'Study Bible plate refined & updated in Shared Library'
          : 'Study Bible plate refined & saved locally',
      );
    } catch (err) {
      if (controller.signal.aborted) return;
      setRefineError(err instanceof Error ? err.message : String(err));
    } finally {
      if (refineAbortRef.current === controller) {
        refineAbortRef.current = null;
        setRefining(false);
        setRefineProgress(null);
      }
    }
  };

  const handleDeleteCustom = async () => {
    if (isProfile || !item.resource.isCustom) return;
    deleteCustomStudyResource(item.resource.id);
    await deleteSharedStudyPlate(
      item.resource.id,
      item.resource.mediaKey,
      item.resource.creatorUid,
    );
    showToast('Custom Study Bible plate removed');
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !refining) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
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
                {isCustomPlate && (
                  <span className="pill-badge pill-badge--primary">
                    {!isProfile && item.resource.isSharedCloud ? (
                      <>
                        <Cloud size={11} /> Shared AI Plate
                      </>
                    ) : (
                      <>
                        <Sparkles size={11} /> AI Study Plate
                      </>
                    )}
                  </span>
                )}
                <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  {anchorTarget.label}
                </span>
              </div>
              <h2 id={titleId} style={{ fontSize: 22, lineHeight: 1.2 }}>
                {title}
              </h2>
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
              {item.resource.category === 'illustration' &&
                (resolvedImgUrl || loadingImg) && (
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
                      {loadingImg && !resolvedImgUrl ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--muted)' }}>
                          <Loader2 size={16} className="spin-icon" /> Loading shared Study Bible plate…
                        </div>
                      ) : resolvedImgUrl ? (
                        <img
                          src={resolvedImgUrl}
                          alt={item.resource.title}
                          style={
                            imgZoom === 1
                              ? { width: 'auto', maxWidth: '100%', maxHeight: '355px', objectFit: 'contain' }
                              : { width: `${imgZoom * 100}%`, maxWidth: 'none' }
                          }
                        />
                      ) : null}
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

              {item.resource.category === 'diagram' &&
                !item.resource.diagramKey &&
                (resolvedImgUrl || loadingImg) &&
                (loadingImg && !resolvedImgUrl ? (
                  <div className="sres-illustration-stage">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--muted)' }}>
                      <Loader2 size={16} className="spin-icon" /> Loading annotated Study Bible diagram…
                    </div>
                  </div>
                ) : resolvedImgUrl ? (
                  <StudyAnnotatedImageViewer
                    imageUrl={resolvedImgUrl}
                    title={item.resource.title}
                    hotspots={item.resource.hotspots || []}
                    canEditPins={canModifyCustom}
                    onSaveHotspots={handleSaveHotspots}
                    onSelectScripture={onOpenScripture}
                  />
                ) : null)}

              {item.resource.category === 'chart' && item.resource.chartRows && (
                <StudyChartViewer
                  layout={item.resource.chartLayout || 'timeline'}
                  columns={item.resource.chartColumns}
                  rows={item.resource.chartRows}
                  onSelectScripture={onOpenScripture}
                />
              )}

              {/* 1-Turn Conversational Plate Refinement (for Creator's AI Illustrated Plates) */}
              {canModifyCustom && item.resource.hasImage && (
                <div className="sres-refine-bar no-print">
                  {!refineOpen ? (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                        Want to sharpen a historical detail or lighting on this plate?
                      </span>
                      <div className="chip-row" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="btn secondary sm"
                          onClick={() => setRefineOpen(true)}
                        >
                          <Sparkles size={13} /> Refine Plate
                        </button>
                        {resolvedImgUrl && (
                          <button
                            type="button"
                            className="btn ghost sm"
                            onClick={handleDownloadPlate}
                          >
                            <Download size={13} /> Download
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn ghost sm"
                          style={{ color: 'var(--bad)' }}
                          onClick={handleDeleteCustom}
                        >
                          <Trash2 size={13} /> Delete
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <span className="eyebrow" style={{ color: 'var(--primary)' }}>
                        One-Turn Plate Refinement
                      </span>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          className="input"
                          style={{ flex: 1, minWidth: 220 }}
                          disabled={refining}
                          aria-label="Refinement instruction"
                          placeholder="e.g. Make the bronze midsection clearer and keep pure white background…"
                          value={refineText}
                          onChange={(e) => setRefineText(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn sm"
                          disabled={refining || !refineText.trim()}
                          onClick={handleRunRefinement}
                        >
                          {refining ? (
                            <>
                              <Loader2 size={13} className="spin-icon" /> Refining…
                            </>
                          ) : (
                            'Apply Adjustment'
                          )}
                        </button>
                        <button
                          type="button"
                          className="btn ghost sm"
                          disabled={refining}
                          onClick={() => setRefineOpen(false)}
                        >
                          Cancel
                        </button>
                      </div>
                      {refineProgress && (
                        <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {refineProgress.message}
                        </span>
                      )}
                      {refineError && (
                        <span style={{ fontSize: 12.5, color: 'var(--bad)' }}>{refineError}</span>
                      )}
                    </div>
                  )}
                </div>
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

          {!isProfile && resolvedImgUrl && !canModifyCustom && (
            <button type="button" className="btn ghost sm" onClick={handleDownloadPlate}>
              <Download size={14} /> Download
            </button>
          )}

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
