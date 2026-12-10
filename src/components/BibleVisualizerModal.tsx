import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  Download,
  Image as ImageIcon,
  Loader2,
  Palette,
  Printer,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  BiblePassageTeaching,
  BibleVerse,
  BibleVisualPanel,
  EditorialCardTheme,
  SavedBibleVisual,
  StrongsEntry,
  VisualArtStyle,
  VisualAspectRatio,
  VisualOverlayMode,
} from '../data/types';
import {
  REFINEMENT_CHIPS,
  VISUAL_STYLE_CATALOG,
  classifyBibleBookGenre,
  formatPassageRef,
  generateBibleVisualPanels,
  getDailyVisualQuota,
  getRecommendedVisualStyle,
  getVisualStyleMeta,
  resetDailyVisualQuota,
  type GenerateVisualProgress,
  type GeneratedVisualResult,
} from '../services/bibleVisualizerAi';
import { ensureFirebaseAiReady, type LiveAiStatus } from '../services/firebaseAi';
import {
  CARD_THEME_PALETTES,
  renderEditorialCardToBlob,
  renderEditorialCardToCanvas,
  renderIllustratedPlateToBlob,
  triggerBlobDownload,
  type StrongsSpotlight,
} from '../services/verseCanvasCompositor';
import { loadVisualBlob, loadVisualBlobUrl } from '../state/mediaStore';
import { useStore } from '../state/store';

export interface BibleVisualizerModalProps {
  open: boolean;
  bookSlug: string;
  bookName: string;
  chapter: number;
  verses: BibleVerse[];
  initialVerse: number;
  initialScope?: 'verse' | 'range' | 'chapter';
  chapterSummary?: string;
  teachings?: BiblePassageTeaching[];
  activeStrongs?: StrongsEntry | null;
  onClose: () => void;
  onOpenJournalVisuals?: () => void;
}

type ScopeMode = 'verse' | 'range' | 'chapter';
type EngineMode = 'ai' | 'card';

const ASPECT_OPTIONS: { id: VisualAspectRatio; label: string; hint: string }[] = [
  { id: '1:1', label: '1:1', hint: 'Square Plate' },
  { id: '9:16', label: '9:16', hint: 'Vertical' },
  { id: '16:9', label: '16:9', hint: 'Widescreen Folio' },
];

const OVERLAY_OPTIONS: { id: VisualOverlayMode; label: string }[] = [
  { id: 'study-plate', label: 'Study Plate' },
  { id: 'full-bleed', label: 'Full-Bleed' },
  { id: 'art-only', label: 'Art Only' },
];

export const BibleVisualizerModal: React.FC<BibleVisualizerModalProps> = ({
  open,
  bookSlug,
  bookName,
  chapter,
  verses,
  initialVerse,
  initialScope = 'verse',
  chapterSummary,
  teachings = [],
  activeStrongs,
  onClose,
  onOpenJournalVisuals,
}) => {
  const { saveBibleVisual, showToast } = useStore();

  const maxVerse = verses.length > 0 ? verses[verses.length - 1].v : Math.max(1, initialVerse);
  const recommendedStyle = useMemo(() => getRecommendedVisualStyle(bookSlug), [bookSlug]);
  const bookGenre = useMemo(() => classifyBibleBookGenre(bookSlug), [bookSlug]);

  const [scope, setScope] = useState<ScopeMode>(initialScope);
  const [engine, setEngine] = useState<EngineMode>('ai');
  const [verseStart, setVerseStart] = useState<number>(initialVerse || 1);
  const [verseEnd, setVerseEnd] = useState<number>(
    Math.min(maxVerse, (initialVerse || 1) + 2),
  );
  const [aiStyle, setAiStyle] =
    useState<Exclude<VisualArtStyle, 'editorial-card'>>(recommendedStyle);
  const [cardTheme, setCardTheme] = useState<EditorialCardTheme>('parchment');
  const [aspectRatio, setAspectRatio] = useState<VisualAspectRatio>('1:1');
  const [overlayMode, setOverlayMode] = useState<VisualOverlayMode>('study-plate');
  const [includeStrongs, setIncludeStrongs] = useState<boolean>(Boolean(activeStrongs));
  const [includeTeachingCredit, setIncludeTeachingCredit] = useState<boolean>(
    teachings.length > 0,
  );
  const [refinement, setRefinement] = useState<string>('');

  const [aiStatus, setAiStatus] = useState<LiveAiStatus | null>(null);
  const [quota, setQuota] = useState(() => getDailyVisualQuota());
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState<GenerateVisualProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [generated, setGenerated] = useState<GeneratedVisualResult | null>(null);
  const [activePanelIdx, setActivePanelIdx] = useState(0);
  const [panelUrls, setPanelUrls] = useState<Record<string, string>>({});
  const [savedRecordId, setSavedRecordId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Sync modal defaults whenever opened for a new verse/chapter
  useEffect(() => {
    if (!open) return;
    const safeV = Math.min(Math.max(1, initialVerse || 1), maxVerse);
    setScope(initialScope);
    setVerseStart(safeV);
    setVerseEnd(Math.min(maxVerse, safeV + 2));
    setAiStyle(getRecommendedVisualStyle(bookSlug));
    setIncludeStrongs(Boolean(activeStrongs));
    setIncludeTeachingCredit(teachings.length > 0);
    setErrorMsg(null);
    setSavedRecordId(null);
    setGenerated(null);
    setActivePanelIdx(0);
    setRefinement('');
  }, [open, bookSlug, chapter, initialVerse, initialScope, maxVerse, activeStrongs, teachings.length]);

  // Check live Firebase AI availability & daily usage when modal opens
  useEffect(() => {
    if (!open) return;
    let active = true;
    ensureFirebaseAiReady()
      .then((status) => {
        if (!active) return;
        setAiStatus(status);
        setQuota(getDailyVisualQuota(status.imageDailyLimit));
      })
      .catch(() => {
        if (active) setAiStatus(null);
      });
    return () => {
      active = false;
    };
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !generating) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, generating, onClose]);

  // Cancel any in-flight generation if unmounted
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Load object URLs for generated AI panels stored in IndexedDB
  useEffect(() => {
    if (!generated || generated.panels.length === 0) {
      setPanelUrls({});
      return;
    }
    let active = true;
    const created: string[] = [];

    Promise.all(
      generated.panels.map(async (p) => {
        if (!p.mediaKey) return [p.mediaKey || '', ''] as const;
        const url = await loadVisualBlobUrl(p.mediaKey);
        if (url && url.startsWith('blob:')) created.push(url);
        return [p.mediaKey, url || ''] as const;
      }),
    ).then((entries) => {
      if (!active) {
        created.forEach((u) => URL.revokeObjectURL(u));
        return;
      }
      const next: Record<string, string> = {};
      for (const [k, u] of entries) {
        if (k && u) next[k] = u;
      }
      setPanelUrls(next);
    });

    return () => {
      active = false;
      created.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [generated]);

  const effectiveStart = scope === 'chapter' ? verses[0]?.v ?? 1 : verseStart;
  const effectiveEnd =
    scope === 'chapter'
      ? maxVerse
      : scope === 'verse'
        ? verseStart
        : Math.max(verseStart, Math.min(maxVerse, verseEnd));

  const selectedRef = formatPassageRef(
    bookName,
    chapter,
    effectiveStart,
    effectiveEnd,
    scope === 'chapter',
  );

  const selectedVerseText = useMemo(() => {
    const slice = verses.filter((v) => v.v >= effectiveStart && v.v <= effectiveEnd);
    if (slice.length === 0) return '';
    if (slice.length === 1) return slice[0].text;
    return slice.map((v) => `${v.v} ${v.text}`).join(' ');
  }, [verses, effectiveStart, effectiveEnd]);

  const strongsSpotlight: StrongsSpotlight | undefined = useMemo(() => {
    if (!includeStrongs || !activeStrongs) return undefined;
    return {
      code: activeStrongs.code,
      language: activeStrongs.language,
      original: activeStrongs.original,
      transliteration: activeStrongs.transliteration,
      gloss: activeStrongs.gloss,
    };
  }, [includeStrongs, activeStrongs]);

  const teachingAttribution = useMemo(() => {
    if (!includeTeachingCredit || teachings.length === 0) return undefined;
    const first = teachings[0];
    return `${first.teacherFull} · ${first.title}`;
  }, [includeTeachingCredit, teachings]);

  // Render Instant Editorial Card onto live canvas whenever inputs change
  useEffect(() => {
    if (!open || engine !== 'card' || !canvasRef.current) return;
    try {
      renderEditorialCardToCanvas(canvasRef.current, {
        ref: selectedRef,
        verseText: selectedVerseText || `${bookName} ${chapter}`,
        aspectRatio,
        theme: cardTheme,
        strongs: strongsSpotlight,
        teachingAttribution,
      });
    } catch {
      // jsdom or canvas fallback handled cleanly in preview container
    }
  }, [
    open,
    engine,
    selectedRef,
    selectedVerseText,
    bookName,
    chapter,
    aspectRatio,
    cardTheme,
    strongsSpotlight,
    teachingAttribution,
  ]);

  if (!open) return null;

  const currentPanel: BibleVisualPanel | undefined = generated?.panels[activePanelIdx];
  const currentPanelImgUrl = currentPanel?.mediaKey ? panelUrls[currentPanel.mediaKey] : undefined;

  const handleGenerateAi = async () => {
    if (generating) return;
    setErrorMsg(null);
    setSavedRecordId(null);
    setGenerating(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await generateBibleVisualPanels(
        {
          bookSlug,
          bookName,
          chapter,
          verses,
          mode: scope === 'chapter' ? 'storyboard' : 'passage',
          verseStart: effectiveStart,
          verseEnd: effectiveEnd,
          style: aiStyle,
          aspectRatio,
          chapterSummary,
          teachings,
          userRefinement: refinement,
        },
        {
          onProgress: (p) => setProgress(p),
          signal: controller.signal,
        },
      );
      setGenerated(result);
      setActivePanelIdx(0);
      setQuota(getDailyVisualQuota(aiStatus?.imageDailyLimit));
      showToast(
        result.panels.length > 1
          ? `Generated ${result.panels.length}-plate Study Bible sequence`
          : `Generated Study Bible plate for ${selectedRef}`,
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to generate illustration right now.';
      setErrorMsg(message);
    } finally {
      setGenerating(false);
      setProgress(null);
      abortRef.current = null;
    }
  };

  const handleSaveToJournal = () => {
    if (engine === 'card') {
      const saved = saveBibleVisual({
        mode: 'editorial-card',
        chapterId: `${bookSlug}-${chapter}`,
        bookSlug,
        bookName,
        chapter,
        verseStart: effectiveStart,
        verseEnd: effectiveEnd,
        ref: selectedRef,
        title: `${selectedRef} · Editorial Verse Card`,
        style: 'editorial-card',
        cardTheme,
        overlayMode: 'study-plate',
        aspectRatio,
        strongsSpotlight,
        teachingAttribution,
        panels: [
          {
            index: 0,
            verseStart: effectiveStart,
            verseEnd: effectiveEnd,
            verseRef: selectedRef,
            verseText: selectedVerseText,
            caption: teachingAttribution || 'King James Version Study Card',
            sceneBrief: `Editorial card (${CARD_THEME_PALETTES[cardTheme].label})`,
          },
        ],
      });
      setSavedRecordId(saved.id);
      showToast('Editorial Verse Card saved to Journal → Visuals');
      return;
    }

    if (!generated || generated.panels.length === 0) return;
    const saved: SavedBibleVisual = saveBibleVisual({
      mode: generated.panels.length > 1 ? 'storyboard' : 'passage',
      chapterId: `${bookSlug}-${chapter}`,
      bookSlug,
      bookName,
      chapter,
      verseStart: effectiveStart,
      verseEnd: effectiveEnd,
      ref: selectedRef,
      title: generated.spec.chapterTitle,
      style: aiStyle,
      overlayMode,
      aspectRatio,
      modelUsed: generated.modelUsed,
      historicalSetting: generated.spec.historicalSetting,
      teachingAttribution,
      panels: generated.panels,
    });
    setSavedRecordId(saved.id);
    showToast('Study Bible plate saved to Journal → Visuals');
  };

  const handleDownloadPng = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const slugSafe = selectedRef.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      if (engine === 'card') {
        const blob = await renderEditorialCardToBlob({
          ref: selectedRef,
          verseText: selectedVerseText || `${bookName} ${chapter}`,
          aspectRatio,
          theme: cardTheme,
          strongs: strongsSpotlight,
          teachingAttribution,
        });
        triggerBlobDownload(blob, `rcn-study-card-${slugSafe}-${aspectRatio.replace(':', 'x')}.png`);
        showToast('Downloaded Editorial Verse Card PNG');
      } else if (currentPanel?.mediaKey) {
        const rawBlob = await loadVisualBlob(currentPanel.mediaKey);
        if (!rawBlob) throw new Error('Generated artwork could not be loaded from local storage.');
        const outBlob = await renderIllustratedPlateToBlob(rawBlob, {
          ref: currentPanel.verseRef,
          verseText: currentPanel.verseText,
          aspectRatio,
          overlayMode,
          caption: currentPanel.caption,
          teachingAttribution,
        });
        const suffix = generated && generated.panels.length > 1 ? `-plate-${activePanelIdx + 1}` : '';
        triggerBlobDownload(
          outBlob,
          `rcn-study-plate-${slugSafe}${suffix}-${aspectRatio.replace(':', 'x')}.png`,
        );
        showToast('Downloaded Study Bible Plate PNG');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to export PNG');
    } finally {
      setExporting(false);
    }
  };

  const canSaveOrExport = engine === 'card' || Boolean(generated && generated.panels.length > 0);
  const aspectCss =
    aspectRatio === '9:16' ? '9 / 16' : aspectRatio === '16:9' ? '16 / 9' : '1 / 1';

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !generating) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Study Bible Visualizer for ${selectedRef}`}
        className="rcn-dialog-panel rcn-dialog-panel--wide"
      >
        <div className="dialog-head no-print">
          <div>
            <div className="chip-row" style={{ gap: 6, marginBottom: 4 }}>
              <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                Study Bible Visualizer
              </span>
              <span className="pill-badge mono">
                {engine === 'ai'
                  ? aiStatus?.ready
                    ? `Live · ${aiStatus.imageModel}`
                    : 'Local Preview / Offline'
                  : 'Offline · Instant Canvas'}
              </span>
            </div>
            <h3 style={{ fontSize: 22 }}>
              Visualize {selectedRef}
            </h3>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close Bible Visualizer"
            disabled={generating}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="dialog-body vis-studio-body">
          {/* Left Column: Controls */}
          <div className="vis-controls no-print">
            {/* Engine Mode Toggle */}
            <div>
              <span className="eyebrow" style={{ display: 'block', marginBottom: 7 }}>
                1. Rendering Engine
              </span>
              <div className="vis-segmented" role="tablist" aria-label="Rendering engine">
                <button
                  type="button"
                  role="tab"
                  aria-selected={engine === 'ai'}
                  className={`vis-seg-btn ${engine === 'ai' ? 'active' : ''}`}
                  onClick={() => {
                    setEngine('ai');
                    setErrorMsg(null);
                  }}
                >
                  <Sparkles size={14} /> AI Study Illustration
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={engine === 'card'}
                  className={`vis-seg-btn ${engine === 'card' ? 'active' : ''}`}
                  onClick={() => {
                    setEngine('card');
                    setErrorMsg(null);
                    setSavedRecordId(null);
                  }}
                >
                  <Palette size={14} /> Instant Editorial Card
                </button>
              </div>
            </div>

            {/* Scope Selector */}
            <div>
              <span className="eyebrow" style={{ display: 'block', marginBottom: 7 }}>
                2. Scripture Scope
              </span>
              <div className="chip-row">
                <button
                  type="button"
                  className={`chip ${scope === 'verse' ? 'active' : ''}`}
                  onClick={() => {
                    setScope('verse');
                    setSavedRecordId(null);
                  }}
                >
                  Verse {verseStart}
                </button>
                <button
                  type="button"
                  className={`chip ${scope === 'range' ? 'active' : ''}`}
                  onClick={() => {
                    setScope('range');
                    if (verseEnd <= verseStart) {
                      setVerseEnd(Math.min(maxVerse, verseStart + 2));
                    }
                    setSavedRecordId(null);
                  }}
                >
                  Verse Range
                </button>
                {engine === 'ai' && verses.length >= 4 && (
                  <button
                    type="button"
                    className={`chip ${scope === 'chapter' ? 'active' : ''}`}
                    onClick={() => {
                      setScope('chapter');
                      setSavedRecordId(null);
                    }}
                  >
                    Chapter Sequence (4 Plates)
                  </button>
                )}
              </div>

              {scope === 'range' && verses.length > 1 && (
                <div className="vis-range-row">
                  <label className="vis-field">
                    <span className="eyebrow">From v.</span>
                    <select
                      className="input"
                      aria-label="Start verse"
                      value={verseStart}
                      onChange={(e) => {
                        const nextStart = Number(e.target.value);
                        setVerseStart(nextStart);
                        if (verseEnd < nextStart) setVerseEnd(nextStart);
                        setSavedRecordId(null);
                      }}
                    >
                      {verses.map((v) => (
                        <option key={v.v} value={v.v}>
                          v.{v.v}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="vis-field">
                    <span className="eyebrow">To v.</span>
                    <select
                      className="input"
                      aria-label="End verse"
                      value={Math.max(verseStart, verseEnd)}
                      onChange={(e) => {
                        setVerseEnd(Number(e.target.value));
                        setSavedRecordId(null);
                      }}
                    >
                      {verses
                        .filter((v) => v.v >= verseStart && v.v <= verseStart + 11)
                        .map((v) => (
                          <option key={v.v} value={v.v}>
                            v.{v.v}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
              )}
            </div>

            {/* Style / Palette Picker */}
            {engine === 'ai' ? (
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 7,
                    gap: 8,
                  }}
                >
                  <span className="eyebrow">3. Study Bible Style</span>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
                    {bookGenre} · recommended:{' '}
                    {getVisualStyleMeta(recommendedStyle).shortLabel}
                  </span>
                </div>
                <div className="vis-style-grid">
                  {VISUAL_STYLE_CATALOG.map((st) => {
                    const active = aiStyle === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        className={`vis-style-card ${active ? 'active' : ''}`}
                        onClick={() => setAiStyle(st.id)}
                      >
                        <div className="vis-style-head">
                          <strong>{st.label}</strong>
                          <span className="pill-badge">{st.badge}</span>
                        </div>
                        <p>{st.description}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div>
                <span className="eyebrow" style={{ display: 'block', marginBottom: 7 }}>
                  3. Editorial Card Palette
                </span>
                <div className="chip-row">
                  {(Object.keys(CARD_THEME_PALETTES) as EditorialCardTheme[]).map((themeId) => {
                    const pal = CARD_THEME_PALETTES[themeId];
                    return (
                      <button
                        key={themeId}
                        type="button"
                        className={`chip ${cardTheme === themeId ? 'active' : ''}`}
                        onClick={() => {
                          setCardTheme(themeId);
                          setSavedRecordId(null);
                        }}
                      >
                        <span
                          className="stat-dot"
                          style={{
                            background: pal.bgStart,
                            border: `1.5px solid ${pal.borderOuter}`,
                            width: 11,
                            height: 11,
                          }}
                        />
                        {pal.label}
                      </button>
                    );
                  })}
                </div>

                <div className="chip-row" style={{ marginTop: 10 }}>
                  {activeStrongs && (
                    <button
                      type="button"
                      className={`chip ${includeStrongs ? 'gold' : ''}`}
                      onClick={() => setIncludeStrongs((v) => !v)}
                    >
                      {includeStrongs ? '✓ ' : ''}Strong&apos;s {activeStrongs.code} (
                      {activeStrongs.gloss})
                    </button>
                  )}
                  {teachings.length > 0 && (
                    <button
                      type="button"
                      className={`chip ${includeTeachingCredit ? 'gold' : ''}`}
                      onClick={() => setIncludeTeachingCredit((v) => !v)}
                    >
                      {includeTeachingCredit ? '✓ ' : ''}RCN Teaching Attribution
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Format & Overlay Controls */}
            <div>
              <span className="eyebrow" style={{ display: 'block', marginBottom: 7 }}>
                4. Aspect Ratio &amp; KJV Text Layout
              </span>
              <div className="chip-row" style={{ marginBottom: engine === 'ai' ? 8 : 0 }}>
                {ASPECT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`chip ${aspectRatio === opt.id ? 'active' : ''}`}
                    onClick={() => setAspectRatio(opt.id)}
                  >
                    <span className="mono">{opt.label}</span> · {opt.hint}
                  </button>
                ))}
              </div>
              {engine === 'ai' && (
                <div className="chip-row">
                  {OVERLAY_OPTIONS.map((ov) => (
                    <button
                      key={ov.id}
                      type="button"
                      className={`chip ${overlayMode === ov.id ? 'gold' : ''}`}
                      onClick={() => setOverlayMode(ov.id)}
                    >
                      {ov.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Optional Art Direction Refinement (AI mode) */}
            {engine === 'ai' && (
              <div>
                <span className="eyebrow" style={{ display: 'block', marginBottom: 7 }}>
                  Optional Art Direction (Art-Only Guardrails Always Active)
                </span>
                <input
                  className="input"
                  style={{ fontSize: 13.5 }}
                  aria-label="Optional art direction refinement"
                  placeholder="e.g., Quiet morning mist over Judean hills, warm oil texture..."
                  value={refinement}
                  onChange={(e) => setRefinement(e.target.value)}
                />
                <div className="chip-row" style={{ marginTop: 7 }}>
                  {REFINEMENT_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className="chip"
                      style={{ padding: '4px 9px', fontSize: 11.5 }}
                      onClick={() =>
                        setRefinement((prev) =>
                          prev.toLowerCase().includes(chip.toLowerCase())
                            ? prev
                            : prev.trim()
                              ? `${prev.trim()}, ${chip.toLowerCase()}`
                              : chip,
                        )
                      }
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Generate Trigger & Soft Counter (AI mode) */}
            {engine === 'ai' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="chip-row">
                  <button
                    type="button"
                    className="btn"
                    disabled={generating}
                    onClick={handleGenerateAi}
                  >
                    {generating ? (
                      <>
                        <Loader2 size={15} className="vis-spin" />
                        {progress?.stage === 'illustrating'
                          ? `Illustrating ${progress.panelIndex}/${progress.panelTotal}…`
                          : 'Directing scene…'}
                      </>
                    ) : generated ? (
                      <>
                        <RefreshCw size={15} /> Regenerate{' '}
                        {scope === 'chapter' ? '4-Plate Sequence' : 'Study Plate'}
                      </>
                    ) : (
                      <>
                        <Sparkles size={15} /> Generate{' '}
                        {scope === 'chapter' ? '4-Plate Chapter Sequence' : 'Study Plate'}
                      </>
                    )}
                  </button>

                  {generating && (
                    <button
                      type="button"
                      className="btn secondary sm"
                      onClick={() => abortRef.current?.abort()}
                    >
                      Cancel
                    </button>
                  )}
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontSize: 12,
                    color: 'var(--muted)',
                  }}
                >
                  <span className="mono">
                    Today&apos;s plates: {quota.used}/{quota.limit}
                  </span>
                  {quota.used > 0 && (
                    <button
                      type="button"
                      className="link-btn"
                      style={{ fontSize: 11.5 }}
                      onClick={() => {
                        resetDailyVisualQuota();
                        setQuota(getDailyVisualQuota(aiStatus?.imageDailyLimit));
                        showToast('Daily plate counter reset');
                      }}
                    >
                      <RotateCcw size={11} /> Reset counter
                    </button>
                  )}
                </div>

                {errorMsg && (
                  <div className="vis-error-box" role="alert">
                    <p>{errorMsg}</p>
                    <button
                      type="button"
                      className="btn secondary sm"
                      style={{ marginTop: 8 }}
                      onClick={() => {
                        setEngine('card');
                        setErrorMsg(null);
                      }}
                    >
                      <Palette size={13} /> Switch to Instant Editorial Card (Offline)
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Live Preview Stage */}
          <div className="vis-stage">
            {engine === 'card' ? (
              <div className="vis-preview-shell">
                <div
                  className="vis-canvas-wrap"
                  style={{ aspectRatio: aspectCss }}
                  data-testid="editorial-card-preview"
                >
                  <canvas ref={canvasRef} className="vis-canvas" />
                </div>
                <div className="vis-stage-caption no-print">
                  <span className="eyebrow">Instant Offline Study Card · 0 API Calls</span>
                  <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
                    Crisp KJV typography rendered natively in your browser ({aspectRatio} PNG
                    ready).
                  </p>
                </div>
              </div>
            ) : generating ? (
              <div className="vis-empty-stage" style={{ aspectRatio: aspectCss }}>
                <Loader2 size={32} className="vis-spin" color="var(--primary)" />
                <h4 style={{ fontSize: 20, marginTop: 12 }}>
                  {progress?.message || 'Preparing grounded Study Bible plate…'}
                </h4>
                <p style={{ fontSize: 13.5, color: 'var(--muted)', maxWidth: '42ch', marginTop: 6 }}>
                  Artwork is generated 100% text-free and paired with verified King James Version
                  Scripture overlaid cleanly in code.
                </p>
              </div>
            ) : generated && currentPanel ? (
              <div className="vis-preview-shell">
                <div
                  className={`vis-plate-frame vis-plate-frame--${overlayMode} ${
                    aspectRatio === '16:9' ? 'is-wide' : ''
                  }`}
                  style={{ aspectRatio: aspectCss }}
                  data-testid="ai-plate-preview"
                >
                  <div className="vis-plate-art">
                    {currentPanelImgUrl ? (
                      <img
                        src={currentPanelImgUrl}
                        alt={`${currentPanel.verseRef} Study Bible illustration`}
                      />
                    ) : (
                      <div className="vis-art-placeholder">
                        <ImageIcon size={24} />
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

                {/* Multi-panel storyboard selector */}
                {generated.panels.length > 1 && (
                  <div className="vis-panel-strip no-print">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Previous plate"
                      disabled={activePanelIdx === 0}
                      onClick={() => setActivePanelIdx((i) => Math.max(0, i - 1))}
                    >
                      <ChevronLeft size={15} />
                    </button>
                    <div className="vis-panel-dots">
                      {generated.panels.map((p, idx) => (
                        <button
                          key={p.index}
                          type="button"
                          className={`chip ${idx === activePanelIdx ? 'active' : ''}`}
                          style={{ padding: '4px 10px', fontSize: 12 }}
                          onClick={() => setActivePanelIdx(idx)}
                        >
                          Plate {idx + 1} · v.{p.verseStart}
                          {p.verseEnd > p.verseStart ? `–${p.verseEnd}` : ''}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Next plate"
                      disabled={activePanelIdx === generated.panels.length - 1}
                      onClick={() =>
                        setActivePanelIdx((i) => Math.min(generated.panels.length - 1, i + 1))
                      }
                    >
                      <ChevronRight size={15} />
                    </button>
                  </div>
                )}

                <div className="vis-stage-caption">
                  <div className="chip-row" style={{ justifyContent: 'space-between' }}>
                    <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                      {generated.spec.chapterTitle}
                    </span>
                    <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
                      {generated.modelUsed}
                    </span>
                  </div>
                  {generated.spec.historicalSetting && (
                    <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 4 }}>
                      {generated.spec.historicalSetting}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="vis-empty-stage" style={{ aspectRatio: aspectCss }}>
                <span className="pill-badge pill-badge--gold mono">
                  {getVisualStyleMeta(aiStyle).label}
                </span>
                <h4 style={{ fontSize: 22, marginTop: 12 }}>{selectedRef}</h4>
                <p
                  style={{
                    fontFamily: 'var(--serif)',
                    fontSize: 15.5,
                    color: 'var(--ink-2)',
                    maxWidth: '44ch',
                    marginTop: 8,
                    lineHeight: 1.55,
                  }}
                >
                  &ldquo;
                  {selectedVerseText.length > 260
                    ? `${selectedVerseText.slice(0, 257).trimEnd()}…`
                    : selectedVerseText}
                  &rdquo;
                </p>
                <p style={{ fontSize: 12.5, color: 'var(--muted)', maxWidth: '42ch', marginTop: 12 }}>
                  Generates <strong>art-only</strong> Study Bible plates (zero baked-in text) with
                  accurate Levantine &amp; Ancient Near Eastern grounding, then overlays crisp KJV
                  Scripture in code.
                </p>
                <div className="chip-row no-print" style={{ marginTop: 16, justifyContent: 'center' }}>
                  <button type="button" className="btn sm" onClick={handleGenerateAi}>
                    <Sparkles size={14} /> Generate Study Plate
                  </button>
                  <button
                    type="button"
                    className="btn secondary sm"
                    onClick={() => setEngine('card')}
                  >
                    <Palette size={14} /> Preview Instant Card
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Dedicated Print-Only Multi-Panel Folio Sheet */}
        {generated && generated.panels.length > 0 && (
          <div className="vis-print-sheet" aria-hidden="true">
            <h2>
              {generated.spec.chapterTitle} ({selectedRef} · KJV)
            </h2>
            {generated.spec.historicalSetting && <p>{generated.spec.historicalSetting}</p>}
            <div className="vis-print-grid">
              {generated.panels.map((p) => (
                <figure key={p.index} className="vis-print-panel">
                  {p.mediaKey && panelUrls[p.mediaKey] && (
                    <img src={panelUrls[p.mediaKey]} alt={p.verseRef} />
                  )}
                  <figcaption>
                    <strong>
                      {p.verseRef} — {p.caption}
                    </strong>
                    <p>&ldquo;{p.verseText}&rdquo;</p>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        )}

        <div className="dialog-foot no-print">
          <div style={{ marginRight: 'auto' }}>
            {savedRecordId && onOpenJournalVisuals && (
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  onClose();
                  onOpenJournalVisuals();
                }}
              >
                View in Study Journal →
              </button>
            )}
          </div>
          <button
            type="button"
            className="btn secondary sm"
            disabled={!canSaveOrExport}
            onClick={() => window.print()}
          >
            <Printer size={14} /> Print / PDF
          </button>
          <button
            type="button"
            className="btn secondary sm"
            disabled={!canSaveOrExport || exporting}
            onClick={handleDownloadPng}
          >
            <Download size={14} /> {exporting ? 'Exporting…' : 'Download PNG'}
          </button>
          <button
            type="button"
            className="btn sm"
            disabled={!canSaveOrExport}
            onClick={handleSaveToJournal}
          >
            {savedRecordId ? (
              <>
                <BookmarkCheck size={14} /> Saved to Journal
              </>
            ) : (
              <>
                <BookmarkPlus size={14} /> Save to Journal
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
