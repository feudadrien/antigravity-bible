import React, { useEffect, useId, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  Image as ImageIcon,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import type { SavedBibleVisual, VisualOverlayMode } from '../data/types';
import { useModalDialog } from '../hooks/useModalDialog';
import { getVisualStyleMeta } from '../services/bibleVisualizerAi';
import {
  CARD_THEME_PALETTES,
  renderEditorialCardToBlob,
  renderIllustratedPlateToBlob,
  triggerBlobDownload,
} from '../services/verseCanvasCompositor';
import { loadVisualBlob, loadVisualBlobUrl } from '../state/mediaStore';

interface SavedVisualsGalleryProps {
  visuals: SavedBibleVisual[];
  onOpenBible: (bookSlug: string, chapter: number, verse?: number) => void;
  onDeleteVisual: (id: string) => void;
  onToast: (msg: string) => void;
}

const VisualThumbCard: React.FC<{
  visual: SavedBibleVisual;
  onInspect: () => void;
  onOpenBible: () => void;
  onDelete: () => void;
}> = ({ visual, onInspect, onOpenBible, onDelete }) => {
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [inView, setInView] = useState<boolean>(
    () => typeof IntersectionObserver === 'undefined',
  );
  const cardRef = useRef<HTMLElement | null>(null);
  const coverKey = visual.panels[0]?.mediaKey;

  useEffect(() => {
    if (inView || !coverKey || visual.mode === 'editorial-card') return;
    const node = cardRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [coverKey, visual.mode, inView]);

  useEffect(() => {
    if (!coverKey || visual.mode === 'editorial-card') {
      setThumbUrl(null);
      return;
    }
    if (!inView) return;
    let active = true;
    let objectUrl: string | null = null;
    loadVisualBlobUrl(coverKey).then((url) => {
      if (!active) {
        if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
        return;
      }
      objectUrl = url;
      setThumbUrl(url);
    });
    return () => {
      active = false;
      if (objectUrl?.startsWith('blob:')) URL.revokeObjectURL(objectUrl);
    };
  }, [coverKey, visual.mode, inView]);

  const cardPalette = CARD_THEME_PALETTES[visual.cardTheme || 'parchment'];
  const styleLabel =
    visual.style === 'editorial-card'
      ? `Editorial Card · ${cardPalette.label}`
      : getVisualStyleMeta(visual.style).shortLabel;
  const coverCaption = visual.panels[0]?.caption;
  const thumbAlt = coverCaption ? `${visual.title} — ${coverCaption}` : visual.title;

  return (
    <article ref={cardRef} className="card vis-gallery-card">
      <button
        type="button"
        className="vis-thumb-btn"
        aria-label={`Inspect ${visual.title}`}
        onClick={onInspect}
      >
        {visual.mode === 'editorial-card' ? (
          <div
            className="vis-thumb-editorial"
            style={{
              background: `linear-gradient(135deg, ${cardPalette.bgStart}, ${cardPalette.bgEnd})`,
              color: cardPalette.ink,
              borderColor: cardPalette.borderInner,
            }}
          >
            <span className="mono" style={{ fontSize: 10, color: cardPalette.eyebrow }}>
              KJV STUDY CARD
            </span>
            <p className="vis-thumb-quote">
              &ldquo;{visual.panels[0]?.verseText.slice(0, 115)}
              {(visual.panels[0]?.verseText.length || 0) > 115 ? '…' : ''}&rdquo;
            </p>
            <span className="mono" style={{ fontSize: 11, color: cardPalette.accent }}>
              {visual.ref}
            </span>
          </div>
        ) : thumbUrl ? (
          <img src={thumbUrl} alt={thumbAlt} className="vis-thumb-img" loading="lazy" />
        ) : (
          <div className="vis-thumb-fallback">
            <ImageIcon size={22} color="var(--muted)" aria-hidden="true" />
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>
              {visual.ref}
            </span>
          </div>
        )}
      </button>

      <div className="vis-gallery-meta">
        <div className="chip-row" style={{ gap: 6, marginBottom: 6 }}>
          <span className="pill-badge pill-badge--gold mono">{visual.aspectRatio}</span>
          <span className="pill-badge">{styleLabel}</span>
          {visual.panels.length > 1 && (
            <span className="pill-badge pill-badge--primary mono">
              {visual.panels.length} plates
            </span>
          )}
        </div>
        <h3 style={{ fontSize: 18, lineHeight: 1.28 }}>{visual.title}</h3>
        <p className="mono" style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>
          {visual.ref} · {visual.createdAt.slice(0, 10)}
        </p>

        <div className="chip-row no-print" style={{ marginTop: 12, justifyContent: 'space-between' }}>
          <div className="chip-row" style={{ gap: 6 }}>
            <button type="button" className="btn secondary sm" onClick={onInspect}>
              Inspect &amp; Export
            </button>
            <button type="button" className="link-btn" style={{ fontSize: 12.5 }} onClick={onOpenBible}>
              <BookOpen size={12} /> Bible
            </button>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label={`Delete visual ${visual.ref}`}
            onClick={onDelete}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
    </article>
  );
};

export const SavedVisualsGallery: React.FC<SavedVisualsGalleryProps> = ({
  visuals,
  onOpenBible,
  onDeleteVisual,
  onToast,
}) => {
  const lightboxTitleId = useId();
  const [activeVisual, setActiveVisual] = useState<SavedBibleVisual | null>(null);
  const [panelIdx, setPanelIdx] = useState(0);
  const [overlayMode, setOverlayMode] = useState<VisualOverlayMode>('study-plate');
  const [panelUrls, setPanelUrls] = useState<Record<string, string>>({});
  const [exporting, setExporting] = useState(false);

  const closeLightbox = () => setActiveVisual(null);
  const dialogRef = useModalDialog(Boolean(activeVisual), closeLightbox);

  useEffect(() => {
    if (!activeVisual) {
      setPanelUrls({});
      return;
    }
    setPanelIdx(0);
    setOverlayMode(activeVisual.overlayMode || 'study-plate');
    let active = true;
    const created: string[] = [];

    Promise.all(
      activeVisual.panels.map(async (p) => {
        if (!p.mediaKey) return ['', ''] as const;
        const url = await loadVisualBlobUrl(p.mediaKey);
        if (url?.startsWith('blob:')) created.push(url);
        return [p.mediaKey, url || ''] as const;
      }),
    ).then((entries) => {
      if (!active) {
        created.forEach((u) => URL.revokeObjectURL(u));
        return;
      }
      const map: Record<string, string> = {};
      for (const [k, u] of entries) {
        if (k && u) map[k] = u;
      }
      setPanelUrls(map);
    });

    return () => {
      active = false;
      created.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [activeVisual]);

  if (visuals.length === 0) {
    return (
      <div className="card" style={{ padding: 28, textAlign: 'center' }}>
        <h3 style={{ fontSize: 22, marginBottom: 6 }}>No saved Study Bible visuals yet</h3>
        <p style={{ color: 'var(--muted)', maxWidth: '52ch', margin: '0 auto 16px' }}>
          Open any chapter in the Study Bible and click <strong>Illustrate</strong> in the Visuals
          panel or Study Resources drawer to generate grounded Study Bible plates.
        </p>
        <button
          type="button"
          className="btn"
          onClick={() => onOpenBible('psalms', 23, 1)}
        >
          <ImageIcon size={15} /> Open Study Bible (Psalm 23)
        </button>
      </div>
    );
  }

  const currentPanel = activeVisual?.panels[panelIdx];
  const currentImgUrl = currentPanel?.mediaKey ? panelUrls[currentPanel.mediaKey] : undefined;

  const handleDownloadActive = async () => {
    if (!activeVisual || !currentPanel || exporting) return;
    setExporting(true);
    try {
      const slugSafe = activeVisual.ref.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      if (activeVisual.mode === 'editorial-card') {
        const blob = await renderEditorialCardToBlob({
          ref: currentPanel.verseRef,
          verseText: currentPanel.verseText,
          aspectRatio: activeVisual.aspectRatio,
          theme: activeVisual.cardTheme || 'parchment',
          strongs: activeVisual.strongsSpotlight,
          teachingAttribution: activeVisual.teachingAttribution,
        });
        triggerBlobDownload(blob, `rcn-study-card-${slugSafe}.png`);
        onToast('Downloaded Editorial Verse Card PNG');
      } else if (currentPanel.mediaKey) {
        const rawBlob = await loadVisualBlob(currentPanel.mediaKey);
        if (!rawBlob) throw new Error('Artwork blob not found in local IndexedDB storage.');
        const outBlob = await renderIllustratedPlateToBlob(rawBlob, {
          ref: currentPanel.verseRef,
          verseText: currentPanel.verseText,
          aspectRatio: activeVisual.aspectRatio,
          overlayMode,
          caption: currentPanel.caption,
          teachingAttribution: activeVisual.teachingAttribution,
        });
        triggerBlobDownload(
          outBlob,
          `rcn-study-plate-${slugSafe}${activeVisual.panels.length > 1 ? `-p${panelIdx + 1}` : ''}.png`,
        );
        onToast('Downloaded Study Bible Plate PNG');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to export PNG');
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <div className="vis-gallery-grid">
        {visuals.map((v) => (
          <VisualThumbCard
            key={v.id}
            visual={v}
            onInspect={() => setActiveVisual(v)}
            onOpenBible={() => onOpenBible(v.bookSlug, v.chapter, v.verseStart)}
            onDelete={() => {
              onDeleteVisual(v.id);
              onToast(`Removed visual for ${v.ref}`);
            }}
          />
        ))}
      </div>

      {activeVisual && currentPanel && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeLightbox();
          }}
        >
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby={lightboxTitleId}
            className="rcn-dialog-panel rcn-dialog-panel--wide"
          >
            <div className="dialog-head no-print">
              <div>
                <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                  {activeVisual.ref} · {activeVisual.aspectRatio}
                </span>
                <h2 id={lightboxTitleId} style={{ fontSize: 21 }}>
                  {activeVisual.title}
                </h2>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close visual preview"
                onClick={closeLightbox}
              >
                <X size={16} />
              </button>
            </div>

            <div className="dialog-body">
              {activeVisual.mode !== 'editorial-card' && (
                <div className="chip-row no-print" style={{ marginBottom: 12 }}>
                  {(
                    [
                      ['study-plate', 'Study Plate'],
                      ['full-bleed', 'Full-Bleed'],
                      ['art-only', 'Art Only'],
                    ] as [VisualOverlayMode, string][]
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      className={`chip ${overlayMode === m ? 'gold' : ''}`}
                      aria-pressed={overlayMode === m}
                      onClick={() => setOverlayMode(m)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {activeVisual.mode === 'editorial-card' ? (
                (() => {
                  const pal = CARD_THEME_PALETTES[activeVisual.cardTheme || 'parchment'];
                  return (
                    <div
                      className="vis-lightbox-card"
                      style={{
                        background: `linear-gradient(135deg, ${pal.bgStart}, ${pal.bgEnd})`,
                        color: pal.ink,
                        borderColor: pal.borderOuter,
                      }}
                    >
                      <span className="eyebrow" style={{ color: pal.eyebrow }}>
                        RCN Academy Study Bible · King James Version
                      </span>
                      <p className="vis-lightbox-quote">&ldquo;{currentPanel.verseText}&rdquo;</p>
                      <strong style={{ color: pal.accent, fontFamily: 'var(--serif)', fontSize: 20 }}>
                        — {currentPanel.verseRef} (KJV)
                      </strong>
                      {activeVisual.strongsSpotlight && (
                        <div
                          className="vis-lightbox-strongs"
                          style={{ background: pal.chipBg, borderColor: pal.chipBorder }}
                        >
                          Strong&apos;s {activeVisual.strongsSpotlight.code} ·{' '}
                          {activeVisual.strongsSpotlight.original} (
                          {activeVisual.strongsSpotlight.transliteration}) — &ldquo;
                          {activeVisual.strongsSpotlight.gloss}&rdquo;
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div
                  className={`vis-plate-frame vis-plate-frame--${overlayMode} ${
                    activeVisual.aspectRatio === '16:9' ? 'is-wide' : ''
                  }`}
                  style={{ maxWidth: 680, margin: '0 auto' }}
                >
                  <div className="vis-plate-art">
                    {currentImgUrl ? (
                      <img
                        src={currentImgUrl}
                        alt={
                          currentPanel.caption
                            ? `${currentPanel.verseRef} — ${currentPanel.caption}`
                            : currentPanel.verseRef
                        }
                      />
                    ) : (
                      <div className="vis-art-placeholder">
                        <ImageIcon size={26} aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  {overlayMode !== 'art-only' && (
                    <div className="vis-plate-copy">
                      <span className="vis-plate-ref mono">{currentPanel.verseRef} · KJV</span>
                      {currentPanel.caption && (
                        <strong className="vis-plate-title">{currentPanel.caption}</strong>
                      )}
                      <p className="vis-plate-verse">&ldquo;{currentPanel.verseText}&rdquo;</p>
                    </div>
                  )}
                </div>
              )}

              {activeVisual.panels.length > 1 && (
                <div className="vis-panel-strip no-print" style={{ marginTop: 14 }}>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Previous plate"
                    disabled={panelIdx === 0}
                    onClick={() => setPanelIdx((i) => Math.max(0, i - 1))}
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <div className="vis-panel-dots">
                    {activeVisual.panels.map((p, idx) => (
                      <button
                        key={p.index}
                        type="button"
                        className={`chip ${idx === panelIdx ? 'active' : ''}`}
                        aria-pressed={idx === panelIdx}
                        style={{ padding: '4px 10px', fontSize: 12 }}
                        onClick={() => setPanelIdx(idx)}
                      >
                        Plate {idx + 1} · {p.verseRef}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Next plate"
                    disabled={panelIdx === activeVisual.panels.length - 1}
                    onClick={() =>
                      setPanelIdx((i) => Math.min(activeVisual.panels.length - 1, i + 1))
                    }
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              )}
            </div>

            <div className="dialog-foot no-print">
              <button
                type="button"
                className="btn ghost sm"
                style={{ marginRight: 'auto' }}
                onClick={() => {
                  const target = activeVisual;
                  closeLightbox();
                  onOpenBible(target.bookSlug, target.chapter, target.verseStart);
                }}
              >
                <BookOpen size={14} /> Open in Study Bible
              </button>
              <button type="button" className="btn secondary sm" onClick={() => window.print()}>
                <Printer size={14} /> Print / PDF
              </button>
              <button
                type="button"
                className="btn sm"
                disabled={exporting}
                onClick={handleDownloadActive}
              >
                <Download size={14} /> {exporting ? 'Exporting…' : 'Download PNG'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
