import React, { useEffect, useId, useMemo, useState } from 'react';
import { BookOpen, Check, Copy, Sparkles, X } from 'lucide-react';
import { getPassagesForVerse } from '../data';
import {
  getCachedBibleTeachingsIndex,
  loadBibleBook,
  loadBibleTeachingsIndex,
  parseAllScriptureRefs,
} from '../data/bibleLoader';
import type { BiblePassageTeaching, BibleTeachingsIndexFile, BibleVerse } from '../data/types';
import { useModalDialog } from '../hooks/useModalDialog';

interface ScriptureModalProps {
  scriptureRef: string | null;
  onClose: () => void;
  onOpenInBible: (bookSlug: string, chapter: number, verse?: number) => void;
}

export const ScriptureModal: React.FC<ScriptureModalProps> = ({
  scriptureRef,
  onClose,
  onOpenInBible,
}) => {
  const titleId = useId();
  const dialogRef = useModalDialog(Boolean(scriptureRef), onClose);
  const [verses, setVerses] = useState<BibleVerse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [teachingsIndex, setTeachingsIndex] = useState<BibleTeachingsIndexFile | null>(() =>
    getCachedBibleTeachingsIndex(),
  );

  const parsedList = useMemo(
    () => (scriptureRef ? parseAllScriptureRefs(scriptureRef) : []),
    [scriptureRef],
  );
  const parsed = parsedList[0] ?? null;

  useEffect(() => {
    if (!scriptureRef) return;
    setCopied(false);
  }, [scriptureRef]);

  useEffect(() => {
    if (!scriptureRef || teachingsIndex) return;
    let active = true;
    loadBibleTeachingsIndex()
      .then((idx) => {
        if (active) setTeachingsIndex(idx);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [scriptureRef, teachingsIndex]);

  useEffect(() => {
    if (!parsed) return;
    let active = true;
    setLoading(true);
    setError(null);
    loadBibleBook(parsed.bookSlug)
      .then((book) => {
        if (!active) return;
        const chVerses = book.chapters[String(parsed.chapter)] || [];
        const picked: BibleVerse[] = [];
        const seen = new Set<number>();
        for (const seg of parsedList) {
          if (seg.bookSlug !== parsed.bookSlug || seg.chapter !== parsed.chapter) continue;
          const start = seg.verseStart ?? 1;
          const end =
            seg.verseEnd ?? (seg.verseStart ? seg.verseStart : Math.min(8, chVerses.length));
          for (const v of chVerses) {
            if (v.v >= start && v.v <= end && !seen.has(v.v)) {
              seen.add(v.v);
              picked.push(v);
            }
          }
        }
        setVerses(picked.length > 0 ? picked : chVerses.slice(0, 6));
      })
      .catch(() => {
        if (!active) return;
        setError('Could not load KJV passage right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [scriptureRef, parsed?.bookSlug, parsed?.chapter]);

  const academyPassages: BiblePassageTeaching[] = useMemo(() => {
    if (!parsed || !teachingsIndex) return [];
    const chapterId = `${parsed.bookSlug}-${parsed.chapter}`;
    const chData = teachingsIndex.chapters?.[chapterId];
    if (!chData) return [];
    if (parsed.verseStart != null) {
      return getPassagesForVerse(chData, parsed.verseStart, true);
    }
    return chData.passages.slice(0, 4);
  }, [parsed, teachingsIndex]);

  const handleCopyVerses = () => {
    if (!scriptureRef || verses.length === 0) return;
    const text = `${scriptureRef} (KJV)\n${verses.map((v) => `${v.v} ${v.text}`).join('\n')}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  if (!scriptureRef) return null;

  const topTeaching = academyPassages[0];

  return (
    <div
      className="modal-backdrop modal-backdrop--stacked"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="rcn-dialog-panel"
      >
        <div className="dialog-head">
          <div>
            <span className="eyebrow">KJV Scripture Overlay</span>
            <h2 id={titleId} style={{ fontSize: 22, marginTop: 2 }}>
              {scriptureRef}
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close scripture preview"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="dialog-body">
          {loading && <p style={{ color: 'var(--muted)' }}>Loading KJV passage...</p>}
          {error && (
            <p role="alert" style={{ color: 'var(--bad)' }}>
              {error}
            </p>
          )}
          {!loading && !error && verses.length === 0 && (
            <p style={{ color: 'var(--muted)' }}>Passage unavailable.</p>
          )}
          {!loading &&
            !error &&
            verses.map((v) => (
              <p
                key={v.v}
                style={{
                  fontFamily: 'var(--serif)',
                  fontSize: 18,
                  lineHeight: 1.6,
                  marginBottom: 10,
                }}
              >
                <span className="mono" style={{ fontSize: 11.5, color: 'var(--gold)', marginRight: 8 }}>
                  {v.v}
                </span>
                {v.text}
              </p>
            ))}

          {!loading && !error && topTeaching && (
            <div className="scripture-modal-teaching">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                  marginBottom: 6,
                }}
              >
                <span
                  className="eyebrow"
                  style={{ color: 'var(--gold)', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                >
                  <Sparkles size={12} />
                  Taught in RCN Academy · {academyPassages.length}{' '}
                  {academyPassages.length === 1 ? 'note' : 'notes'}
                </span>
                <span className="pill-badge">{topTeaching.teacherFull}</span>
              </div>
              <div style={{ fontWeight: 600, fontSize: 14.5, marginBottom: 4 }}>
                {topTeaching.title}
              </div>
              <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.5 }}>
                {topTeaching.summary}
              </p>
            </div>
          )}
        </div>

        <div className="dialog-foot">
          {verses.length > 0 && (
            <button
              type="button"
              className="btn ghost sm"
              style={{ marginRight: 'auto' }}
              onClick={handleCopyVerses}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copied KJV' : 'Copy verse'}
            </button>
          )}
          {parsed && (
            <>
              {parsed.verseStart != null && (
                <button
                  type="button"
                  className="btn secondary sm"
                  onClick={() => {
                    onClose();
                    onOpenInBible(parsed.bookSlug, parsed.chapter);
                  }}
                >
                  Read all of {parsed.bookName} {parsed.chapter}
                </button>
              )}
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  onClose();
                  onOpenInBible(parsed.bookSlug, parsed.chapter, parsed.verseStart ?? undefined);
                }}
              >
                <BookOpen size={14} />
                Open in Study Bible
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
