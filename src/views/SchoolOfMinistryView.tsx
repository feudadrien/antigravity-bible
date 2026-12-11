import React, { useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Play, Search } from 'lucide-react';
import {
  SOM_DAYS,
  SOM_FACULTY,
  SOM_META,
  SOM_MODULES,
  formatSeconds,
} from '../data';
import type { CertificateRecord } from '../data/types';
import { useStore } from '../state/store';

interface SchoolOfMinistryViewProps {
  initialDayNum?: number;
  onOpenWatch: (videoId: string, seconds?: number) => void;
  onOpenLesson: (pathId: string, lessonId: string) => void;
  onOpenCertificate: (cert: CertificateRecord) => void;
}

type SomFilter = 'all' | 'split' | 'interactive' | 'modules';

export const SchoolOfMinistryView: React.FC<SchoolOfMinistryViewProps> = ({
  initialDayNum,
  onOpenWatch,
  onOpenLesson,
  onOpenCertificate,
}) => {
  const { state } = useStore();
  const [filter, setFilter] = useState<SomFilter>('all');
  const [query, setQuery] = useState('');
  const [teacherFilter, setTeacherFilter] = useState('All Faculty');

  useEffect(() => {
    if (initialDayNum == null) return;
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

  const somLessonIds = useMemo(
    () => [
      'som-hermeneutics',
      'som-warfare-quarry',
      'som-ministerial-ethics',
      ...SOM_MODULES.map((m) => m.lessonId).filter((x): x is string => Boolean(x)),
    ].filter((v, idx, arr) => arr.indexOf(v) === idx),
    [],
  );

  const somDoneCount = somLessonIds.filter((id) => state.completedLessons.includes(id)).length;
  const somCert = state.certificates.find((c) => c.targetId === 'som-2026');

  const matchesSearch = (haystack: string, teachers: string[]) => {
    const qOk = !query.trim() || haystack.toLowerCase().includes(query.trim().toLowerCase());
    const tOk =
      teacherFilter === 'All Faculty' ||
      teachers.some((t) => t.toLowerCase().includes(teacherFilter.toLowerCase()));
    return qOk && tOk;
  };

  const visibleDays = SOM_DAYS.filter((day) => {
    if (filter === 'split' && !day.isSplit) return false;
    if (filter === 'interactive' && !day.lessonId) return false;
    if (filter === 'modules') return false;
    return matchesSearch(
      `${day.title} ${day.date} ${day.summary} ${day.streams.map((s) => s.label).join(' ')}`,
      day.teachers,
    );
  });

  const visibleModules = SOM_MODULES.filter((mod) => {
    if (filter === 'split') return false;
    if (filter === 'interactive' && !mod.lessonId) return false;
    return matchesSearch(
      `${mod.title} ${mod.summary} ${mod.scripture} ${mod.teacherFull}`,
      [mod.teacher, mod.teacherFull],
    );
  });

  const hasActiveFilter = filter !== 'all' || Boolean(query.trim()) || teacherFilter !== 'All Faculty';

  return (
    <div>
      <section className="card som-spotlight" style={{ marginBottom: 24 }}>
        <div style={{ gridColumn: '1 / -1' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <span className="eyebrow">Standalone Ministerial Track · {SOM_META.dates}</span>
            <div className="chip-row">
              <span className="pill-badge mono">
                {somDoneCount}/{somLessonIds.length} SOM Lessons Done
              </span>
              {somCert && (
                <button
                  type="button"
                  className="btn secondary sm"
                  onClick={() => onOpenCertificate(somCert)}
                >
                  <Award size={14} /> SOM Certificate
                </button>
              )}
            </div>
          </div>

          <h1 style={{ fontSize: 'clamp(30px, 4vw, 42px)', margin: '8px 0 10px' }}>
            {SOM_META.title}
          </h1>
          <p style={{ color: 'var(--muted)', maxWidth: '72ch', marginBottom: 20 }}>
            {SOM_META.subtitle}
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: 12,
            }}
            role="group"
            aria-label="Filter sessions by faculty member"
          >
            {SOM_FACULTY.map((f) => (
              <button
                key={f.id}
                type="button"
                className="card"
                aria-pressed={teacherFilter === f.shortName}
                style={{
                  padding: 14,
                  textAlign: 'left',
                  borderColor:
                    teacherFilter === f.shortName ? 'var(--primary)' : undefined,
                  background:
                    teacherFilter === f.shortName ? 'var(--primary-soft)' : undefined,
                }}
                onClick={() =>
                  setTeacherFilter((prev) => (prev === f.shortName ? 'All Faculty' : f.shortName))
                }
              >
                <div style={{ fontWeight: 600, fontSize: 14.5 }}>{f.name}</div>
                <div style={{ fontSize: 12.5, color: 'var(--muted)', margin: '4px 0 6px' }}>
                  {f.role}
                </div>
                <div className="mono" style={{ fontSize: 11, color: 'var(--primary)' }}>
                  {f.highlight}
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Filters & Live Search */}
      <div
        className="som-filter-row"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 14,
        }}
      >
        <div className="chip-row" role="tablist" aria-label="SOM view filters">
          {(
            [
              ['all', 'All 12 Days'],
              ['split', 'Morning & Evening Split Days'],
              ['interactive', 'Interactive SOM Lessons'],
              ['modules', 'Faculty Topical Modules'],
            ] as [SomFilter, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={filter === id}
              className={`chip ${filter === id ? 'active' : ''}`}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 240, flex: '0 1 320px' }}>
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
              aria-label="Search School of Ministry sessions"
              placeholder="Search days or speakers..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {teacherFilter !== 'All Faculty' && (
            <button
              type="button"
              className="btn secondary sm"
              onClick={() => setTeacherFilter('All Faculty')}
            >
              Clear: {teacherFilter}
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
          Showing {visibleDays.length} {visibleDays.length === 1 ? 'day' : 'days'} &amp;{' '}
          {visibleModules.length} {visibleModules.length === 1 ? 'module' : 'modules'}
        </div>
      )}

      {visibleDays.length === 0 && visibleModules.length === 0 && (
        <div className="card" style={{ padding: 28, textAlign: 'center', marginBottom: 24 }}>
          <h2 style={{ fontSize: 22, marginBottom: 6 }}>No School of Ministry sessions matched</h2>
          <p style={{ color: 'var(--muted)', marginBottom: 16 }}>
            Try clearing your search or faculty filter to view all 12 convocation days and{' '}
            {SOM_MODULES.length} topical modules.
          </p>
          <button
            type="button"
            className="btn secondary sm"
            onClick={() => {
              setFilter('all');
              setQuery('');
              setTeacherFilter('All Faculty');
            }}
          >
            Reset all filters
          </button>
        </div>
      )}

      {/* Convocation Days */}
      {visibleDays.length > 0 && (
        <section style={{ marginBottom: 34 }}>
          <h2 style={{ fontSize: 26, marginBottom: 14 }}>
            Convocation Days ({visibleDays.length})
          </h2>
          <div className="paths-grid">
            {visibleDays.map((day) => {
              const lessonDone = day.lessonId && state.completedLessons.includes(day.lessonId);
              const isHighlighted = initialDayNum === day.day;
              return (
                <div
                  key={day.day}
                  data-som-day={day.day}
                  className="card"
                  style={{
                    padding: 20,
                    borderColor: isHighlighted ? 'var(--primary)' : undefined,
                  }}
                >
                  <div className="pcard-head">
                    <div className="chip-row">
                      <span className="pill-badge mono">
                        Day {day.day} · {day.date}
                      </span>
                      {day.isSplit && <span className="pill-badge pill-badge--gold">SPLIT</span>}
                    </div>
                    {day.lessonId && (
                      <span
                        className={`pill-badge ${
                          lessonDone ? 'pill-badge--good' : 'pill-badge--primary'
                        }`}
                      >
                        {lessonDone ? (
                          <>
                            <CheckCircle2 size={11} /> Done
                          </>
                        ) : (
                          '3-Step Lesson'
                        )}
                      </span>
                    )}
                  </div>

                  <h3 style={{ fontSize: 21, margin: '10px 0 8px' }}>{day.title}</h3>
                  <p style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 14 }}>
                    {day.summary}
                  </p>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {day.streams.map((st, sIdx) => (
                      <button
                        key={`${st.videoId}-${sIdx}`}
                        type="button"
                        className="card"
                        style={{
                          padding: '9px 12px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          textAlign: 'left',
                          background: 'var(--surface-elevated)',
                        }}
                        onClick={() => onOpenWatch(st.videoId, st.startSeconds)}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Play size={13} color="var(--primary)" />
                          <span style={{ fontSize: 13, fontWeight: 600 }}>
                            {st.label}
                            {st.startSeconds ? ` (@ ${formatSeconds(st.startSeconds)})` : ''}
                          </span>
                        </div>
                        <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                          {st.teacher} · {st.duration}
                        </span>
                      </button>
                    ))}
                  </div>

                  {day.lessonId && (
                    <div style={{ marginTop: 12 }}>
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => onOpenLesson('som-2026', day.lessonId!)}
                      >
                        Open 3-Step Interactive Lesson →
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Faculty Topical Modules */}
      {visibleModules.length > 0 && (
        <section>
          <h2 style={{ fontSize: 26, marginBottom: 14 }}>
            Faculty Topical Modules ({visibleModules.length})
          </h2>
          <div className="paths-grid">
            {visibleModules.map((mod) => (
              <div key={mod.id} className="card" style={{ padding: 20 }}>
                <div className="pcard-head">
                  <span className="eyebrow" style={{ color: 'var(--primary)' }}>
                    {mod.teacherFull} · {mod.duration}
                  </span>
                  <span className="pill-badge mono">{mod.scripture}</span>
                </div>
                <h3 style={{ fontSize: 21, margin: '8px 0' }}>{mod.title}</h3>
                <p style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 14 }}>
                  {mod.summary}
                </p>
                <div className="chip-row">
                  <button
                    type="button"
                    className="btn secondary sm"
                    onClick={() => onOpenWatch(mod.videoId)}
                  >
                    <Play size={13} /> Watch with outline ›
                  </button>
                  {mod.lessonId && (
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => onOpenLesson('som-2026', mod.lessonId!)}
                    >
                      Interactive 3-Step Lesson →
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
