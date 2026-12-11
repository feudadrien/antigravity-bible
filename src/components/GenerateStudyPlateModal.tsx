import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Cloud,
  Frame,
  Image as ImageIcon,
  Layers,
  Loader2,
  Minus,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  BiblePassageTeaching,
  BibleVerse,
  BiblicalPersonProfile,
  BiblicalPlaceRecord,
  StudyPlateFinish,
  StudyPlateFormat,
} from '../data/types';
import { useModalDialog } from '../hooks/useModalDialog';
import { formatPassageRef, getDailyVisualQuota } from '../services/bibleVisualizerAi';
import { ensureFirebaseAiReady, type LiveAiStatus } from '../services/firebaseAi';
import {
  defaultFinishForFormat,
  generateStudyPlateResource,
  PLATE_FOCUS_SUGGESTIONS,
  recommendStudyPlateFormat,
  STUDY_PLATE_FINISHES,
  STUDY_PLATE_FORMATS,
  type GenerateStudyPlateResult,
  type StudyPlateProgress,
} from '../services/studyPlateGeneratorAi';

interface GenerateStudyPlateModalProps {
  open: boolean;
  bookSlug: string;
  bookName: string;
  chapter: number;
  verses: BibleVerse[];
  initialVerse: number;
  initialFocus?: string;
  chapterSummary?: string;
  teachings?: BiblePassageTeaching[];
  places?: BiblicalPlaceRecord[];
  people?: BiblicalPersonProfile[];
  onClose: () => void;
  onPlateGenerated: (result: GenerateStudyPlateResult) => void;
}

export const GenerateStudyPlateModal: React.FC<GenerateStudyPlateModalProps> = ({
  open,
  bookSlug,
  bookName,
  chapter,
  verses,
  initialVerse,
  initialFocus = '',
  chapterSummary,
  teachings,
  places,
  people,
  onClose,
  onPlateGenerated,
}) => {
  const minV = verses[0]?.v ?? 1;
  const maxV = verses[verses.length - 1]?.v ?? Math.max(1, initialVerse);
  const safeInit = Math.max(minV, Math.min(maxV, initialVerse || minV));

  const [verseStart, setVerseStart] = useState(safeInit);
  const [verseEnd, setVerseEnd] = useState(safeInit);

  const selectedText = useMemo(
    () =>
      verses
        .filter((v) => v.v >= verseStart && v.v <= verseEnd)
        .map((v) => v.text)
        .join(' '),
    [verses, verseStart, verseEnd],
  );

  const recommendedFormat = useMemo(
    () => recommendStudyPlateFormat(bookSlug, selectedText),
    [bookSlug, selectedText],
  );

  const [format, setFormat] = useState<StudyPlateFormat>(recommendedFormat);
  const [finish, setFinish] = useState<StudyPlateFinish>(defaultFinishForFormat(recommendedFormat));
  const [userFocus, setUserFocus] = useState(initialFocus);
  const [aiStatus, setAiStatus] = useState<LiveAiStatus | null>(null);
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState<StudyPlateProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    const clamped = Math.max(minV, Math.min(maxV, initialVerse || minV));
    setVerseStart(clamped);
    setVerseEnd(clamped);
    setUserFocus(initialFocus);
    setErrorMsg(null);
    setProgress(null);
    const rec = recommendStudyPlateFormat(
      bookSlug,
      verses.find((v) => v.v === clamped)?.text || '',
    );
    setFormat(rec);
    setFinish(defaultFinishForFormat(rec));
    void ensureFirebaseAiReady().then(setAiStatus);
  }, [open, bookSlug, chapter, initialVerse, initialFocus, minV, maxV, verses]);

  const titleId = useId();
  const dialogRef = useModalDialog(open, () => {
    if (!generating) onClose();
  });

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  if (!open) return null;

  const passageRef = formatPassageRef(bookName, chapter, verseStart, verseEnd);
  const selectedFormatMeta =
    STUDY_PLATE_FORMATS.find((f) => f.id === format) || STUDY_PLATE_FORMATS[0];
  const quota = getDailyVisualQuota(aiStatus?.imageDailyLimit ?? 50);

  const handleSelectFormat = (next: StudyPlateFormat) => {
    setFormat(next);
    setFinish(defaultFinishForFormat(next));
    setErrorMsg(null);
  };

  const handleGenerate = async () => {
    setErrorMsg(null);
    setGenerating(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await generateStudyPlateResource(
        {
          bookSlug,
          bookName,
          chapter,
          verses,
          verseStart,
          verseEnd,
          format,
          finish,
          userFocus: userFocus.trim() || undefined,
          chapterSummary,
          teachings,
          places,
          people,
        },
        {
          onProgress: setProgress,
          signal: controller.signal,
        },
      );
      onPlateGenerated(result);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/cancelled/i.test(msg)) {
        setErrorMsg(msg);
      }
    } finally {
      setGenerating(false);
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    if (generating) {
      abortRef.current?.abort();
      setGenerating(false);
      setProgress(null);
    } else {
      onClose();
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !generating) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="rcn-dialog-panel rcn-dialog-panel--wide"
        data-testid="generate-study-plate-modal"
      >
        <div className="dialog-head">
          <div>
            <div className="chip-row" style={{ gap: 6, marginBottom: 3 }}>
              <span className="pill-badge pill-badge--gold">On-Demand Study Bible Plate</span>
              <span className="pill-badge pill-badge--primary">
                <Cloud size={11} /> Shared Library
              </span>
            </div>
            <h2 id={titleId} style={{ fontSize: 22, lineHeight: 1.2 }}>
              Illustrate {passageRef}
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close Study Plate Composer"
            onClick={handleCancel}
          >
            <X size={16} />
          </button>
        </div>

        <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Passage Range Selector */}
          <div className="card" style={{ padding: 14, background: 'var(--surface-elevated)' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                  Anchored Passage (KJV)
                </span>
                <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>{passageRef}</div>
              </div>
              <div className="chip-row" style={{ gap: 6 }}>
                <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  Verses:
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Include previous verse"
                  disabled={generating || verseStart <= minV}
                  onClick={() => setVerseStart((v) => Math.max(minV, v - 1))}
                >
                  <Minus size={13} />
                </button>
                <span className="mono" style={{ fontSize: 12.5, fontWeight: 600 }}>
                  v.{verseStart}
                  {verseEnd > verseStart ? `–${verseEnd}` : ''}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Include next verse"
                  disabled={generating || verseEnd >= maxV || verseEnd - verseStart >= 10}
                  onClick={() => setVerseEnd((v) => Math.min(maxV, v + 1))}
                >
                  <Plus size={13} />
                </button>
                {verseEnd > verseStart && (
                  <button
                    type="button"
                    className="link-btn"
                    style={{ fontSize: 11.5 }}
                    disabled={generating}
                    onClick={() => {
                      setVerseStart(safeInit);
                      setVerseEnd(safeInit);
                    }}
                  >
                    Single verse
                  </button>
                )}
              </div>
            </div>
            <p
              style={{
                fontFamily: 'var(--serif)',
                fontSize: 14.5,
                color: 'var(--muted)',
                marginTop: 8,
                lineHeight: 1.55,
              }}
            >
              &ldquo;
              {selectedText.length > 360 ? `${selectedText.slice(0, 357).trimEnd()}…` : selectedText}
              &rdquo;
            </p>
          </div>

          {/* 4 Scholarly Plate Formats */}
          <div>
            <span className="eyebrow" style={{ display: 'block', marginBottom: 8 }}>
              1. Choose Study Bible Visual Format
            </span>
            <div className="gen-format-grid" role="radiogroup" aria-label="Study plate format">
              {STUDY_PLATE_FORMATS.map((fmt) => {
                const isSelected = format === fmt.id;
                const isRecommended = recommendedFormat === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={generating}
                    className={`gen-format-card ${isSelected ? 'active' : ''}`}
                    onClick={() => handleSelectFormat(fmt.id)}
                  >
                    <div className="chip-row" style={{ justifyContent: 'space-between', width: '100%' }}>
                      <span className="gen-format-icon">
                        {fmt.id === 'artifact' ? (
                          <Frame size={16} />
                        ) : fmt.id === 'annotated-diagram' ? (
                          <Layers size={16} />
                        ) : fmt.id === 'historical-scene' ? (
                          <ImageIcon size={16} />
                        ) : (
                          <BarChart3 size={16} />
                        )}
                      </span>
                      <span className={`pill-badge ${isRecommended ? 'pill-badge--gold' : ''}`}>
                        {isRecommended ? 'Recommended' : fmt.badge}
                      </span>
                    </div>
                    <strong style={{ fontSize: 14.5, marginTop: 6 }}>{fmt.label}</strong>
                    <span style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.45 }}>
                      {fmt.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Rendering Finish (only for illustrated plate modes) */}
          {selectedFormatMeta.usesImageModel && (
            <div>
              <span className="eyebrow" style={{ display: 'block', marginBottom: 8 }}>
                2. Scholarly Plate Finish
              </span>
              <div className="chip-row" style={{ gap: 6 }}>
                {STUDY_PLATE_FINISHES.map((fin) => (
                  <button
                    key={fin.id}
                    type="button"
                    disabled={generating}
                    className={`chip ${finish === fin.id ? 'active' : ''}`}
                    onClick={() => setFinish(fin.id)}
                  >
                    {fin.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Optional Art Direction / Study Focus */}
          <div>
            <span className="eyebrow" style={{ display: 'block', marginBottom: 6 }}>
              {selectedFormatMeta.usesImageModel ? '3.' : '2.'} Optional Study Focus (Leave blank to
              reuse / publish canonical plate)
            </span>
            <input
              type="text"
              className="input"
              disabled={generating}
              aria-label="Optional study focus"
              placeholder={`e.g. Focus on the exact details described in ${passageRef}…`}
              value={userFocus}
              onChange={(e) => setUserFocus(e.target.value)}
            />
            <div className="chip-row" style={{ marginTop: 7, gap: 6 }}>
              {PLATE_FOCUS_SUGGESTIONS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={generating}
                  className="chip"
                  style={{ padding: '3px 9px', fontSize: 11.5 }}
                  onClick={() => setUserFocus(chip)}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>

          {/* Shared Cloud Consistency Notice */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
              fontSize: 12.5,
              color: 'var(--muted)',
              padding: '9px 12px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--surface-elevated)',
              border: '1px solid var(--line)',
            }}
          >
            <span>
              <strong style={{ color: 'var(--ink)' }}>Shared Consistency:</strong> We check the
              shared Study Bible library first so every reader clicking {passageRef} sees the same
              scholarly plate—and cache it offline for instant replay.
            </span>
            {selectedFormatMeta.usesImageModel && (
              <span className="mono" style={{ fontSize: 11.5 }}>
                {quota.remaining}/{quota.limit} plates left today
              </span>
            )}
          </div>

          {/* Live Staged Progress */}
          {generating && progress && (
            <div
              className="card"
              aria-live="polite"
              style={{ padding: 14, borderColor: 'var(--primary)' }}
            >
              {(() => {
                const pct = Math.round((progress.step / Math.max(1, progress.totalSteps)) * 100);
                return (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Loader2 size={18} className="spin-icon" color="var(--primary)" />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 600 }}>{progress.message}</div>
                      <div
                        className="progress-bar-track"
                        role="progressbar"
                        aria-label={progress.message}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={pct}
                        style={{ marginTop: 8, height: 6 }}
                      >
                        <div className="progress-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                      {progress.step}/{progress.totalSteps}
                    </span>
                  </div>
                );
              })()}
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              style={{
                padding: '10px 14px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bad-soft)',
                border: '1px solid var(--bad)',
                color: 'var(--bad)',
                fontSize: 13,
              }}
            >
              {errorMsg}
            </div>
          )}
        </div>

        <div className="dialog-foot">
          <button
            type="button"
            className="btn ghost sm"
            style={{ marginRight: 'auto' }}
            onClick={handleCancel}
          >
            {generating ? 'Cancel Generation' : 'Close'}
          </button>

          <button
            type="button"
            className="btn"
            disabled={generating}
            onClick={handleGenerate}
          >
            {generating ? (
              <>
                <Loader2 size={15} className="spin-icon" /> Generating…
              </>
            ) : (
              <>
                <Sparkles size={15} /> Generate {selectedFormatMeta.shortLabel}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
