import React, { useEffect, useState } from 'react';
import {
  Award,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Flame,
  Headphones,
  Lock,
  MessageSquare,
  Pause,
  Play,
} from 'lucide-react';
import {
  ALL_LESSONS,
  LEARNING_PATHS,
  SOM_ALL_LESSONS,
  SOM_DAY_LESSONS,
  SOM_DAYS,
  SOM_ELECTIVE_LESSONS,
  SOM_PHASES,
  buildYoutubeWatchUrl,
  formatSeconds,
  getLessonById,
  isLessonUnlocked,
} from '../data';
import { loadBibleBook, parseScriptureRef } from '../data/bibleLoader';
import type { ActiveVideoState, CertificateRecord, LessonStep } from '../data/types';
import { buildLessonAudioSource } from '../services/spokenPassageBuilder';
import { useOptionalAudioReader } from '../state/AudioReaderContext';
import { useStore } from '../state/store';
import { RichScriptureText } from '../components/RichScriptureText';
import { VideoPlayer } from '../components/VideoPlayer';

interface LessonViewProps {
  pathId: string;
  lessonId: string;
  step: LessonStep;
  onChangeStep: (step: LessonStep) => void;
  onSelectLesson: (pathId: string, lessonId: string, step?: LessonStep) => void;
  onOpenPath: (pathId: string) => void;
  onOpenSom?: () => void;
  onOpenPlans?: (tab?: 'plans' | 'memory' | 'prayer') => void;
  onOpenScripture: (ref: string) => void;
  onAskPrompt: (prompt: string) => void;
  onDockVideo: (video: ActiveVideoState) => void;
  onOpenWatch: (videoId: string, seconds?: number) => void;
  onOpenCertificate: (cert: CertificateRecord) => void;
}

export const LessonView: React.FC<LessonViewProps> = ({
  pathId,
  lessonId,
  step,
  onChangeStep,
  onSelectLesson,
  onOpenPath,
  onOpenSom,
  onOpenPlans,
  onOpenScripture,
  onAskPrompt,
  onDockVideo,
  onOpenWatch,
  onOpenCertificate,
}) => {
  const {
    state,
    recordQuizAttempt,
    completeLesson,
    toggleLessonTakeaway,
    addMemoryVerse,
    showToast,
  } = useStore();
  const audio = useOptionalAudioReader();
  const lesson = getLessonById(lessonId) || ALL_LESSONS[0];
  const isSomLesson = lesson.pathId === 'som-2026' || pathId === 'som-2026';
  const parentPath = isSomLesson
    ? undefined
    : LEARNING_PATHS.find((p) => p.id === (pathId || lesson.pathId));
  const isCompleted = state.completedLessons.includes(lesson.id);

  // Reading-first default: collapse inline video embeds on SOM lessons (expand & play in 1 click on demand)
  const [showAllClips, setShowAllClips] = useState<boolean>(!isSomLesson);
  const [expandedClips, setExpandedClips] = useState<Record<number, boolean>>({});
  const [autoplayClips, setAutoplayClips] = useState<Record<number, boolean>>({});
  const [mobileSyllabusOpen, setMobileSyllabusOpen] = useState<boolean>(false);

  useEffect(() => {
    setShowAllClips(!isSomLesson);
    setExpandedClips({});
    setAutoplayClips({});
    setMobileSyllabusOpen(false);
  }, [lesson.id, isSomLesson]);

  const lessonAudioId = `lesson-${lesson.id}`;
  const isThisLessonActive =
    audio?.session.sourceKind === 'spoken-passage' &&
    audio?.session.passageId === lessonAudioId &&
    audio?.session.status !== 'idle';
  const isThisLessonPlaying =
    isThisLessonActive &&
    (audio?.session.status === 'playing' ||
      audio?.session.status === 'loading-script' ||
      audio?.session.status === 'synthesizing');
  const activeSectionKey = isThisLessonActive ? audio?.session.activeSectionKey : null;

  const existingEntry = state.journalEntries.find((j) => j.id === `lesson-${lesson.id}`);
  const [reflection, setReflection] = useState(existingEntry?.body || '');

  useEffect(() => {
    const found = state.journalEntries.find((j) => j.id === `lesson-${lesson.id}`);
    setReflection(found?.body || '');
  }, [lesson.id]);

  const quizState = state.quizProgress[lesson.id] || {
    answeredCorrect: [],
    wrongAttempts: {},
  };
  const allQuizCorrect =
    lesson.quiz.length > 0 &&
    lesson.quiz.every((_, idx) => quizState.answeredCorrect.includes(idx));
  const applyUnlocked = allQuizCorrect || isCompleted;

  const activePlayerMode = state.playerMode;

  const playSegment = (sec: number, endSec: number | undefined, topicTitle: string) => {
    if (activePlayerMode === 'top') {
      onDockVideo({
        videoId: lesson.videoId,
        startSeconds: sec,
        clipEnd: endSec ?? sec + 55,
        title: topicTitle,
        teacher: lesson.companionVideo?.teacherFull || lesson.teacherFull,
        lessonId: lesson.id,
      });
    }
  };

  const letters = ['A', 'B', 'C', 'D'];
  const checkedTakeaways = state.somChecklistProgress[lesson.id] || [];
  const somDaysDone = SOM_DAY_LESSONS.filter((l) => state.completedLessons.includes(l.id)).length;
  const somTotalDone = SOM_ALL_LESSONS.filter((l) => state.completedLessons.includes(l.id)).length;
  const somDayObj = SOM_DAYS.find((d) => d.lessonId === lesson.id);
  const somCert = state.certificates.find((c) => c.targetId === 'som-2026');
  const activePathCert = parentPath
    ? state.certificates.find((c) => c.targetId === parentPath.id)
    : undefined;

  const handleMemorizeFirstScripture = async () => {
    const first = lesson.scriptures[0];
    if (!first) return;
    const parsed = parseScriptureRef(first.ref);
    if (!parsed) {
      onOpenScripture(first.ref);
      return;
    }
    const verseStart = parsed.verseStart ?? 1;
    const verseId = `${parsed.bookSlug}-${parsed.chapter}:${verseStart}`;
    if (state.memoryVerses.some((m) => m.id === verseId)) {
      if (onOpenPlans) {
        onOpenPlans('memory');
      } else {
        showToast(`${first.ref} is already in your Memory Deck`);
      }
      return;
    }
    try {
      const book = await loadBibleBook(parsed.bookSlug);
      const chVerses = book.chapters[String(parsed.chapter)] || [];
      const verseEnd = parsed.verseEnd ?? verseStart;
      const snippet = chVerses
        .filter((v) => v.v >= verseStart && v.v <= Math.min(verseEnd, verseStart + 2))
        .map((v) => v.text)
        .join(' ');
      if (!snippet) {
        onOpenScripture(first.ref);
        return;
      }
      addMemoryVerse({
        id: verseId,
        ref: first.ref,
        bookSlug: parsed.bookSlug,
        chapter: parsed.chapter,
        verseStart,
        text: snippet,
      });
      showToast(`Added ${first.ref} to Memory Deck`);
      onOpenPlans?.('memory');
    } catch {
      onOpenScripture(first.ref);
    }
  };

  const renderSomSyllabusList = (onPick?: () => void) => (
    <>
      {SOM_PHASES.map((phase) => {
        const phaseDays = SOM_DAYS.filter((d) => d.phase === phase.id);
        return (
          <div key={phase.id} style={{ marginTop: 12 }}>
            <span className="eyebrow" style={{ color: 'var(--gold)', fontSize: 10.5 }}>
              {phase.label} · {phase.daysRange}
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
              {phaseDays.map((d) => {
                const l = getLessonById(d.lessonId);
                if (!l) return null;
                const done = state.completedLessons.includes(l.id);
                const current = l.id === lesson.id;
                return (
                  <button
                    key={l.id}
                    type="button"
                    className={`ask-thread-btn ${current ? 'active' : ''}`}
                    onClick={() => {
                      onPick?.();
                      onSelectLesson('som-2026', l.id, 'learn');
                    }}
                  >
                    <span
                      style={{
                        minWidth: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      D{d.day}. {(l.shortTitle || l.title).replace(/^Day \d+:\s*/, '')}
                    </span>
                    {done && <CheckCircle2 size={14} color="var(--good)" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
        <span className="eyebrow" style={{ fontSize: 10.5 }}>
          Faculty Seminars ({SOM_ELECTIVE_LESSONS.length})
        </span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
          {SOM_ELECTIVE_LESSONS.map((s) => {
            const done = state.completedLessons.includes(s.id);
            const current = s.id === lesson.id;
            return (
              <button
                key={s.id}
                type="button"
                className={`ask-thread-btn ${current ? 'active' : ''}`}
                onClick={() => {
                  onPick?.();
                  onSelectLesson('som-2026', s.id, 'learn');
                }}
              >
                <span
                  style={{
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {s.shortTitle || s.title}
                </span>
                {done && <CheckCircle2 size={14} color="var(--good)" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );

  const firstScriptureRef = lesson.scriptures[0]?.ref;
  const firstParsed = firstScriptureRef ? parseScriptureRef(firstScriptureRef) : null;
  const firstMemoryId = firstParsed
    ? `${firstParsed.bookSlug}-${firstParsed.chapter}:${firstParsed.verseStart ?? 1}`
    : '';
  const firstInMemoryDeck = Boolean(
    firstMemoryId && state.memoryVerses.some((m) => m.id === firstMemoryId),
  );

  return (
    <div className={`lesson-layout ${isSomLesson ? 'lesson-layout--som' : ''}`}>
      <aside className="sticky-aside">
        <div
          className="card"
          style={{ padding: 18 }}
          data-testid={isSomLesson ? 'som-syllabus-sidebar' : 'path-syllabus-sidebar'}
        >
          <span className="eyebrow">
            {isSomLesson
              ? 'School of Ministry 2026'
              : parentPath
                ? parentPath.title
                : lesson.category}
          </span>
          <h3 style={{ fontSize: 19, margin: '6px 0 8px' }}>
            {isSomLesson
              ? `${somDaysDone} of ${SOM_DAY_LESSONS.length} Days`
              : parentPath
                ? `${parentPath.coreLessons.filter((c) => state.completedLessons.includes(c.id)).length} of ${parentPath.coreLessonsCount} Core`
                : lesson.parentLabel}
          </h3>

          {isSomLesson && (
            <>
              <div className="progress-bar-track">
                <div
                  className="progress-bar-fill"
                  style={{
                    width: `${Math.round(
                      (somDaysDone / Math.max(1, SOM_DAY_LESSONS.length)) * 100,
                    )}%`,
                  }}
                />
              </div>
              <div className="mono" style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 6 }}>
                {somTotalDone}/{SOM_ALL_LESSONS.length} total guides
              </div>
              {renderSomSyllabusList()}
            </>
          )}

          {parentPath && (
            <>
              <div className="progress-bar-track">
                <div
                  className="progress-bar-fill"
                  style={{
                    width: `${Math.round(
                      (parentPath.coreLessons.filter((c) => state.completedLessons.includes(c.id))
                        .length /
                        parentPath.coreLessonsCount) *
                        100,
                    )}%`,
                  }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }}>
                {parentPath.coreLessons.map((cl, idx) => {
                  const done = state.completedLessons.includes(cl.id);
                  const open = isLessonUnlocked(
                    parentPath,
                    idx,
                    state.completedLessons,
                    state.guidedLocksEnabled,
                    state.unlockedPaths,
                  );
                  const current = cl.id === lesson.id;
                  return (
                    <button
                      key={cl.id}
                      type="button"
                      disabled={!open}
                      className={`ask-thread-btn ${current ? 'active' : ''}`}
                      onClick={() => onSelectLesson(parentPath.id, cl.id, 'learn')}
                    >
                      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {cl.num}. {cl.title}
                      </span>
                      {done ? (
                        <CheckCircle2 size={14} color="var(--good)" />
                      ) : !open ? (
                        <Lock size={13} color="var(--faint)" />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {parentPath.supplements.some((s) => s.lessonId) && (
                <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
                  <span className="eyebrow">Expanded Video Lessons</span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                    {parentPath.supplements
                      .filter((s) => Boolean(s.lessonId))
                      .map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className={`ask-thread-btn ${lesson.id === s.lessonId ? 'active' : ''}`}
                          onClick={() => onSelectLesson(parentPath.id, s.lessonId!, 'learn')}
                        >
                          <span>{s.title}</span>
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </aside>

      <div>
        <div className="crumb">
          <button
            type="button"
            onClick={() => {
              if (isSomLesson && onOpenSom) {
                onOpenSom();
              } else {
                onOpenPath(parentPath ? parentPath.id : 'consecrated-life');
              }
            }}
          >
            {isSomLesson ? 'School of Ministry 2026' : parentPath ? parentPath.title : 'Paths'}
          </button>
          <span>/</span>
          <span>{lesson.shortTitle || lesson.title}</span>
        </div>

        {/* Mobile Compact SOM Syllabus Picker */}
        {isSomLesson && (
          <details
            className="som-mobile-syllabus"
            data-testid="som-mobile-syllabus"
            open={mobileSyllabusOpen}
            onToggle={(e) => setMobileSyllabusOpen((e.currentTarget as HTMLDetailsElement).open)}
          >
            <summary>
              <span>
                SOM Syllabus ·{' '}
                {somDayObj
                  ? `Day ${somDayObj.day} of ${SOM_DAYS.length}`
                  : lesson.somDayNum
                    ? `Day ${lesson.somDayNum} of ${SOM_DAYS.length}`
                    : 'Faculty Seminar'}
              </span>
              <ChevronDown size={15} aria-hidden="true" />
            </summary>
            <div className="som-mobile-syllabus-list">
              {renderSomSyllabusList(() => setMobileSyllabusOpen(false))}
            </div>
          </details>
        )}

        <span className="eyebrow" style={{ color: parentPath?.tint || 'var(--primary)' }}>
          {isSomLesson && lesson.parentLabel ? `${lesson.parentLabel} · ` : ''}
          {lesson.teacherFull} · {lesson.minutes} min read
        </span>
        <h1 style={{ fontSize: 'clamp(28px, 3.8vw, 38px)', margin: '8px 0 10px' }}>
          {lesson.title}
        </h1>

        <div className="chip-row" style={{ marginBottom: 6 }}>
          <span className="mono" style={{ fontSize: 12.5, color: 'var(--muted)' }}>
            {lesson.minutes} min read · {lesson.scriptures.length} key scriptures
            {isSomLesson ? ` · Source recording ${lesson.duration}` : ''}
          </span>
          {lesson.companionVideo && (
            <button
              type="button"
              className="link-btn"
              style={{ fontSize: 12.5 }}
              onClick={() => onOpenWatch(lesson.companionVideo!.videoId, lesson.defaultStart || undefined)}
            >
              Companion Message: {lesson.companionVideo.title} ›
            </button>
          )}
        </div>

        <div className="steps-bar" role="tablist" aria-label="Lesson steps">
          <button
            type="button"
            role="tab"
            aria-selected={step === 'learn'}
            className={`step-tab ${step === 'learn' ? 'active' : ''}`}
            onClick={() => onChangeStep('learn')}
          >
            1 · Learn
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={step === 'check'}
            className={`step-tab ${step === 'check' ? 'active' : ''}`}
            onClick={() => onChangeStep('check')}
          >
            2 · Check
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={step === 'apply'}
            disabled={!applyUnlocked}
            className={`step-tab ${step === 'apply' ? 'active' : ''}`}
            onClick={() => onChangeStep('apply')}
          >
            3 · Apply
          </button>
        </div>

        {/* STEP 1: LEARN */}
        {step === 'learn' && (
          <div>
            <div
              className={`key-idea spoken-block ${activeSectionKey === 'key-idea' ? 'spoken-block--active' : ''}`}
              data-section-key="key-idea"
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span className="eyebrow" style={{ color: 'var(--primary)' }}>
                  Key Idea
                </span>
                <div className="chip-row" style={{ gap: 8 }}>
                  {isSomLesson && (
                    <button
                      type="button"
                      className="btn secondary sm"
                      data-testid="lesson-toggle-clips-btn"
                      aria-pressed={showAllClips}
                      onClick={() =>
                        setShowAllClips((prev) => {
                          const next = !prev;
                          if (!next) {
                            setExpandedClips({});
                            setAutoplayClips({});
                          }
                          return next;
                        })
                      }
                    >
                      <Play size={12} aria-hidden="true" />
                      <span>{showAllClips ? 'Hide video clips' : 'Show all clips'}</span>
                    </button>
                  )}
                  {audio && (
                    <button
                      type="button"
                      className={`btn secondary sm bb-listen-btn ${isThisLessonActive ? 'is-playing' : ''}`}
                      data-testid="lesson-listen-btn"
                      aria-label={
                        isThisLessonPlaying
                          ? `Pause audio lesson: ${lesson.title}`
                          : `Listen to lesson: ${lesson.title}`
                      }
                      onClick={() => {
                        if (isThisLessonActive) {
                          audio.togglePlayPause();
                        } else {
                          void audio.playSpokenPassage(buildLessonAudioSource(lesson, lesson.pathId));
                        }
                      }}
                    >
                      {isThisLessonPlaying ? (
                        <Pause size={13} aria-hidden="true" />
                      ) : (
                        <Headphones size={13} aria-hidden="true" />
                      )}
                      <span>
                        {isThisLessonPlaying
                          ? 'Listening'
                          : isThisLessonActive
                            ? 'Resume'
                            : 'Listen to Lesson'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
              <p style={{ fontSize: 15.5, marginTop: 6 }}>{lesson.keyIdea}</p>
            </div>

            {isSomLesson && lesson.timestamps.length > 0 && (
              <div
                className="card som-timestamps-strip"
                data-testid="lesson-timestamps-strip"
                role="region"
                aria-label="Preselected Video Timestamps"
              >
                <div className="som-timestamps-head">
                  <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                    Preselected Video Timestamps ({lesson.timestamps.length} clips)
                  </span>
                  <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                    1-tap jump to exact teaching moment
                  </span>
                </div>
                <div className="som-timestamps-row">
                  {lesson.timestamps.map((ts, tIdx) => (
                    <button
                      key={`${ts.seconds}-${tIdx}`}
                      type="button"
                      className="chip som-ts-chip"
                      data-testid={`lesson-ts-chip-${tIdx}`}
                      onClick={() => {
                        if (activePlayerMode === 'top') {
                          playSegment(ts.seconds, ts.clipEnd, ts.topic || lesson.title);
                        } else {
                          setExpandedClips((prev) => ({ ...prev, [tIdx]: true }));
                          setAutoplayClips((prev) => ({ ...prev, [tIdx]: true }));
                        }
                        if (typeof document !== 'undefined') {
                          const targetEl = document.getElementById(`lesson-sec-${tIdx}`);
                          if (targetEl && typeof targetEl.scrollIntoView === 'function') {
                            targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          }
                        }
                      }}
                    >
                      <Play size={11} aria-hidden="true" />
                      <span className="mono" style={{ fontWeight: 600 }}>
                        {formatSeconds(ts.seconds)}
                      </span>
                      <span className="som-ts-topic">{ts.topic}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {lesson.learnSections.map((sec, idx) => {
              const clipVisible = showAllClips || Boolean(expandedClips[idx]);
              const clipTitle =
                sec.momentTitle || lesson.timestamps[idx]?.topic || 'Watch source clip';
              const clipRange = `${formatSeconds(sec.seconds)}${
                sec.clipEnd ? `–${formatSeconds(sec.clipEnd)}` : ''
              }`;
              return (
                <section
                  key={idx}
                  id={`lesson-sec-${idx}`}
                  className={`learn-section spoken-block ${activeSectionKey === `sec-${idx}` ? 'spoken-block--active' : ''}`}
                  data-section-key={`sec-${idx}`}
                >
                  <h3>{sec.heading}</h3>
                  <p style={{ fontSize: 15.5, lineHeight: 1.72, marginBottom: 10 }}>
                    <RichScriptureText text={sec.body} onOpenScripture={onOpenScripture} />
                  </p>

                  {activePlayerMode === 'top' ? (
                    <button
                      type="button"
                      className="btn secondary sm lesson-clip-pill"
                      onClick={() =>
                        playSegment(
                          sec.seconds,
                          sec.clipEnd,
                          sec.momentTitle || sec.companionTitle || lesson.title,
                        )
                      }
                    >
                      <Play size={12} aria-hidden="true" />
                      Dock {sec.companionTeacher ? `${sec.companionTeacher} ` : ''}Clip ·{' '}
                      {formatSeconds(sec.seconds)}
                    </button>
                  ) : !clipVisible ? (
                    <button
                      type="button"
                      className="btn secondary sm lesson-clip-pill"
                      data-testid={`lesson-clip-toggle-${idx}`}
                      aria-expanded={false}
                      aria-label={`Watch source clip at ${clipRange}: ${clipTitle}`}
                      onClick={() => {
                        setExpandedClips((prev) => ({
                          ...prev,
                          [idx]: true,
                        }));
                        setAutoplayClips((prev) => ({
                          ...prev,
                          [idx]: true,
                        }));
                      }}
                    >
                      <Play size={12} aria-hidden="true" />
                      <span className="mono som-clip-pill-time">{clipRange}</span>
                      <span className="som-clip-pill-sep" aria-hidden="true">
                        ·
                      </span>
                      <span className="som-clip-pill-title">{clipTitle}</span>
                    </button>
                  ) : (
                    <div>
                      <VideoPlayer
                        key={`${lesson.id}-${idx}`}
                        videoId={lesson.videoId}
                        startSeconds={sec.seconds}
                        clipEnd={sec.clipEnd}
                        initiallyExpanded={Boolean(autoplayClips[idx])}
                        title={`${sec.companionTitle || lesson.title} (${sec.companionTeacher || lesson.teacherFull})`}
                        posterLabel={
                          sec.momentTitle || lesson.timestamps[idx]?.topic
                            ? `Watch moment (${formatSeconds(sec.seconds)}): ${sec.momentTitle || lesson.timestamps[idx]?.topic}`
                            : `Play teaching moment at ${formatSeconds(sec.seconds)}`
                        }
                        onDockToTop={() =>
                          onDockVideo({
                            videoId: lesson.videoId,
                            startSeconds: sec.seconds,
                            clipEnd: sec.clipEnd,
                            title: sec.momentTitle || sec.companionTitle || lesson.title,
                            teacher: sec.companionTeacher || lesson.teacherFull,
                            lessonId: lesson.id,
                          })
                        }
                        onOpenWatch={() => onOpenWatch(lesson.videoId, sec.seconds)}
                      />
                      {!showAllClips && (
                        <button
                          type="button"
                          className="link-btn"
                          style={{ fontSize: 12.5, marginTop: 4 }}
                          onClick={() => {
                            setExpandedClips((prev) => ({
                              ...prev,
                              [idx]: false,
                            }));
                            setAutoplayClips((prev) => ({
                              ...prev,
                              [idx]: false,
                            }));
                          }}
                        >
                          Hide source clip
                        </button>
                      )}
                    </div>
                  )}
                </section>
              );
            })}

            {lesson.quoteCards.map((q, idx) => (
              <figure key={idx} className="quote-figure">
                <span className="eyebrow">Teaching Anchor · {q.source}</span>
                <blockquote>&ldquo;{q.quote}&rdquo;</blockquote>
                <div className="chip-row">
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => onOpenWatch(lesson.videoId, q.seconds)}
                  >
                    ▶ Companion clip at {formatSeconds(q.seconds)}
                  </button>
                  <a
                    href={buildYoutubeWatchUrl(lesson.videoId, q.seconds)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="link-btn"
                  >
                    Open on YouTube <ExternalLink size={12} />
                  </a>
                </div>
              </figure>
            ))}

            {lesson.takeaways && lesson.takeaways.length > 0 && (
              <section
                className="card field-checklist"
                data-testid="ministerial-field-checklist"
                aria-label="Ministerial Field Checklist"
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    marginBottom: 10,
                  }}
                >
                  <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                    Ministerial Field Checklist
                  </span>
                  <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                    {checkedTakeaways.length}/{lesson.takeaways.length} checked
                  </span>
                </div>
                <div className="field-checklist-items">
                  {lesson.takeaways.map((item, tIdx) => {
                    const checked = checkedTakeaways.includes(tIdx);
                    return (
                      <button
                        key={tIdx}
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        data-testid={`field-checklist-item-${tIdx}`}
                        className={`field-checklist-item ${checked ? 'is-checked' : ''}`}
                        onClick={() => toggleLessonTakeaway(lesson.id, tIdx)}
                      >
                        <span className="field-checklist-box" aria-hidden="true">
                          {checked && <Check size={12} strokeWidth={3} />}
                        </span>
                        <span>{item}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="card" style={{ padding: 18, marginBottom: 24 }}>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <span className="eyebrow">Scriptures in this lesson</span>
                {firstScriptureRef && (
                  <button
                    type="button"
                    className="btn secondary sm"
                    data-testid="lesson-memorize-btn"
                    onClick={() => void handleMemorizeFirstScripture()}
                  >
                    <Brain size={13} aria-hidden="true" />
                    <span>
                      {firstInMemoryDeck
                        ? `Drill ${firstScriptureRef}`
                        : `Memorize ${firstScriptureRef}`}
                    </span>
                  </button>
                )}
              </div>
              <div className="chip-row" style={{ marginTop: 10 }}>
                {lesson.scriptures.map((s) => (
                  <button
                    key={s.ref}
                    type="button"
                    className="chip"
                    onClick={() => onOpenScripture(s.ref)}
                  >
                    Read {s.ref}
                  </button>
                ))}
              </div>
            </section>

            <div
              className="card"
              style={{
                padding: 18,
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <button
                type="button"
                className="btn secondary"
                onClick={() =>
                  onAskPrompt(
                    `Explain the key distinctions and scriptures in "${lesson.title}" (${lesson.scriptures.map((s) => s.ref).join(', ')}).`,
                  )
                }
              >
                <MessageSquare size={15} /> Ask Teachers about this lesson
              </button>

              <button type="button" className="btn" onClick={() => onChangeStep('check')}>
                Continue to knowledge check →
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: CHECK */}
        {step === 'check' && (
          <div>
            <p style={{ color: 'var(--muted)', marginBottom: 18 }}>
              Answer all {lesson.quiz.length} questions correctly to open the Apply step. You can
              try as many times as you need.
            </p>

            {lesson.quiz.map((q, qIdx) => {
              const solved = quizState.answeredCorrect.includes(qIdx);
              const wrongOpts = quizState.wrongAttempts[qIdx] || [];
              return (
                <div key={qIdx} className="card quiz-card">
                  <span className="eyebrow">
                    Question {qIdx + 1} of {lesson.quiz.length}
                  </span>
                  <h3 style={{ fontSize: 20, margin: '8px 0 14px' }}>
                    <RichScriptureText text={q.question} onOpenScripture={onOpenScripture} />
                  </h3>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {q.options.map((opt, oIdx) => {
                      const isRight = solved && oIdx === q.correctIndex;
                      const isWrong = wrongOpts.includes(oIdx);
                      return (
                        <button
                          key={oIdx}
                          type="button"
                          disabled={solved || isWrong}
                          className={`quiz-opt ${isRight ? 'right' : isWrong ? 'wrong' : ''}`}
                          onClick={() =>
                            recordQuizAttempt(lesson.id, qIdx, oIdx, q.correctIndex)
                          }
                        >
                          <span className="quiz-letter">{letters[oIdx] || oIdx + 1}</span>
                          <span>{opt}</span>
                        </button>
                      );
                    })}
                  </div>

                  {solved ? (
                    <div className="fb ok">
                      <strong>Correct.</strong> {q.explanation}
                    </div>
                  ) : wrongOpts.length > 0 ? (
                    <div className="fb no">
                      Not quite. Review the Learn notes or clip timestamps, then choose another
                      answer.
                    </div>
                  ) : null}
                </div>
              );
            })}

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
              <button
                type="button"
                className="btn secondary"
                onClick={() => onChangeStep('learn')}
              >
                ← Back to Learn
              </button>
              <button
                type="button"
                className="btn"
                disabled={!applyUnlocked}
                onClick={() => onChangeStep('apply')}
              >
                {applyUnlocked
                  ? 'Continue to Apply →'
                  : `Answer all ${lesson.quiz.length} correctly to unlock Apply`}
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: APPLY */}
        {step === 'apply' && (
          <div>
            <div
              className="card"
              style={{
                padding: 22,
                marginBottom: 20,
                borderLeft: '3px solid var(--gold)',
              }}
            >
              <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                The Charge
              </span>
              <h2 style={{ fontSize: 26, margin: '6px 0 10px' }}>{lesson.apply.chargeTitle}</h2>
              <p style={{ fontSize: 15.5, lineHeight: 1.68 }}>{lesson.apply.chargeBody}</p>
            </div>

            <div className="card" style={{ padding: 22, marginBottom: 22 }}>
              <span className="eyebrow">Your Reflection</span>
              <p style={{ fontWeight: 600, margin: '8px 0 12px' }}>
                {lesson.apply.reflectionPrompt}
              </p>
              <textarea
                className="textarea"
                aria-label="Lesson reflection"
                placeholder="Write freely. This saves locally to your Study Journal."
                value={reflection}
                onChange={(e) => setReflection(e.target.value)}
              />
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <button
                type="button"
                className="btn secondary"
                onClick={() => onChangeStep('check')}
              >
                ← Back to Check
              </button>

              <div className="chip-row">
                {onOpenPlans && (
                  <button
                    type="button"
                    className="btn secondary"
                    data-testid="lesson-pray-btn"
                    onClick={() => onOpenPlans('prayer')}
                  >
                    <Flame size={15} aria-hidden="true" /> Pray This Charge
                  </button>
                )}

                {activePathCert && (
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => onOpenCertificate(activePathCert)}
                  >
                    <Award size={15} /> View Path Certificate
                  </button>
                )}

                {isSomLesson && somCert && (
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => onOpenCertificate(somCert)}
                  >
                    <Award size={15} /> View SOM Certificate
                  </button>
                )}

                <button
                  type="button"
                  className="btn"
                  data-testid="lesson-complete-btn"
                  onClick={() => {
                    const earnedNow = completeLesson(lesson.id, reflection);
                    if (earnedNow.length > 0) {
                      const label =
                        earnedNow[0].targetId === 'som-2026'
                          ? 'School of Ministry 2026 completed! Certificate earned.'
                          : `Path completed! Certificate earned for ${earnedNow[0].title}`;
                      showToast(label);
                      onOpenCertificate(earnedNow[0]);
                    } else {
                      showToast('Lesson complete · +50 pts earned & reflection saved to Journal');
                    }
                    if (lesson.nextLessonId) {
                      const next = getLessonById(lesson.nextLessonId);
                      if (next) {
                        onSelectLesson(next.pathId, next.id, 'learn');
                      }
                    }
                  }}
                >
                  <CheckCircle2 size={16} />
                  {isCompleted ? 'Save Reflection & Continue' : 'Complete Lesson (+50 pts)'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
