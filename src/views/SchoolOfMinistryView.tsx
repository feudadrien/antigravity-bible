import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Headphones,
  Pause,
  Play,
  Search,
  Video,
} from 'lucide-react';
import {
  SOM_ALL_LESSONS,
  SOM_DAYS,
  SOM_FACULTY,
  SOM_META,
  SOM_MODULES,
  SOM_PHASES,
  formatSeconds,
  getLessonById,
  getMomentsForVideo,
} from '../data';
import type { CertificateRecord, Lesson, SomModule, SomStream } from '../data/types';
import { buildLessonAudioSource } from '../services/spokenPassageBuilder';
import { useOptionalAudioReader } from '../state/AudioReaderContext';
import { useStore } from '../state/store';

function resolveStreamStart(
  st: SomStream,
  dayLesson: Lesson | undefined,
  streamIdx: number,
): number | undefined {
  if (st.startSeconds && st.startSeconds > 0) return st.startSeconds;
  if (/highlight|recap/i.test(st.duration || '')) return undefined;
  if (streamIdx === 0 && dayLesson?.defaultStart && dayLesson.defaultStart > 0) {
    return dayLesson.defaultStart;
  }
  const firstMoment = getMomentsForVideo(st.videoId)[0]?.seconds;
  return firstMoment && firstMoment > 0 ? firstMoment : undefined;
}

function resolveModuleStart(mod: SomModule, modLesson: Lesson | undefined): number | undefined {
  if (mod.startSeconds && mod.startSeconds > 0) return mod.startSeconds;
  if (modLesson?.defaultStart && modLesson.defaultStart > 0) return modLesson.defaultStart;
  const firstMoment = getMomentsForVideo(mod.videoId)[0]?.seconds;
  return firstMoment && firstMoment > 0 ? firstMoment : undefined;
}

interface SchoolOfMinistryViewProps {
  initialDayNum?: number;
  onOpenWatch: (videoId: string, seconds?: number) => void;
  onOpenLesson: (pathId: string, lessonId: string) => void;
  onOpenCertificate: (cert: CertificateRecord) => void;
  onOpenScripture?: (ref: string) => void;
}

type SomViewTab = 'curriculum' | 'seminars' | 'archive';

export const SchoolOfMinistryView: React.FC<SchoolOfMinistryViewProps> = ({
  initialDayNum,
  onOpenWatch,
  onOpenLesson,
  onOpenCertificate,
  onOpenScripture,
}) => {
  const { state } = useStore();
  const audio = useOptionalAudioReader();
  const [activeTab, setActiveTab] = useState<SomViewTab>('curriculum');
  const [query, setQuery] = useState('');
  const [teacherFilter, setTeacherFilter] = useState('All Faculty');

  useEffect(() => {
    if (initialDayNum == null) return;
    setActiveTab('curriculum');
    const el = document.querySelector(`[data-som-day="${initialDayNum}"]`);
    if (!el) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [initialDayNum]);

  const daysDoneCount = useMemo(
    () => SOM_DAYS.filter((d) => state.completedLessons.includes(d.lessonId)).length,
    [state.completedLessons],
  );
  const totalDoneCount = useMemo(
    () => SOM_ALL_LESSONS.filter((l) => state.completedLessons.includes(l.id)).length,
    [state.completedLessons],
  );
  const somCert = state.certificates.find((c) => c.targetId === 'som-2026');

  const nextDay =
    SOM_DAYS.find((d) => !state.completedLessons.includes(d.lessonId)) || SOM_DAYS[0];
  const nextDayLesson = getLessonById(nextDay.lessonId);
  const daysPct = Math.round((daysDoneCount / Math.max(1, SOM_DAYS.length)) * 100);

  const matchesSearch = (haystack: string, teachers: string[]) => {
    const trimmed = query.trim().toLowerCase();
    const qOk = !trimmed || haystack.toLowerCase().includes(trimmed);
    const tOk =
      teacherFilter === 'All Faculty' ||
      teachers.some((t) => t.toLowerCase().includes(teacherFilter.toLowerCase()));
    return qOk && tOk;
  };

  const filteredDays = SOM_DAYS.filter((day) => {
    const lesson = getLessonById(day.lessonId);
    return matchesSearch(
      `${day.title} ${day.date} ${day.summary} ${lesson?.keyIdea || ''} ${day.keyScriptures.join(' ')} ${day.streams.map((s) => s.label).join(' ')}`,
      day.teachers,
    );
  });

  const filteredModules = SOM_MODULES.filter((mod) => {
    const lesson = getLessonById(mod.lessonId);
    return matchesSearch(
      `${mod.title} ${mod.summary} ${lesson?.keyIdea || ''} ${mod.scripture} ${mod.teacherFull}`,
      [mod.teacher, mod.teacherFull],
    );
  });

  const hasActiveFilter = Boolean(query.trim()) || teacherFilter !== 'All Faculty';

  const isLessonAudioActive = (lessonId: string) =>
    audio?.session.sourceKind === 'spoken-passage' &&
    audio?.session.passageId === `lesson-${lessonId}` &&
    audio?.session.status !== 'idle';

  const isLessonAudioPlaying = (lessonId: string) =>
    isLessonAudioActive(lessonId) &&
    (audio?.session.status === 'playing' ||
      audio?.session.status === 'loading-script' ||
      audio?.session.status === 'synthesizing');

  const handleToggleAudioBriefing = (lessonId: string) => {
    if (!audio) return;
    const lesson = getLessonById(lessonId);
    if (!lesson) return;
    if (isLessonAudioActive(lessonId)) {
      audio.togglePlayPause();
    } else {
      void audio.playSpokenPassage(buildLessonAudioSource(lesson, 'som-2026'));
    }
  };

  return (
    <div>
      {/* Seminary Track Hero */}
      <section className="card som-hero" aria-label="RCN School of Ministry 2026 Seminary Track">
        <div>
          <span className="eyebrow">Ministerial Seminary Track · {SOM_META.dates}</span>
          <h1 style={{ fontSize: 'clamp(28px, 4vw, 40px)', margin: '8px 0 10px' }}>
            {SOM_META.title}
          </h1>
          <p style={{ color: 'var(--muted)', maxWidth: '64ch', margin: 0 }}>
            {SOM_META.subtitle}
          </p>
          <div className="chip-row" style={{ marginTop: 14 }}>
            <span className="pill-badge">12 Convocation Days</span>
            <span className="pill-badge">{SOM_ALL_LESSONS.length} Readable Study Guides</span>
            <span className="pill-badge">Quiz &amp; Field Checklists</span>
          </div>
        </div>

        <aside className="som-hero-progress" aria-label="School of Ministry progress">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 8,
            }}
          >
            <strong style={{ fontSize: 14.5 }}>
              {daysDoneCount} / {SOM_DAYS.length} Days Complete
            </strong>
            <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
              {totalDoneCount}/{SOM_ALL_LESSONS.length} Guides
            </span>
          </div>
          <div className="progress-bar-track" style={{ marginBottom: 8 }}>
            <div className="progress-bar-fill" style={{ width: `${daysPct}%` }} />
          </div>
          <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '0 0 12px' }}>
            {daysDoneCount >= SOM_DAYS.length
              ? totalDoneCount >= SOM_ALL_LESSONS.length
                ? 'Full Faculty Honors achieved across all 17 study guides.'
                : '12-Day Certificate unlocked! Finish the extra Faculty Seminars for Full Honors.'
              : 'Finish all 12 Convocation Day study guides to earn the SOM 2026 Certificate.'}
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              id="som-hero-continue-btn"
              data-testid="som-hero-continue-btn"
              type="button"
              className="btn"
              onClick={() => onOpenLesson('som-2026', nextDay.lessonId)}
            >
              <BookOpen size={15} aria-hidden="true" />
              {daysDoneCount === 0
                ? 'Start Day 1 Study Guide →'
                : daysDoneCount === SOM_DAYS.length
                  ? 'Review Day 1 Study Guide →'
                  : `Continue Day ${nextDay.day} Study Guide →`}
            </button>

            {audio && nextDayLesson && (
              <button
                type="button"
                className={`btn secondary sm bb-listen-btn ${isLessonAudioActive(nextDay.lessonId) ? 'is-playing' : ''}`}
                data-testid="som-hero-audio-btn"
                onClick={() => handleToggleAudioBriefing(nextDay.lessonId)}
              >
                {isLessonAudioPlaying(nextDay.lessonId) ? (
                  <Pause size={14} aria-hidden="true" />
                ) : (
                  <Headphones size={14} aria-hidden="true" />
                )}
                <span>
                  {isLessonAudioPlaying(nextDay.lessonId)
                    ? `Listening · Day ${nextDay.day}`
                    : isLessonAudioActive(nextDay.lessonId)
                      ? `Resume Day ${nextDay.day}`
                      : `Listen Audio Briefing (Day ${nextDay.day})`}
                </span>
              </button>
            )}

            {somCert && (
              <button
                type="button"
                className="btn secondary sm"
                onClick={() => onOpenCertificate(somCert)}
              >
                <Award size={14} aria-hidden="true" /> View SOM Certificate
              </button>
            )}
          </div>
        </aside>
      </section>

      {/* Compact Faculty Strip + Expandable Bios */}
      <div style={{ marginBottom: 16 }}>
        <div
          className="tab-strip som-faculty-strip"
          role="group"
          aria-label="Filter sessions by faculty member"
        >
          <button
            type="button"
            className={`chip ${teacherFilter === 'All Faculty' ? 'active' : ''}`}
            aria-pressed={teacherFilter === 'All Faculty'}
            onClick={() => setTeacherFilter('All Faculty')}
          >
            All Faculty
          </button>
          {SOM_FACULTY.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`chip ${teacherFilter === f.shortName ? 'active' : ''}`}
              aria-pressed={teacherFilter === f.shortName}
              onClick={() =>
                setTeacherFilter((prev) => (prev === f.shortName ? 'All Faculty' : f.shortName))
              }
            >
              {f.shortName}
            </button>
          ))}
        </div>

        <details className="som-faculty-bios">
          <summary>Meet the 4 SOM Faculty &amp; specializations</summary>
          <div className="som-faculty-grid">
            {SOM_FACULTY.map((f) => (
              <button
                key={f.id}
                type="button"
                className="card"
                aria-pressed={teacherFilter === f.shortName}
                style={{
                  padding: 14,
                  textAlign: 'left',
                  borderColor: teacherFilter === f.shortName ? 'var(--primary)' : undefined,
                  background: teacherFilter === f.shortName ? 'var(--primary-soft)' : undefined,
                }}
                onClick={() =>
                  setTeacherFilter((prev) => (prev === f.shortName ? 'All Faculty' : f.shortName))
                }
              >
                <div style={{ fontWeight: 600, fontSize: 14 }}>{f.name}</div>
                <div style={{ fontSize: 12.5, color: 'var(--muted)', margin: '4px 0 6px' }}>
                  {f.role}
                </div>
                <div className="mono" style={{ fontSize: 11, color: 'var(--primary)' }}>
                  {f.highlight}
                </div>
              </button>
            ))}
          </div>
        </details>
      </div>

      {/* Mode Tabs & Live Search */}
      <div className="som-controls-bar">
        <div className="tab-strip" role="tablist" aria-label="School of Ministry views">
          <button
            type="button"
            role="tab"
            id="som-tab-curriculum"
            data-testid="som-tab-curriculum"
            aria-selected={activeTab === 'curriculum'}
            className={`chip ${activeTab === 'curriculum' ? 'active' : ''}`}
            onClick={() => setActiveTab('curriculum')}
          >
            12-Day Curriculum
          </button>
          <button
            type="button"
            role="tab"
            id="som-tab-seminars"
            data-testid="som-tab-seminars"
            aria-selected={activeTab === 'seminars'}
            className={`chip ${activeTab === 'seminars' ? 'active' : ''}`}
            onClick={() => setActiveTab('seminars')}
          >
            Faculty Seminars ({SOM_MODULES.length})
          </button>
          <button
            type="button"
            role="tab"
            id="som-tab-archive"
            data-testid="som-tab-archive"
            aria-selected={activeTab === 'archive'}
            className={`chip ${activeTab === 'archive' ? 'active' : ''}`}
            onClick={() => setActiveTab('archive')}
          >
            <Video size={13} aria-hidden="true" /> Broadcast Archive
          </button>
        </div>

        <div className="som-search-wrap">
          <div style={{ position: 'relative', flex: 1 }}>
            <Search
              size={15}
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--muted)',
              }}
            />
            <input
              className="input"
              style={{ paddingLeft: 34 }}
              aria-label="Search School of Ministry curriculum"
              placeholder="Search study guides, scriptures, teachers..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {hasActiveFilter && (
            <button
              type="button"
              className="btn secondary sm"
              onClick={() => {
                setQuery('');
                setTeacherFilter('All Faculty');
              }}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {hasActiveFilter && (
        <div
          aria-live="polite"
          className="mono"
          style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 16 }}
        >
          Showing {filteredDays.length} {filteredDays.length === 1 ? 'day' : 'days'} &amp;{' '}
          {filteredModules.length} {filteredModules.length === 1 ? 'seminar' : 'seminars'}
        </div>
      )}

      {filteredDays.length === 0 && filteredModules.length === 0 && (
        <div className="card" style={{ padding: 28, textAlign: 'center', marginBottom: 24 }}>
          <h2 style={{ fontSize: 22, marginBottom: 6 }}>No School of Ministry guides matched</h2>
          <p style={{ color: 'var(--muted)', marginBottom: 16 }}>
            Reset your search or faculty filter to inspect all 12 Convocation Days and{' '}
            {SOM_MODULES.length} Faculty Seminars.
          </p>
          <button
            type="button"
            className="btn secondary sm"
            onClick={() => {
              setQuery('');
              setTeacherFilter('All Faculty');
            }}
          >
            Reset all filters
          </button>
        </div>
      )}

      {/* TAB 1: READING-FIRST 12-DAY CURRICULUM BY PHASE */}
      {activeTab === 'curriculum' && filteredDays.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 30 }}>
          {SOM_PHASES.map((phase) => {
            const phaseDays = filteredDays.filter((d) => d.phase === phase.id);
            if (phaseDays.length === 0) return null;
            return (
              <section key={phase.id} className="som-phase-section" aria-label={phase.title}>
                <div className="som-phase-head">
                  <div>
                    <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                      {phase.label} · {phase.daysRange}
                    </span>
                    <h2 style={{ fontSize: 24, margin: '4px 0 4px' }}>{phase.title}</h2>
                    <p style={{ fontSize: 14, color: 'var(--muted)', margin: 0 }}>
                      {phase.description}
                    </p>
                  </div>
                </div>

                <div className="paths-grid">
                  {phaseDays.map((day) => {
                    const lesson = getLessonById(day.lessonId);
                    const lessonDone = state.completedLessons.includes(day.lessonId);
                    const isHighlighted = initialDayNum === day.day;
                    const primaryStreamDuration = day.streams[0]?.duration || '';
                    const isAudioPlaying = isLessonAudioPlaying(day.lessonId);
                    const isAudioActive = isLessonAudioActive(day.lessonId);

                    return (
                      <article
                        key={day.day}
                        data-som-day={day.day}
                        data-testid={`som-day-card-${day.day}`}
                        className="card som-study-card"
                        style={{
                          borderColor: isHighlighted ? 'var(--primary)' : undefined,
                        }}
                      >
                        <div className="pcard-head">
                          <span className="pill-badge mono">
                            Day {day.day} · {day.date} · {day.readMinutes} min read
                          </span>
                          <span
                            className={`pill-badge ${
                              lessonDone ? 'pill-badge--good' : 'pill-badge--primary'
                            }`}
                          >
                            {lessonDone ? (
                              <>
                                <CheckCircle2 size={11} aria-hidden="true" /> Completed
                              </>
                            ) : (
                              '3-Step Study Guide'
                            )}
                          </span>
                        </div>

                        <div
                          className="eyebrow"
                          style={{ color: 'var(--primary)', marginTop: 10, fontSize: 11 }}
                        >
                          {lesson?.teacherFull || day.teachers.join(' & ')}
                        </div>

                        <h3 style={{ fontSize: 20.5, margin: '4px 0 8px' }}>
                          {day.title.replace(/^Day \d+(?: Grand Finale)? — /, '')}
                        </h3>

                        <p className="som-card-thesis">{lesson?.keyIdea || day.summary}</p>

                        <div className="chip-row" style={{ marginBottom: 14 }}>
                          {day.keyScriptures.map((ref) => (
                            <button
                              key={ref}
                              type="button"
                              className="chip som-scripture-chip"
                              onClick={() => onOpenScripture?.(ref)}
                            >
                              {ref}
                            </button>
                          ))}
                        </div>

                        <div className="chip-row" style={{ marginTop: 'auto' }}>
                          <button
                            type="button"
                            className="btn sm"
                            data-testid={`som-read-day-${day.day}`}
                            onClick={() => onOpenLesson('som-2026', day.lessonId)}
                          >
                            <BookOpen size={13} aria-hidden="true" />
                            <span>{lessonDone ? 'Review Study Guide →' : 'Read Study Guide →'}</span>
                          </button>

                          {audio && (
                            <button
                              type="button"
                              className={`btn secondary sm bb-listen-btn ${isAudioActive ? 'is-playing' : ''}`}
                              data-testid={`som-audio-day-${day.day}`}
                              onClick={() => handleToggleAudioBriefing(day.lessonId)}
                            >
                              {isAudioPlaying ? (
                                <Pause size={13} aria-hidden="true" />
                              ) : (
                                <Headphones size={13} aria-hidden="true" />
                              )}
                              <span>
                                {isAudioPlaying
                                  ? 'Listening'
                                  : isAudioActive
                                    ? 'Resume'
                                    : 'Audio Briefing'}
                              </span>
                            </button>
                          )}
                        </div>

                        <details className="som-broadcast-disclosure">
                          {(() => {
                            const primaryStart = day.streams[0]
                              ? resolveStreamStart(day.streams[0], lesson, 0)
                              : undefined;
                            return (
                              <summary>
                                Source Broadcasts ({day.streams.length}{' '}
                                {day.streams.length === 1 ? 'recording' : 'recordings'}
                                {primaryStreamDuration ? ` · ${primaryStreamDuration}` : ''}
                                {primaryStart ? ` · Starts @ ${formatSeconds(primaryStart)}` : ''})
                              </summary>
                            );
                          })()}
                          <div className="som-broadcast-list">
                            {day.streams.map((st, sIdx) => {
                              const startSec = resolveStreamStart(st, lesson, sIdx);
                              return (
                                <button
                                  key={`${st.videoId}-${sIdx}`}
                                  type="button"
                                  className="som-stream-link"
                                  data-testid={`som-day-${day.day}-stream-${sIdx}`}
                                  onClick={() => onOpenWatch(st.videoId, startSec)}
                                >
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                                    <Play size={12} color="var(--primary)" aria-hidden="true" />
                                    <span style={{ fontWeight: 600 }}>{st.label}</span>
                                  </span>
                                  <span className="som-stream-meta">
                                    {startSec !== undefined && startSec > 0 && (
                                      <span className="pill-badge pill-badge--gold mono som-ts-badge">
                                        Starts @ {formatSeconds(startSec)}
                                      </span>
                                    )}
                                    <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
                                      {st.teacher} · {st.duration}
                                    </span>
                                  </span>
                                </button>
                              );
                            })}

                            {lesson && lesson.timestamps.length > 0 && (
                              <div
                                className="som-quick-timestamps"
                                aria-label={`Quick jump timestamps for Day ${day.day}`}
                              >
                                <span className="eyebrow" style={{ fontSize: 10, color: 'var(--muted)' }}>
                                  Quick Jumps
                                </span>
                                <div className="som-quick-timestamps-chips">
                                  {lesson.timestamps.map((ts, tIdx) => (
                                    <button
                                      key={`${ts.seconds}-${tIdx}`}
                                      type="button"
                                      className="chip som-ts-chip som-ts-chip--compact"
                                      title={ts.topic}
                                      onClick={() => onOpenWatch(lesson.videoId, ts.seconds)}
                                    >
                                      <Play size={10} aria-hidden="true" />
                                      <span className="mono">{formatSeconds(ts.seconds)}</span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </details>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* TAB 2: FACULTY SEMINARS (ALL 6 WITH FULL READABLE STUDY GUIDES) */}
      {activeTab === 'seminars' && filteredModules.length > 0 && (
        <section aria-label="Faculty Topical Seminars">
          <h2 style={{ fontSize: 25, marginBottom: 6 }}>
            Faculty Topical Seminars ({filteredModules.length})
          </h2>
          <p style={{ color: 'var(--muted)', marginBottom: 16 }}>
            Deep-dive topical study guides supplementing the 12-day convocation track. Finish all
            17 guides to unlock Full Faculty Honors.
          </p>

          <div className="paths-grid">
            {filteredModules.map((mod) => {
              const lesson = getLessonById(mod.lessonId);
              const modStart = resolveModuleStart(mod, lesson);
              const lessonDone = state.completedLessons.includes(mod.lessonId);
              const refs = mod.scripture
                .split(';')
                .map((r) => r.trim())
                .filter(Boolean);
              const isAudioPlaying = isLessonAudioPlaying(mod.lessonId);
              const isAudioActive = isLessonAudioActive(mod.lessonId);

              return (
                <article
                  key={mod.id}
                  data-testid={`som-seminar-card-${mod.id}`}
                  className="card som-study-card"
                >
                  <div className="pcard-head">
                    <span className="eyebrow" style={{ color: 'var(--primary)' }}>
                      {mod.teacherFull} · {mod.readMinutes} min read
                    </span>
                    <div className="chip-row" style={{ gap: 6 }}>
                      {mod.sharedWithDay && (
                        <span className="pill-badge pill-badge--gold">
                          Shared w/ Day {mod.sharedWithDay}
                        </span>
                      )}
                      <span
                        className={`pill-badge ${
                          lessonDone ? 'pill-badge--good' : 'pill-badge--primary'
                        }`}
                      >
                        {lessonDone ? 'Completed' : 'Study Guide'}
                      </span>
                    </div>
                  </div>

                  <h3 style={{ fontSize: 21, margin: '8px 0' }}>{mod.title}</h3>
                  <p className="som-card-thesis">{lesson?.keyIdea || mod.summary}</p>

                  <div className="chip-row" style={{ marginBottom: 14 }}>
                    {refs.map((ref) => (
                      <button
                        key={ref}
                        type="button"
                        className="chip som-scripture-chip"
                        onClick={() => onOpenScripture?.(ref)}
                      >
                        {ref}
                      </button>
                    ))}
                  </div>

                  <div className="chip-row" style={{ marginTop: 'auto' }}>
                    <button
                      type="button"
                      className="btn sm"
                      data-testid={`som-read-seminar-${mod.lessonId}`}
                      onClick={() => onOpenLesson('som-2026', mod.lessonId)}
                    >
                      <BookOpen size={13} aria-hidden="true" />
                      <span>{lessonDone ? 'Review Study Guide →' : 'Read Study Guide →'}</span>
                    </button>

                    {audio && (
                      <button
                        type="button"
                        className={`btn secondary sm bb-listen-btn ${isAudioActive ? 'is-playing' : ''}`}
                        onClick={() => handleToggleAudioBriefing(mod.lessonId)}
                      >
                        {isAudioPlaying ? (
                          <Pause size={13} aria-hidden="true" />
                        ) : (
                          <Headphones size={13} aria-hidden="true" />
                        )}
                        <span>
                          {isAudioPlaying
                            ? 'Listening'
                            : isAudioActive
                              ? 'Resume'
                              : 'Audio Briefing'}
                        </span>
                      </button>
                    )}
                  </div>

                  <details className="som-broadcast-disclosure">
                    <summary>
                      Source Seminar Video · {mod.duration}
                      {modStart ? ` · Starts @ ${formatSeconds(modStart)}` : ''}
                    </summary>
                    <div className="som-broadcast-list">
                      <button
                        type="button"
                        className="som-stream-link"
                        data-testid={`som-seminar-watch-${mod.id}`}
                        onClick={() => onOpenWatch(mod.videoId, modStart)}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                          <Play size={12} color="var(--primary)" aria-hidden="true" />
                          <span style={{ fontWeight: 600 }}>Watch {mod.title} w/ outline</span>
                        </span>
                        <span className="som-stream-meta">
                          {modStart !== undefined && modStart > 0 && (
                            <span className="pill-badge pill-badge--gold mono som-ts-badge">
                              Starts @ {formatSeconds(modStart)}
                            </span>
                          )}
                          <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
                            {mod.duration}
                          </span>
                        </span>
                      </button>

                      {lesson && lesson.timestamps.length > 0 && (
                        <div
                          className="som-quick-timestamps"
                          aria-label={`Quick jump timestamps for ${mod.title}`}
                        >
                          <span className="eyebrow" style={{ fontSize: 10, color: 'var(--muted)' }}>
                            Quick Jumps
                          </span>
                          <div className="som-quick-timestamps-chips">
                            {lesson.timestamps.map((ts, tIdx) => (
                              <button
                                key={`${ts.seconds}-${tIdx}`}
                                type="button"
                                className="chip som-ts-chip som-ts-chip--compact"
                                title={ts.topic}
                                onClick={() => onOpenWatch(mod.videoId, ts.seconds)}
                              >
                                <Play size={10} aria-hidden="true" />
                                <span className="mono">{formatSeconds(ts.seconds)}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </details>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 3: DEDICATED BROADCAST ARCHIVE */}
      {activeTab === 'archive' && (filteredDays.length > 0 || filteredModules.length > 0) && (
        <section aria-label="Full Conference Broadcast Archive">
          <h2 style={{ fontSize: 25, marginBottom: 6 }}>
            Convocation Broadcast Archive
          </h2>
          <p style={{ color: 'var(--muted)', marginBottom: 18 }}>
            Full RCN livestreams, channel mirrors, split Morning/Evening sessions, and unedited
            faculty video feeds—pre-cued to the teaching start timestamp so you skip long worship
            countdowns.
          </p>

          <div className="paths-grid">
            {filteredDays.map((day) => {
              const dayLesson = getLessonById(day.lessonId);
              return (
                <div key={day.day} className="card" style={{ padding: 18 }}>
                  <div className="pcard-head" style={{ marginBottom: 8 }}>
                    <span className="pill-badge mono">
                      Day {day.day} · {day.date}
                    </span>
                    {day.isSplit && <span className="pill-badge pill-badge--gold">SPLIT</span>}
                  </div>
                  <h3 style={{ fontSize: 19, margin: '0 0 10px' }}>{day.title}</h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                    {day.streams.map((st, sIdx) => {
                      const startSec = resolveStreamStart(st, dayLesson, sIdx);
                      return (
                        <button
                          key={`${st.videoId}-${sIdx}`}
                          type="button"
                          className="som-stream-link"
                          onClick={() => onOpenWatch(st.videoId, startSec)}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                            <Play size={12} color="var(--primary)" aria-hidden="true" />
                            <span style={{ fontWeight: 600 }}>{st.label}</span>
                          </span>
                          <span className="som-stream-meta">
                            {startSec !== undefined && startSec > 0 && (
                              <span className="pill-badge pill-badge--gold mono som-ts-badge">
                                Starts @ {formatSeconds(startSec)}
                              </span>
                            )}
                            <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
                              {st.teacher} · {st.duration}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => onOpenLesson('som-2026', day.lessonId)}
                  >
                    Open Day {day.day} Written Study Guide ›
                  </button>
                </div>
              );
            })}

            {filteredModules.map((mod) => {
              const modLesson = getLessonById(mod.lessonId);
              const modStart = resolveModuleStart(mod, modLesson);
              return (
                <div key={mod.id} className="card" style={{ padding: 18 }}>
                  <div className="pcard-head" style={{ marginBottom: 8 }}>
                    <span className="eyebrow" style={{ color: 'var(--primary)' }}>
                      Faculty Seminar
                    </span>
                    <span className="pill-badge mono">{mod.duration}</span>
                  </div>
                  <h3 style={{ fontSize: 19, margin: '0 0 10px' }}>{mod.title}</h3>
                  <button
                    type="button"
                    className="som-stream-link"
                    style={{ width: '100%', marginBottom: 10 }}
                    onClick={() => onOpenWatch(mod.videoId, modStart)}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                      <Play size={12} color="var(--primary)" aria-hidden="true" />
                      <span style={{ fontWeight: 600 }}>Watch full seminar recording</span>
                    </span>
                    <span className="som-stream-meta">
                      {modStart !== undefined && modStart > 0 && (
                        <span className="pill-badge pill-badge--gold mono som-ts-badge">
                          Starts @ {formatSeconds(modStart)}
                        </span>
                      )}
                      <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
                        {mod.teacher}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => onOpenLesson('som-2026', mod.lessonId)}
                  >
                    Open Written Study Guide ›
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
