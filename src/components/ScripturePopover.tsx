import React, { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { isVerseTaughtInMap } from '../data';
import { loadBibleBook, parseAllScriptureRefs } from '../data/bibleLoader';
import type { BibleVerse } from '../data/types';

export interface ScriptureHoverTarget {
  ref: string;
  rect: {
    top: number;
    bottom: number;
    left: number;
    right: number;
    width: number;
    height: number;
  };
}

interface ScripturePopoverProps {
  target: ScriptureHoverTarget | null;
  popoverId?: string;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  onDismiss?: () => void;
}

export const ScripturePopover: React.FC<ScripturePopoverProps> = ({
  target,
  popoverId,
  onMouseEnter,
  onMouseLeave,
  onDismiss,
}) => {
  const [verses, setVerses] = useState<BibleVerse[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const parsedList = target ? parseAllScriptureRefs(target.ref) : [];
  const primary = parsedList[0] ?? null;

  useEffect(() => {
    setVerses([]);
    setTotalCount(0);
    if (!primary) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    loadBibleBook(primary.bookSlug)
      .then((book) => {
        if (!active) return;
        const chVerses = book.chapters[String(primary.chapter)] || [];
        const picked: BibleVerse[] = [];
        const seen = new Set<number>();
        for (const seg of parsedList) {
          if (seg.bookSlug !== primary.bookSlug || seg.chapter !== primary.chapter) continue;
          const start = seg.verseStart ?? 1;
          const end = seg.verseEnd ?? (seg.verseStart ? seg.verseStart : Math.min(3, chVerses.length));
          for (const v of chVerses) {
            if (v.v >= start && v.v <= end && !seen.has(v.v)) {
              seen.add(v.v);
              picked.push(v);
            }
          }
        }
        const finalList = picked.length > 0 ? picked : chVerses.slice(0, 3);
        setTotalCount(finalList.length);
        setVerses(finalList.slice(0, 3));
      })
      .catch(() => {
        if (active) setVerses([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [target?.ref]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (onDismiss) {
          onDismiss();
        } else {
          onMouseLeave?.();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onDismiss, onMouseLeave]);

  if (!target || !primary || typeof window === 'undefined') return null;

  const width = Math.min(370, Math.max(260, window.innerWidth - 24));
  const centerX = target.rect.left + target.rect.width / 2;
  const clampedLeft = Math.min(
    Math.max(12, centerX - width / 2),
    Math.max(12, window.innerWidth - width - 12),
  );
  const spaceBelow = window.innerHeight - target.rect.bottom;
  const placeAbove = spaceBelow < 220 && target.rect.top > 200;

  const chapterId = `${primary.bookSlug}-${primary.chapter}`;
  const isTaught = primary.verseStart
    ? isVerseTaughtInMap(chapterId, primary.verseStart)
    : false;

  const style: React.CSSProperties = placeAbove
    ? {
        position: 'fixed',
        left: clampedLeft,
        bottom: window.innerHeight - target.rect.top + 8,
        width,
      }
    : {
        position: 'fixed',
        left: clampedLeft,
        top: target.rect.bottom + 8,
        width,
      };

  return (
    <div
      id={popoverId}
      className="scripture-popover"
      role="tooltip"
      aria-label={`${target.ref} KJV preview`}
      style={style}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div className="scripture-popover-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <BookOpen size={13} color="var(--primary)" />
          <strong style={{ fontSize: 13.5 }}>{target.ref}</strong>
          <span className="mono" style={{ fontSize: 10.5, color: 'var(--faint)' }}>
            KJV
          </span>
        </div>
        {isTaught && <span className="pill-badge pill-badge--gold">Taught in Academy</span>}
      </div>

      <div className="scripture-popover-body">
        {loading && verses.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--muted)' }}>Loading KJV text…</p>
        ) : verses.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--muted)' }}>Click to view passage.</p>
        ) : (
          <>
            {verses.map((v) => (
              <p key={v.v} className="scripture-popover-verse">
                <sup className="mono" style={{ color: 'var(--gold)', marginRight: 5 }}>
                  {v.v}
                </sup>
                {v.text}
              </p>
            ))}
            {totalCount > 3 && (
              <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                +{totalCount - 3} more {totalCount - 3 === 1 ? 'verse' : 'verses'} in full overlay…
              </p>
            )}
          </>
        )}
      </div>

      <div className="scripture-popover-foot">
        Click to open full KJV overlay &amp; Study Bible notes
      </div>
    </div>
  );
};
