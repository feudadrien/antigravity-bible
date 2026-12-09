import React, { useEffect, useState } from 'react';
import { BookOpen, X } from 'lucide-react';
import { loadBibleBook, parseScriptureRef } from '../data/bibleLoader';
import type { BibleVerse } from '../data/types';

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
  const [verses, setVerses] = useState<BibleVerse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = scriptureRef ? parseScriptureRef(scriptureRef) : null;

  useEffect(() => {
    if (!scriptureRef) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [scriptureRef, onClose]);

  useEffect(() => {
    if (!parsed) return;
    let active = true;
    setLoading(true);
    setError(null);
    loadBibleBook(parsed.bookSlug)
      .then((book) => {
        if (!active) return;
        const chVerses = book.chapters[String(parsed.chapter)] || [];
        const start = parsed.verseStart ?? 1;
        const end =
          parsed.verseEnd ?? (parsed.verseStart ? parsed.verseStart : Math.min(8, chVerses.length));
        const selected = chVerses.filter((v) => v.v >= start && v.v <= end);
        setVerses(selected.length > 0 ? selected : chVerses.slice(0, 6));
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
  }, [parsed?.bookSlug, parsed?.chapter, parsed?.verseStart, parsed?.verseEnd]);

  if (!scriptureRef) return null;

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
        aria-label={`${scriptureRef} KJV`}
        className="rcn-dialog-panel"
      >
        <div className="dialog-head">
          <div>
            <span className="eyebrow">KJV Scripture Preview</span>
            <h3 style={{ fontSize: 22, marginTop: 2 }}>{scriptureRef}</h3>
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
          {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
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
        </div>

        <div className="dialog-foot">
          {parsed && (
            <>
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
