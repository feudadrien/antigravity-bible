import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Eye,
  Headphones,
  Lightbulb,
  Pause,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { CURATED_MEMORY_PACKS } from '../data/readingPlans';
import type { MemoryVerseCard, SpokenPassageAudioSource } from '../data/types';
import { useOptionalAudioReader } from '../state/AudioReaderContext';
import { todayIsoDate, useStore } from '../state/store';

interface ScriptureMemoryDrillProps {
  onOpenBible: (bookSlug: string, chapter: number, verse?: number) => void;
}

type DrillStage = 1 | 2 | 3 | 4;

interface WordToken {
  raw: string;
  index: number;
  alpha: string;
  masked: boolean;
  hintText: string;
}

const STAGE_META: { stage: DrillStage; label: string; shortLabel: string; desc: string }[] = [
  {
    stage: 1,
    label: 'Read & Listen',
    shortLabel: '1 · Read',
    desc: 'Read the full KJV verse aloud or listen with audio narration.',
  },
  {
    stage: 2,
    label: 'Key-Word Blanks',
    shortLabel: '2 · Key Words',
    desc: 'Tap hidden key words to check your recall.',
  },
  {
    stage: 3,
    label: 'First-Letter Recall',
    shortLabel: '3 · First Letter',
    desc: 'Recall the verse using first-letter prompts.',
  },
  {
    stage: 4,
    label: 'Full Recall',
    shortLabel: '4 · Full Recall',
    desc: 'Recite from memory. Use Reveal Next Word if you need a hint.',
  },
];

function formatFirstLetterHint(raw: string): string {
  const match = raw.match(/^([^A-Za-z0-9']*)([A-Za-z0-9']+)([^A-Za-z0-9']*)$/);
  if (!match) return '___';
  const [, leading, core, trailing] = match;
  const first = core.slice(0, 1);
  const blanks = '_'.repeat(Math.max(2, Math.min(7, core.length - 1)));
  return `${leading}${first}${blanks}${trailing}`;
}

function tokenizeForStage(text: string, stage: DrillStage): WordToken[] {
  const rawWords = text.trim().split(/\s+/).filter(Boolean);
  let contentCounter = 0;

  const tokens = rawWords.map((raw, index) => {
    const alpha = raw.replace(/[^A-Za-z]/g, '');
    const isContentWord = alpha.length > 3;
    let masked = false;

    if (stage === 2) {
      if (isContentWord) {
        // Mask ~35% of content words (>3 chars) deterministically
        masked = contentCounter % 3 === 1;
        contentCounter += 1;
      }
    } else if (stage === 3) {
      // Mask ~75% of words
      masked = alpha.length > 0 && index % 4 !== 0;
    } else if (stage === 4) {
      // Full recall: mask every word
      masked = alpha.length > 0;
    }

    return {
      raw,
      index,
      alpha,
      masked,
      hintText: stage === 4 ? '_____' : formatFirstLetterHint(raw),
    };
  });

  // Guarantee at least one masked word in stage 2 for very short verses
  if (stage === 2 && tokens.length > 0 && !tokens.some((t) => t.masked)) {
    const longest = tokens.reduce(
      (best, cur) => (cur.alpha.length > best.alpha.length ? cur : best),
      tokens[0],
    );
    longest.masked = true;
  }

  return tokens;
}

function buildMemoryVerseAudioSource(card: MemoryVerseCard): SpokenPassageAudioSource {
  return {
    kind: 'spoken-passage',
    id: `memory-verse-${card.id}`,
    surface: 'devotion',
    title: card.ref,
    subtitle: 'Scripture Memory · KJV',
    recommendedMood: 'psalms-harp',
    returnRoute: '/plans/memory',
    turns: [
      {
        id: `memory-turn-${card.id}`,
        sectionKey: 'verse',
        label: card.ref,
        speaker: 'Narrator',
        role: 'narrator',
        text: `${card.ref}. ${card.text}`,
      },
    ],
  };
}

export const ScriptureMemoryDrill: React.FC<ScriptureMemoryDrillProps> = ({ onOpenBible }) => {
  const {
    state,
    addMemoryVerse,
    advanceMemoryVerseStage,
    removeMemoryVerse,
    showToast,
  } = useStore();
  const audio = useOptionalAudioReader();
  const todayIso = todayIsoDate();

  const [selectedId, setSelectedId] = useState<string | null>(
    state.memoryVerses[0]?.id ?? null,
  );
  const [stage, setStage] = useState<DrillStage>(state.memoryVerses[0]?.stage ?? 1);
  const [revealedIndices, setRevealedIndices] = useState<number[]>([]);
  const [announcement, setAnnouncement] = useState('');

  const activeCard = useMemo(() => {
    if (state.memoryVerses.length === 0) return null;
    return state.memoryVerses.find((v) => v.id === selectedId) ?? state.memoryVerses[0];
  }, [state.memoryVerses, selectedId]);

  useEffect(() => {
    if (!activeCard) {
      setSelectedId(null);
      return;
    }
    if (selectedId !== activeCard.id) {
      setSelectedId(activeCard.id);
      setStage(activeCard.stage);
      setRevealedIndices([]);
    }
  }, [activeCard, selectedId]);

  const tokens = useMemo(
    () => (activeCard ? tokenizeForStage(activeCard.text, stage) : []),
    [activeCard, stage],
  );

  const maskedIndices = useMemo(
    () => tokens.filter((t) => t.masked).map((t) => t.index),
    [tokens],
  );

  const revealedSet = useMemo(() => new Set(revealedIndices), [revealedIndices]);
  const hiddenRemaining = useMemo(
    () => maskedIndices.filter((idx) => !revealedSet.has(idx)),
    [maskedIndices, revealedSet],
  );

  const handleSelectCard = (card: MemoryVerseCard) => {
    setSelectedId(card.id);
    setStage(card.stage);
    setRevealedIndices([]);
    setAnnouncement(`Loaded ${card.ref} at Stage ${card.stage} of 4.`);
  };

  const handleChangeStage = (nextStage: DrillStage) => {
    setStage(nextStage);
    setRevealedIndices([]);
    const meta = STAGE_META[nextStage - 1];
    setAnnouncement(`Switched to Stage ${nextStage}: ${meta.label}.`);
  };

  const handleToggleBlank = (wordIndex: number, wordText: string) => {
    setRevealedIndices((prev) => {
      if (prev.includes(wordIndex)) {
        return prev.filter((i) => i !== wordIndex);
      }
      setAnnouncement(`Revealed word: ${wordText}`);
      return [...prev, wordIndex];
    });
  };

  const handleRevealNextHint = () => {
    if (hiddenRemaining.length === 0) {
      setAnnouncement('All hidden words are already revealed.');
      return;
    }
    const nextIdx = hiddenRemaining[0];
    const tok = tokens[nextIdx];
    setRevealedIndices((prev) => [...prev, nextIdx]);
    if (tok) {
      setAnnouncement(`Hint revealed: ${tok.raw}`);
    }
  };

  const handleRevealAll = () => {
    setRevealedIndices(maskedIndices);
    setAnnouncement('All words revealed.');
  };

  const handleResetBlanks = () => {
    setRevealedIndices([]);
    setAnnouncement('Blanks reset.');
  };

  const handleAddPack = (packId: string) => {
    const pack = CURATED_MEMORY_PACKS.find((p) => p.id === packId);
    if (!pack) return;
    let addedCount = 0;
    const existingIds = new Set(state.memoryVerses.map((v) => v.id));
    for (const verse of pack.verses) {
      if (!existingIds.has(verse.id)) {
        addMemoryVerse({ ...verse, pack: pack.title });
        addedCount += 1;
      }
    }
    if (addedCount > 0) {
      if (!selectedId && pack.verses[0]) {
        setSelectedId(pack.verses[0].id);
        setStage(1);
        setRevealedIndices([]);
      }
      showToast(`Added ${addedCount} ${addedCount === 1 ? 'verse' : 'verses'} from ${pack.title}`);
      setAnnouncement(`Added ${addedCount} verses from ${pack.title} to your memory deck.`);
    } else {
      showToast(`All verses from ${pack.title} are already in your deck`);
    }
  };

  const handleMarkMastered = () => {
    if (!activeCard) return;
    const nextStage = (Math.min(4, stage + 1) as DrillStage);
    advanceMemoryVerseStage(activeCard.id, nextStage, true);
    setStage(nextStage);
    setRevealedIndices([]);
    showToast(`${activeCard.ref} mastered! +10 pts · Next review scheduled`);
    setAnnouncement(
      `Mastered ${activeCard.ref}. Awarded 10 points and advanced to Stage ${nextStage}.`,
    );
  };

  const activeAudioId = activeCard ? `memory-verse-${activeCard.id}` : null;
  const isVerseAudioActive =
    Boolean(activeAudioId) &&
    audio?.session.sourceKind === 'spoken-passage' &&
    audio?.session.passageId === activeAudioId &&
    audio?.session.status !== 'idle';
  const isVerseAudioPlaying =
    isVerseAudioActive &&
    (audio?.session.status === 'playing' ||
      audio?.session.status === 'loading-script' ||
      audio?.session.status === 'synthesizing');

  const handleListenVerse = () => {
    if (!activeCard || !audio) return;
    if (isVerseAudioActive) {
      audio.togglePlayPause();
    } else {
      void audio.playSpokenPassage(buildMemoryVerseAudioSource(activeCard));
    }
  };

  const dueCount = useMemo(
    () => state.memoryVerses.filter((v) => v.nextReviewIso <= todayIso).length,
    [state.memoryVerses, todayIso],
  );

  const stageMeta = STAGE_META[stage - 1];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Active Drill Card */}
      {activeCard ? (
        <section
          className="card memory-drill-card"
          aria-label="Active Scripture Memory Drill"
          data-testid="memory-drill-card"
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginBottom: 14,
            }}
          >
            <div>
              <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                SCRIPTURE MEMORY DRILL · STAGE {stage} OF 4
              </span>
              <h2 style={{ fontSize: 24, marginTop: 4 }}>
                {activeCard.ref}{' '}
                <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
                  · KJV
                </span>
              </h2>
            </div>

            <div className="chip-row" style={{ gap: 8 }}>
              <span className="pill-badge" data-testid="memory-mastered-badge">
                Mastered {activeCard.masteredCount}×
              </span>
              {activeCard.pack && <span className="pill-badge">{activeCard.pack}</span>}
              <button
                type="button"
                className="btn secondary sm"
                style={{ minHeight: 44 }}
                onClick={() =>
                  onOpenBible(activeCard.bookSlug, activeCard.chapter, activeCard.verseStart)
                }
              >
                <BookOpen size={14} aria-hidden="true" />
                <span>Study Bible</span>
              </button>
            </div>
          </div>

          {/* Stage progress bars & stage switcher */}
          <div
            className="memory-stage-bars"
            role="group"
            aria-label="Memory drill stage selector"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
              gap: 8,
              marginBottom: 18,
            }}
          >
            {STAGE_META.map((s) => {
              const isCurrent = stage === s.stage;
              return (
                <button
                  key={s.stage}
                  type="button"
                  className={`btn sm ${isCurrent ? '' : 'secondary'}`}
                  style={{ minHeight: 44, justifyContent: 'center' }}
                  aria-pressed={isCurrent}
                  data-testid={`memory-stage-btn-${s.stage}`}
                  onClick={() => handleChangeStage(s.stage)}
                >
                  {s.shortLabel}
                </button>
              );
            })}
          </div>

          <p style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 14 }}>
            <strong>Stage {stage} — {stageMeta.label}:</strong> {stageMeta.desc}
          </p>

          {/* Interactive Verse Stage */}
          <div
            className="memory-verse-stage"
            data-testid="memory-verse-stage"
            style={{
              fontFamily: 'var(--serif)',
              fontSize: 'clamp(18px, 2.4vw, 22px)',
              lineHeight: 1.85,
              padding: '20px 22px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--surface-elevated)',
              border: '1px solid var(--line)',
              marginBottom: 18,
            }}
          >
            {stage === 1 ? (
              <p style={{ margin: 0 }}>&ldquo;{activeCard.text}&rdquo;</p>
            ) : (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'baseline',
                  gap: '6px 7px',
                }}
              >
                {tokens.map((tok) => {
                  if (!tok.masked) {
                    return <span key={tok.index}>{tok.raw}</span>;
                  }
                  const isRevealed = revealedSet.has(tok.index);
                  return (
                    <button
                      key={tok.index}
                      type="button"
                      className={`memory-blank-pill ${isRevealed ? 'memory-blank-pill--revealed' : ''}`}
                      aria-pressed={isRevealed}
                      aria-label={
                        isRevealed
                          ? `Revealed word: ${tok.raw}`
                          : `Reveal hidden word starting with ${tok.alpha.slice(0, 1) || 'letter'}`
                      }
                      data-testid={`memory-blank-${tok.index}`}
                      onClick={() => handleToggleBlank(tok.index, tok.raw)}
                    >
                      {isRevealed ? tok.raw : tok.hintText}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Drill Controls */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div className="chip-row" style={{ gap: 8 }}>
              {audio && (
                <button
                  type="button"
                  className="btn secondary"
                  style={{ minHeight: 44 }}
                  data-testid="memory-listen-btn"
                  onClick={handleListenVerse}
                >
                  {isVerseAudioPlaying ? (
                    <Pause size={15} aria-hidden="true" />
                  ) : (
                    <Headphones size={15} aria-hidden="true" />
                  )}
                  <span>{isVerseAudioPlaying ? 'Pause Verse' : 'Listen Verse'}</span>
                </button>
              )}

              {stage > 1 && (
                <>
                  <button
                    type="button"
                    className="btn secondary"
                    style={{ minHeight: 44 }}
                    data-testid="memory-hint-btn"
                    disabled={hiddenRemaining.length === 0}
                    onClick={handleRevealNextHint}
                  >
                    <Lightbulb size={15} aria-hidden="true" />
                    <span>{stage === 4 ? 'Reveal Next Word' : 'Hint'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn secondary sm"
                    style={{ minHeight: 44 }}
                    onClick={
                      hiddenRemaining.length === 0 ? handleResetBlanks : handleRevealAll
                    }
                  >
                    {hiddenRemaining.length === 0 ? (
                      <>
                        <RotateCcw size={14} aria-hidden="true" />
                        <span>Hide Blanks</span>
                      </>
                    ) : (
                      <>
                        <Eye size={14} aria-hidden="true" />
                        <span>Reveal All</span>
                      </>
                    )}
                  </button>
                </>
              )}
            </div>

            <button
              type="button"
              className="btn"
              style={{ minHeight: 44 }}
              data-testid="memory-mastered-btn"
              onClick={handleMarkMastered}
            >
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>Mastered (+10 pts)</span>
            </button>
          </div>
        </section>
      ) : (
        <section
          className="card memory-drill-card"
          aria-label="Empty Scripture Memory Deck"
          style={{ padding: 24 }}
        >
          <span className="eyebrow" style={{ color: 'var(--gold)' }}>
            SCRIPTURE MEMORY DECK
          </span>
          <h2 style={{ fontSize: 22, marginTop: 6, marginBottom: 8 }}>
            Hide the Word in your heart
          </h2>
          <p style={{ color: 'var(--muted)', fontSize: 14.5, maxWidth: 620 }}>
            Your memory deck is ready. Pick any curated KJV verse pack below to begin your
            4-stage active recall drills, or tap <strong>Memorize</strong> on any verse in the
            Study Bible.
          </p>
        </section>
      )}

      {/* User's Memory Deck List */}
      {state.memoryVerses.length > 0 && (
        <section aria-label="Your Memory Deck">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 12,
            }}
          >
            <h2 style={{ fontSize: 20 }}>
              Your Memory Deck ({state.memoryVerses.length}{' '}
              {state.memoryVerses.length === 1 ? 'verse' : 'verses'})
            </h2>
            <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
              {dueCount} due for review today
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
              gap: 12,
            }}
          >
            {state.memoryVerses.map((card) => {
              const isSelected = activeCard?.id === card.id;
              const isDue = card.nextReviewIso <= todayIso;
              return (
                <div
                  key={card.id}
                  className="card"
                  style={{
                    padding: 16,
                    borderColor: isSelected ? 'var(--primary)' : undefined,
                    boxShadow: isSelected ? '0 0 0 1px var(--primary)' : undefined,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        marginBottom: 6,
                      }}
                    >
                      <h3 style={{ fontSize: 16, margin: 0 }}>{card.ref}</h3>
                      <span
                        className={`pill-badge ${isDue ? '' : 'pill-badge--good'}`}
                        style={{ fontSize: 11 }}
                      >
                        {isDue ? 'Due' : `Stage ${card.stage}/4`}
                      </span>
                    </div>
                    <p
                      style={{
                        fontFamily: 'var(--serif)',
                        fontSize: 13.5,
                        color: 'var(--muted)',
                        margin: 0,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      &ldquo;{card.text}&rdquo;
                    </p>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <button
                      type="button"
                      className={`btn sm ${isSelected ? '' : 'secondary'}`}
                      style={{ minHeight: 44 }}
                      aria-pressed={isSelected}
                      onClick={() => handleSelectCard(card)}
                    >
                      {isSelected ? 'Drilling Now' : 'Practice'}
                    </button>
                    <button
                      type="button"
                      className="btn secondary sm"
                      style={{ minHeight: 44, minWidth: 44, justifyContent: 'center' }}
                      aria-label={`Remove ${card.ref} from memory deck`}
                      onClick={() => {
                        removeMemoryVerse(card.id);
                        showToast(`Removed ${card.ref} from memory deck`);
                      }}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Curated Memory Packs */}
      <section aria-label="Curated Scripture Memory Packs">
        <div style={{ marginBottom: 12 }}>
          <span className="eyebrow" style={{ color: 'var(--primary)' }}>
            CURATED KJV VERSE PACKS
          </span>
          <h2 style={{ fontSize: 20, marginTop: 4 }}>Add a Scripture Memory Pack</h2>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
            gap: 14,
          }}
        >
          {CURATED_MEMORY_PACKS.map((pack) => {
            const existingIds = new Set(state.memoryVerses.map((v) => v.id));
            const remaining = pack.verses.filter((v) => !existingIds.has(v.id)).length;
            const allAdded = remaining === 0;
            return (
              <div
                key={pack.id}
                className="card"
                style={{
                  padding: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginBottom: 6,
                    }}
                  >
                    <h3 style={{ fontSize: 17, margin: 0 }}>{pack.title}</h3>
                    <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                      {pack.verses.length} verses
                    </span>
                  </div>
                  <p style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 10 }}>
                    {pack.subtitle}
                  </p>
                  <div className="chip-row" style={{ gap: 6 }}>
                    {pack.verses.map((v) => (
                      <span key={v.id} className="pill-badge" style={{ fontSize: 11 }}>
                        {v.ref}
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  className={`btn sm ${allAdded ? 'secondary' : ''}`}
                  style={{ minHeight: 44, justifyContent: 'center' }}
                  disabled={allAdded}
                  data-testid={`add-memory-pack-${pack.id}`}
                  onClick={() => handleAddPack(pack.id)}
                >
                  {allAdded ? (
                    <>
                      <CheckCircle2 size={14} aria-hidden="true" />
                      <span>Pack Added</span>
                    </>
                  ) : (
                    <>
                      <Plus size={14} aria-hidden="true" />
                      <span>
                        <Sparkles size={13} aria-hidden="true" style={{ display: 'none' }} />
                        Add {pack.title} ({remaining})
                      </span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
