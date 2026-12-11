import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, ExternalLink, Headphones, Lock, MessageSquare, Pause } from 'lucide-react';
import {
  ALL_LESSONS,
  LEARNING_PATHS,
  buildYoutubeWatchUrl,
  formatSeconds,
  getLessonById,
  isLessonUnlocked,
} from '../data';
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
  onOpenScripture,
  onAskPrompt,
  onDockVideo,
  onOpenWatch,
  onOpenCertificate,
}) => {
  const { state, recordQuizAttempt, completeLesson, showToast } = useStore();
  const audio = useOptionalAudioReader();
  const lesson = getLessonById(lessonId) || ALL_LESSONS[0];
  const isSomLesson = lesson.pathId === 'som-2026' || pathId === 'som-2026';
  const parentPath = LEARNING_PATHS.find((p) => p.id === (pathId || lesson.pathId));
  const isCompleted = state.completedLessons.includes(lesson.id);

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

  return (
    <div className="lesson-layout">
      <aside className="sticky-aside">
        <div className="card" style={{ padding: 18 }}>
          <span className="eyebrow">{parentPath ? parentPath.title : lesson.category}</span>
          <h3 style={{ fontSize: 19, margin: '6px 0 8px' }}>
            {parentPath
              ? `${parentPath.coreLessons.filter((c) => state.completedLessons.includes(c.id)).length} of ${parentPath.coreLessonsCount} Core`
              : lesson.parentLabel}
          </h3>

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

        <span className="eyebrow" style={{ color: parentPath?.tint || 'var(--primary)' }}>
          {lesson.teacherFull} · {lesson.duration}
        </span>
        <h1 style={{ fontSize: 'clamp(28px, 3.8vw, 38px)', margin: '8px 0 10px' }}>
          {lesson.title}
        </h1>

        <div className="chip-row" style={{ marginBottom: 6 }}>
          <span className="mono" style={{ fontSize: 12.5, color: 'var(--muted)' }}>
            {lesson.minutes} min · {lesson.scriptures.length} key scriptures
          </span>
          {lesson.companionVideo && (
            <button
              type="button"
              className="link-btn"
              style={{ fontSize: 12.5 }}
              onClick={() => onOpenWatch(lesson.companionVideo!.videoId)}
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
                  gap: 10,
                }}
              >
                <span className="eyebrow" style={{ color: 'var(--primary)' }}>
                  Key Idea
                </span>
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
              <p style={{ fontSize: 15.5, marginTop: 6 }}>{lesson.keyIdea}</p>
            </div>

            {lesson.learnSections.map((sec, idx) => (
              <section
                key={idx}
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
                    className="btn secondary sm"
                    onClick={() =>
                      playSegment(
                        sec.seconds,
                        sec.clipEnd,
                        sec.momentTitle || sec.companionTitle || lesson.title,
                      )
                    }
                  >
                    Dock {sec.companionTeacher ? `${sec.companionTeacher} ` : ''}Clip ·{' '}
                    {formatSeconds(sec.seconds)}
                  </button>
                ) : (
                  <VideoPlayer
                    videoId={lesson.videoId}
                    startSeconds={sec.seconds}
                    clipEnd={sec.clipEnd}
                    title={`${sec.companionTitle || lesson.title} (${sec.companionTeacher || lesson.teacherFull})`}
                    posterLabel={
                      sec.momentTitle
                        ? `Watch moment (${formatSeconds(sec.seconds)}): ${sec.momentTitle}`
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
                )}
              </section>
            ))}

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

            <section className="card" style={{ padding: 18, marginBottom: 24 }}>
              <span className="eyebrow">Scriptures in this lesson</span>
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
                {parentPath &&
                  state.certificates.find((c) => c.targetId === parentPath.id) && (
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() =>
                        onOpenCertificate(
                          state.certificates.find((c) => c.targetId === parentPath.id)!,
                        )
                      }
                    >
                      <Award size={15} /> View Path Certificate
                    </button>
                  )}

                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const earnedNow = completeLesson(lesson.id, reflection);
                    if (earnedNow.length > 0) {
                      showToast(`Path completed! Certificate earned for ${earnedNow[0].title}`);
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
