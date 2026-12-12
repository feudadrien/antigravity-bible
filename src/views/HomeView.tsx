import React, { useMemo, useState } from 'react';
import {
  Award,
  Brain,
  Calendar,
  CheckCircle2,
  GraduationCap,
  Headphones,
  Heart,
  Lock,
  LockOpen,
  Pause,
  Play,
} from 'lucide-react';
import {
  DEVOTIONS,
  LEARNING_PATHS,
  PATH_TIERS,
  SOM_ALL_LESSONS,
  SOM_DAYS,
  SOM_MODULES,
  getLessonById,
  isPathUnlocked,
} from '../data';
import { getReadingPlanById } from '../data/readingPlans';
import type { ActiveVideoState, CertificateRecord, PathTier } from '../data/types';
import { buildDevotionAudioSource } from '../services/spokenPassageBuilder';
import { useOptionalAudioReader } from '../state/AudioReaderContext';
import { todayIsoDate, useStore } from '../state/store';

interface HomeViewProps {
  onOpenDevotion: (isoDate?: string) => void;
  onOpenPath: (pathId: string) => void;
  onOpenLesson: (pathId: string, lessonId: string) => void;
  onOpenSom: (dayNum?: number) => void;
  onOpenCertificate: (cert: CertificateRecord) => void;
  onOpenPlans?: (tab?: 'plans' | 'memory' | 'prayer') => void;
}

export function getRollingSevenDays(anchor = new Date()): {
  isoDate: string;
  dayOfWeek: number;
  shortDay: string;
  label: string;
  isToday: boolean;
}[] {
  const shortLetters = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const out = [];
  for (let offset = -6; offset <= 0; offset++) {
    const d = new Date(anchor);
    d.setDate(anchor.getDate() + offset);
    out.push({
      isoDate: todayIsoDate(d),
      dayOfWeek: d.getDay(),
      shortDay: shortLetters[d.getDay()],
      label: d.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      }),
      isToday: offset === 0,
    });
  }
  return out;
}

export const HomeView: React.FC<HomeViewProps> = ({
  onOpenDevotion,
  onOpenPath,
  onOpenLesson,
  onOpenSom,
  onOpenCertificate,
  onOpenPlans,
}) => {
  const {
    state,
    toggleGuidedLocks,
    dismissMissedQuestion,
  } = useStore();
  const audio = useOptionalAudioReader();
  const [tierFilter, setTierFilter] = useState<'All' | PathTier>('All');

  const rollingDays = useMemo(() => getRollingSevenDays(), []);
  const todayDay = rollingDays[rollingDays.length - 1];
  const todayDevotion =
    DEVOTIONS.find((d) => d.dayIndex === todayDay.dayOfWeek) || DEVOTIONS[0];
  const todayDone = Boolean(state.completedDevotions[todayDay.isoDate]);

  const activePlanSummary = useMemo(() => {
    if (!state.activeReadingPlan) return null;
    const plan = getReadingPlanById(
      state.activeReadingPlan.planId,
      state.activeReadingPlan.customPlan,
    );
    if (!plan) return null;
    const completed = (state.completedPlanDays[plan.id] ?? []).length;
    return {
      title: plan.title,
      completed,
      durationDays: plan.durationDays,
    };
  }, [state.activeReadingPlan, state.completedPlanDays]);

  const memoryDueCount = useMemo(
    () => state.memoryVerses.filter((v) => v.nextReviewIso <= todayDay.isoDate).length,
    [state.memoryVerses, todayDay.isoDate],
  );
  const todayDevotionAudioSource = useMemo(
    () => buildDevotionAudioSource(todayDevotion, todayDay.isoDate),
    [todayDevotion, todayDay.isoDate],
  );
  const todayDevotionAudioId = todayDevotionAudioSource.id;
  const isTodayDevotionActive =
    audio?.session.sourceKind === 'spoken-passage' &&
    audio?.session.passageId === todayDevotionAudioId &&
    audio?.session.status !== 'idle';
  const isTodayDevotionPlaying =
    isTodayDevotionActive &&
    (audio?.session.status === 'playing' ||
      audio?.session.status === 'loading-script' ||
      audio?.session.status === 'synthesizing');

  // Determine next unfinished Core Lesson for Start Here card
  const nextLessonTarget = useMemo(() => {
    for (const p of LEARNING_PATHS) {
      if (!isPathUnlocked(p, state.completedLessons, state.guidedLocksEnabled, state.unlockedPaths)) {
        continue;
      }
      for (const cl of p.coreLessons) {
        if (!state.completedLessons.includes(cl.id)) {
          return { path: p, lessonRef: cl };
        }
      }
    }
    return { path: LEARNING_PATHS[0], lessonRef: LEARNING_PATHS[0].coreLessons[0] };
  }, [state.completedLessons, state.guidedLocksEnabled, state.unlockedPaths]);

  const coreDoneCount = useMemo(
    () =>
      LEARNING_PATHS.reduce(
        (sum, p) => sum + p.coreLessons.filter((cl) => state.completedLessons.includes(cl.id)).length,
        0,
      ),
    [state.completedLessons],
  );
  const totalCoreLessons = 49;
  const expandedDoneCount = Math.max(0, state.completedLessons.length - coreDoneCount);
  const firstTryAccuracy =
    state.quizStats.firstTryTotal > 0
      ? `${Math.round((state.quizStats.firstTryCorrect / state.quizStats.firstTryTotal) * 100)}%`
      : '—';

  const reflectionsAndNotesCount =
    state.journalEntries.length +
    Object.keys(state.bibleHighlights).length +
    state.phraseHighlights.length +
    Object.keys(state.verseNotes).length;

  const filteredPaths =
    tierFilter === 'All'
      ? LEARNING_PATHS
      : LEARNING_PATHS.filter((p) => p.tier === tierFilter);

  const featuredSomModules = [
    getLessonById('som-day-01-consecration'),
    getLessonById('som-hermeneutics'),
    getLessonById('som-warfare-quarry'),
    getLessonById('trends-and-threats'),
  ].filter((x): x is NonNullable<typeof x> => Boolean(x));

  const scrollToPaths = () => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    document
      .getElementById('learning-paths-section')
      ?.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth' });
  };

  const countLabel = (n: number, singular: string, plural: string) =>
    `${n} ${n === 1 ? singular : plural}`;

  return (
    <div>
      {/* 1. Guided Learning Hero & Start Here Card (H1 first for strict heading hierarchy) */}
      <section className="hero-grid" aria-label="Guided Learning Overview">
        <div>
          <span className="eyebrow">Guided Learning · RCN Academy Expanded</span>
          <h1 className="hero-h1">
            Study the teaching <em>in order</em>, not in fragments.
          </h1>
          <p className="hero-lead">
            Ten ordered paths ({totalCoreLessons} core lessons) rooted in Apostle Arome
            Osayi&apos;s teachings, enriched with 33 topic-matched messages from Apostle Gideon
            Odoma and Apostle Daniel Ogidi, plus the 12-day RCN School of Ministry 2026 archive.
            Every quote links directly to the moment it was taught.
          </p>
          <div className="chip-row">
            <button
              type="button"
              className="btn secondary"
              onClick={() => onOpenSom()}
            >
              <GraduationCap size={16} />
              School of Ministry 2026
            </button>
            <button type="button" className="link-btn" onClick={scrollToPaths}>
              Browse all 10 paths ↓
            </button>
          </div>
        </div>

        <div className="card start-card">
          <span className="eyebrow" style={{ color: 'var(--gold)' }}>
            {coreDoneCount === 0 ? 'Start Here' : 'Continue'} · Path {nextLessonTarget.path.number} ·{' '}
            {nextLessonTarget.path.title}
          </span>
          <h2 style={{ fontSize: 24, marginTop: 8, marginBottom: 6 }}>
            {nextLessonTarget.lessonRef.title}
          </h2>
          <p className="mono" style={{ fontSize: 12.5, color: 'var(--muted)' }}>
            Lesson {nextLessonTarget.lessonRef.num} of {nextLessonTarget.path.coreLessonsCount} ·{' '}
            {nextLessonTarget.lessonRef.duration} · {nextLessonTarget.lessonRef.ref}
          </p>

          <div className="progress-bar-track" aria-hidden="true">
            <div
              className="progress-bar-fill"
              style={{ width: `${Math.round((coreDoneCount / totalCoreLessons) * 100)}%` }}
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
            <span style={{ fontSize: 13, color: 'var(--muted)' }}>
              {coreDoneCount} of {totalCoreLessons} core lessons complete
            </span>
            <button
              type="button"
              className="btn"
              onClick={() =>
                onOpenLesson(nextLessonTarget.path.id, nextLessonTarget.lessonRef.id)
              }
            >
              <Play size={14} fill="currentColor" />
              {coreDoneCount === 0
                ? `Begin lesson ${Number(nextLessonTarget.lessonRef.num)}`
                : `Continue lesson ${Number(nextLessonTarget.lessonRef.num)}`}
            </button>
          </div>
        </div>
      </section>

      {/* 2. Today's Word Daily Devotion Card */}
      <section className="devotion-banner" aria-label="Today's Word">
        <div className="devotion-top">
          <span className="eyebrow" style={{ color: 'var(--gold)' }}>
            TODAY&apos;S WORD · {todayDay.label.toUpperCase()}
          </span>

          <div className="day-strip" role="group" aria-label="Past 7 days devotion history">
            {rollingDays.map((day) => {
              const isDone = Boolean(state.completedDevotions[day.isoDate]);
              return (
                <button
                  key={day.isoDate}
                  type="button"
                  className={`day-circle ${day.isToday ? 'today' : ''} ${isDone ? 'done' : ''}`}
                  aria-current={day.isToday ? 'date' : undefined}
                  aria-pressed={isDone}
                  aria-label={`${day.label}${day.isToday ? ', today' : ''}${isDone ? ', done' : ''}`}
                  title={day.label}
                  onClick={() => onOpenDevotion(day.isoDate)}
                >
                  {day.shortDay}
                </button>
              );
            })}
          </div>
        </div>

        <blockquote className="devotion-quote">
          &ldquo;{todayDevotion.verseText}&rdquo;
        </blockquote>
        <p className="mono" style={{ fontSize: 12.5, color: 'var(--muted)' }}>
          {todayDevotion.scriptureRef} · KJV
        </p>

        <div className="devotion-bottom">
          <div>
            <h2 style={{ fontSize: 22, marginBottom: 4 }}>{todayDevotion.title}</h2>
            <p style={{ color: 'var(--muted)', fontSize: 14.5 }}>{todayDevotion.hook}</p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            {todayDone && (
              <span className="pill-badge pill-badge--good">
                <CheckCircle2 size={13} /> Done today
              </span>
            )}
            {audio && (
              <button
                type="button"
                className={`btn secondary sm bb-listen-btn ${isTodayDevotionPlaying ? 'is-playing' : ''}`}
                data-testid="home-devotion-listen-btn"
                aria-label={
                  isTodayDevotionPlaying
                    ? `Pause audio devotion: ${todayDevotion.title}`
                    : `Listen to today's devotion: ${todayDevotion.title}`
                }
                onClick={() => {
                  if (isTodayDevotionActive) {
                    audio.togglePlayPause();
                  } else {
                    void audio.playSpokenPassage(
                      buildDevotionAudioSource(todayDevotion, todayDay.isoDate),
                    );
                  }
                }}
              >
                {isTodayDevotionPlaying ? (
                  <Pause size={14} aria-hidden="true" />
                ) : (
                  <Headphones size={14} aria-hidden="true" />
                )}
                <span>
                  {isTodayDevotionPlaying
                    ? 'Listening'
                    : isTodayDevotionActive
                      ? 'Resume'
                      : 'Listen'}
                </span>
              </button>
            )}
            <button
              type="button"
              className="btn"
              onClick={() => onOpenDevotion(todayDay.isoDate)}
            >
              {todayDone ? 'Read again' : "Read today's devotion · 3 min"}
            </button>
          </div>
        </div>
      </section>

      {/* 2b. Daily Practice Strip (Reading Plans, Memory Drill, Guided Prayer) */}
      <section
        className="card daily-practice-strip"
        aria-label="Daily Practice"
        data-testid="home-daily-practice-card"
        style={{
          padding: '18px 20px',
          marginBottom: 28,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        <div style={{ minWidth: 220, flex: '1 1 280px' }}>
          <span className="eyebrow" style={{ color: 'var(--primary)' }}>
            DAILY PRACTICE · PLANS, MEMORY &amp; PRAYER
          </span>
          <h2 style={{ fontSize: 19, marginTop: 4, marginBottom: 4 }}>
            {activePlanSummary
              ? `${activePlanSummary.title} (${activePlanSummary.completed}/${activePlanSummary.durationDays} days)`
              : 'Start a Bible Reading Plan'}
          </h2>
          <p className="mono" style={{ fontSize: 12.5, color: 'var(--muted)', margin: 0 }}>
            Memory Deck: {state.memoryVerses.length}{' '}
            {state.memoryVerses.length === 1 ? 'verse' : 'verses'} · {memoryDueCount} due
          </p>
        </div>

        <div className="chip-row" style={{ gap: 8 }}>
          <button
            type="button"
            className="btn sm"
            style={{ minHeight: 44 }}
            data-testid="home-open-plans-btn"
            onClick={() => onOpenPlans?.('plans')}
          >
            <Calendar size={14} aria-hidden="true" />
            <span>Reading Plans</span>
          </button>
          <button
            type="button"
            className="btn secondary sm"
            style={{ minHeight: 44 }}
            data-testid="home-open-memory-btn"
            onClick={() => onOpenPlans?.('memory')}
          >
            <Brain size={14} aria-hidden="true" />
            <span>Memory Drill</span>
          </button>
          <button
            type="button"
            className="btn secondary sm"
            style={{ minHeight: 44 }}
            data-testid="home-open-prayer-btn"
            onClick={() => onOpenPlans?.('prayer')}
          >
            <Heart size={14} aria-hidden="true" />
            <span>Guided Prayer</span>
          </button>
        </div>
      </section>

      {/* 3. Progress Metrics Strip */}
      <section className="metrics-strip" aria-label="Your progress">
        <div className="card metric-box">
          <div className="metric-val">
            {coreDoneCount} / {totalCoreLessons}
          </div>
          <div className="metric-sub">
            Core lessons completed · {expandedDoneCount} / 10 Expanded
          </div>
        </div>
        <div className="card metric-box">
          <div className="metric-val">{firstTryAccuracy}</div>
          <div className="metric-sub">Right on the first try</div>
        </div>
        <div className="card metric-box">
          <div className="metric-val">{state.studyMinutes} min</div>
          <div className="metric-sub">Time in study · {state.points} pts</div>
        </div>
        <div className="card metric-box">
          <div className="metric-val">{reflectionsAndNotesCount}</div>
          <div className="metric-sub">Reflections, notes &amp; highlights</div>
        </div>
      </section>

      {/* Optional Spaced-Repetition Review Queue when missed questions exist */}
      {state.missedQuestions.length > 0 && (
        <section
          className="card"
          aria-label="Spaced Repetition Review"
          style={{ padding: 20, marginBottom: 32, borderLeft: '3px solid var(--gold)' }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginBottom: 12,
            }}
          >
            <div>
              <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                Spaced-Repetition Review
              </span>
              <h2 style={{ fontSize: 20, marginTop: 2 }}>
                {state.missedQuestions.length} concept
                {state.missedQuestions.length === 1 ? '' : 's'} to reinforce
              </h2>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {state.missedQuestions.slice(0, 3).map((mq) => (
              <div
                key={`${mq.lessonId}-${mq.questionIndex}`}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--surface-elevated)',
                  border: '1px solid var(--line)',
                }}
              >
                <div style={{ minWidth: 0, flex: '1 1 320px' }}>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
                    {mq.lessonTitle}
                  </div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{mq.question}</div>
                  <div style={{ fontSize: 13, color: 'var(--good)', marginTop: 3 }}>
                    Answer: {mq.options[mq.correctIndex]}
                  </div>
                </div>
                <div className="chip-row">
                  <button
                    type="button"
                    className="btn secondary sm"
                    onClick={() => onOpenLesson(mq.pathId, mq.lessonId)}
                  >
                    Revisit lesson
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => dismissMissedQuestion(mq.lessonId, mq.questionIndex)}
                  >
                    Got it
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. School of Ministry 2026 Spotlight */}
      <section className="card som-spotlight" aria-label="RCN School of Ministry 2026 Spotlight">
        <div>
          <span className="eyebrow">Ministerial Seminary Track · October 5 – 17, 2026</span>
          <h2 style={{ fontSize: 30, margin: '8px 0 10px' }}>RCN School of Ministry 2026</h2>
          <p style={{ color: 'var(--muted)', marginBottom: 16 }}>
            Twelve convocation days featuring Apostle Daniel Ogidi, Apostle Tolu Agboola,
            Prophet Ezekiel Oiganji, and Rev. Tony George Audu—now structured as{' '}
            {SOM_ALL_LESSONS.length} full 3-step Study Guides with KJV links, audio briefings, and
            field checklists.
          </p>
          <div className="chip-row" style={{ marginBottom: 18 }}>
            <span className="pill-badge">{SOM_DAYS.length}-Day Curriculum</span>
            <span className="pill-badge">{SOM_ALL_LESSONS.length} Readable Study Guides</span>
            <span className="pill-badge">{SOM_MODULES.length} Faculty Seminars</span>
          </div>
          <button type="button" className="btn" onClick={() => onOpenSom()}>
            Explore Seminary Curriculum →
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span className="eyebrow">Featured SOM Study Guides</span>
          {featuredSomModules.map((mod) => (
            <button
              key={mod.id}
              type="button"
              className="card"
              style={{
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                textAlign: 'left',
              }}
              onClick={() => onOpenLesson('som-2026', mod.id)}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{mod.title}</div>
                <div className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  {mod.teacherFull} · {mod.minutes} min read
                </div>
              </div>
              <span className="link-btn" style={{ fontSize: 12.5 }}>
                Read ›
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* 5. All 10 Learning Paths */}
      <section id="learning-paths-section" aria-label="Learning paths">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
            marginBottom: 18,
          }}
        >
          <div>
            <span className="eyebrow">10 Learning Paths · 49 Core + 33 Supplemental Videos</span>
            <h2 style={{ fontSize: 28, marginTop: 4 }}>Learning paths</h2>
          </div>

          <div className="chip-row">
            <div className="chip-row" role="tablist" aria-label="Filter paths by tier">
              {(['All', ...PATH_TIERS] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  role="tab"
                  aria-selected={tierFilter === tier}
                  className={`chip ${tierFilter === tier ? 'active' : ''}`}
                  onClick={() => setTierFilter(tier)}
                >
                  {tier}
                </button>
              ))}
            </div>

            <button
              type="button"
              className={`chip ${!state.guidedLocksEnabled ? 'gold' : ''}`}
              aria-pressed={!state.guidedLocksEnabled}
              onClick={toggleGuidedLocks}
            >
              {state.guidedLocksEnabled ? <Lock size={13} /> : <LockOpen size={13} />}
              Guided Locks: {state.guidedLocksEnabled ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        <div className="paths-grid">
          {filteredPaths.map((path) => {
            const unlocked = isPathUnlocked(
              path,
              state.completedLessons,
              state.guidedLocksEnabled,
              state.unlockedPaths,
            );
            const doneCount = path.coreLessons.filter((cl) =>
              state.completedLessons.includes(cl.id),
            ).length;
            const hasVideo3Step = path.supplements.some((s) => Boolean(s.lessonId));
            const cert = state.certificates.find((c) => c.targetId === path.id);

            return (
              <div
                key={path.id}
                className={`pcard ${unlocked ? '' : 'locked'}`}
                style={
                  {
                    '--tint': path.tint,
                    '--tint-soft': path.softTint,
                  } as React.CSSProperties
                }
              >
                <div>
                  <div className="pcard-head">
                    <div className="chip-row">
                      <span
                        className="pill-badge"
                        style={{ background: path.softTint, color: path.tint, borderColor: 'transparent' }}
                      >
                        Path {path.number} · {path.tier}
                      </span>
                      {hasVideo3Step && (
                        <span className="pill-badge pill-badge--primary">Video 3-Step</span>
                      )}
                      {cert && (
                        <span className="pill-badge pill-badge--gold">
                          <Award size={11} /> Certified
                        </span>
                      )}
                    </div>
                    <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
                      {doneCount}/{path.coreLessonsCount}
                    </span>
                  </div>

                  <h3 className="pcard-title">{path.title}</h3>
                  <p style={{ fontSize: 14, color: 'var(--muted)' }}>{path.description}</p>
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    paddingTop: 12,
                    borderTop: '1px solid var(--line)',
                  }}
                >
                  <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {path.coreSummary} · +{path.supplements.length} Supplemental
                  </span>

                  <div className="chip-row">
                    {cert && (
                      <button
                        type="button"
                        className="btn secondary sm"
                        onClick={() => onOpenCertificate(cert)}
                      >
                        Certificate
                      </button>
                    )}
                    <button
                      type="button"
                      className={unlocked ? 'link-btn' : 'btn secondary sm'}
                      onClick={() => onOpenPath(path.id)}
                    >
                      {unlocked ? (
                        doneCount === path.coreLessonsCount ? (
                          'Review path →'
                        ) : doneCount > 0 ? (
                          'Continue path →'
                        ) : (
                          'Start path →'
                        )
                      ) : (
                        <>
                          <Lock size={12} />{' '}
                          {countLabel(path.prerequisites.length, 'prerequisite', 'prerequisites')} ·
                          See what it takes →
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 6. How Every Lesson Works */}
      <section style={{ marginTop: 42 }} aria-label="How every lesson works">
        <div>
          <span className="eyebrow">3-Step Study Loop</span>
          <h2 style={{ fontSize: 26, marginTop: 4 }}>How every lesson works</h2>
        </div>

        <div className="how-grid">
          <div className="card how-card">
            <span className="eyebrow" style={{ color: 'var(--primary)' }}>
              Step 1 · Learn
            </span>
            <h3 style={{ fontSize: 20, margin: '8px 0 6px' }}>Timestamped Exposition</h3>
            <p style={{ fontSize: 14, color: 'var(--muted)' }}>
              Key ideas, verbatim quotes, inline KJV scripture previews, and exact second jumps into
              the companion teaching.
            </p>
          </div>
          <div className="card how-card">
            <span className="eyebrow" style={{ color: 'var(--gold)' }}>
              Step 2 · Check
            </span>
            <h3 style={{ fontSize: 20, margin: '8px 0 6px' }}>Grounded Knowledge Check</h3>
            <p style={{ fontSize: 14, color: 'var(--muted)' }}>
              Three Scripture-grounded questions with unlimited retries, first-try accuracy
              tracking, and spaced-repetition reinforcement.
            </p>
          </div>
          <div className="card how-card">
            <span className="eyebrow" style={{ color: 'var(--good)' }}>
              Step 3 · Apply
            </span>
            <h3 style={{ fontSize: 20, margin: '8px 0 6px' }}>Charge, Journal &amp; +50 pts</h3>
            <p style={{ fontSize: 14, color: 'var(--muted)' }}>
              A clear pastoral charge and personal reflection saved locally to your Journal, building
              your daily streak and unlocking path certificates.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};

// Re-export unused ActiveVideoState type cleanly if imported by callers
export type { ActiveVideoState };
