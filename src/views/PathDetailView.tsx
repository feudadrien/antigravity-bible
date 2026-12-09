import React from 'react';
import { Award, CheckCircle2, Lock, LockOpen, Play } from 'lucide-react';
import { LEARNING_PATHS, isLessonUnlocked, isPathUnlocked } from '../data';
import type { CertificateRecord } from '../data/types';
import { useStore } from '../state/store';

interface PathDetailViewProps {
  pathId: string;
  onBackHome: () => void;
  onOpenPath: (pathId: string) => void;
  onOpenLesson: (pathId: string, lessonId: string) => void;
  onOpenWatch: (videoId: string) => void;
  onOpenCertificate: (cert: CertificateRecord) => void;
}

export const PathDetailView: React.FC<PathDetailViewProps> = ({
  pathId,
  onBackHome,
  onOpenPath,
  onOpenLesson,
  onOpenWatch,
  onOpenCertificate,
}) => {
  const { state, unlockPathPreview, showToast } = useStore();
  const path = LEARNING_PATHS.find((p) => p.id === pathId) || LEARNING_PATHS[0];

  const pathUnlocked = isPathUnlocked(
    path,
    state.completedLessons,
    state.guidedLocksEnabled,
    state.unlockedPaths,
  );
  const doneCount = path.coreLessons.filter((cl) =>
    state.completedLessons.includes(cl.id),
  ).length;
  const pct = Math.round((doneCount / path.coreLessonsCount) * 100);
  const cert = state.certificates.find((c) => c.targetId === path.id);

  const nextCoreLesson =
    path.coreLessons.find((cl) => !state.completedLessons.includes(cl.id)) || path.coreLessons[0];

  return (
    <div>
      <div className="crumb">
        <button type="button" onClick={onBackHome}>
          Paths
        </button>
        <span>/</span>
        <span>{path.title}</span>
      </div>

      <div className="split-layout">
        <div>
          <span className="eyebrow" style={{ color: path.tint }}>
            Path {path.number} · {path.tier} · {path.coreTrackAuthor}
          </span>
          <h1 style={{ fontSize: 'clamp(30px, 4vw, 42px)', margin: '8px 0 12px' }}>
            {path.title}
          </h1>
          <p style={{ fontSize: 16, color: 'var(--muted)', marginBottom: 12 }}>
            {path.description}
          </p>
          <p className="mono" style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 24 }}>
            {path.coreLessonsCount} core lessons · {path.coreMinutes} min total ·{' '}
            {path.supplements.length} supplemental video messages
          </p>

          <section className="card" style={{ padding: 22, marginBottom: 26 }}>
            <h2 style={{ fontSize: 22, marginBottom: 12 }}>What you&apos;ll be able to do</h2>
            <ul style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {path.outcomes.map((o, idx) => (
                <li key={idx} style={{ color: 'var(--ink-2)' }}>
                  {o}
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="Core Track Syllabus">
            <h2 style={{ fontSize: 24, marginBottom: 14 }}>
              Core Track Syllabus · {path.coreTrackAuthor}
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 30 }}>
              {path.coreLessons.map((cl, idx) => {
                const isDone = state.completedLessons.includes(cl.id);
                const lessonOpen = isLessonUnlocked(
                  path,
                  idx,
                  state.completedLessons,
                  state.guidedLocksEnabled,
                  state.unlockedPaths,
                );
                return (
                  <button
                    key={cl.id}
                    type="button"
                    className="card"
                    disabled={!lessonOpen}
                    onClick={() => onOpenLesson(path.id, cl.id)}
                    style={{
                      padding: '16px 18px',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                      <span className="mono" style={{ fontSize: 14, color: 'var(--muted)' }}>
                        {cl.num}
                      </span>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 15.5 }}>{cl.title}</div>
                        <div className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {cl.duration} · {cl.ref}
                        </div>
                      </div>
                    </div>

                    <div>
                      {isDone ? (
                        <span className="pill-badge pill-badge--good">
                          <CheckCircle2 size={12} /> Complete
                        </span>
                      ) : lessonOpen ? (
                        <span className="pill-badge pill-badge--primary">Open 3-Step ›</span>
                      ) : (
                        <span className="pill-badge">
                          <Lock size={12} /> Locked
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section aria-label="Supplemental Teachings">
            <h2 style={{ fontSize: 24, marginBottom: 14 }}>
              Supplemental Teachings (Gideon Odoma &amp; Daniel Ogidi)
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {path.supplements.map((sup) => (
                <div key={sup.id} className="card" style={{ padding: 18 }}>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      gap: 10,
                      marginBottom: 8,
                    }}
                  >
                    <div>
                      <span className="eyebrow" style={{ color: 'var(--primary)' }}>
                        {sup.teacherFull} · {sup.duration}
                      </span>
                      <h3 style={{ fontSize: 20, marginTop: 4 }}>{sup.title}</h3>
                    </div>
                    <span className="pill-badge mono">{sup.scripture}</span>
                  </div>
                  <p style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 14 }}>
                    {sup.summary}
                  </p>
                  <div className="chip-row">
                    <button
                      type="button"
                      className="btn secondary sm"
                      onClick={() => onOpenWatch(sup.videoId)}
                    >
                      <Play size={13} /> Watch with outline ›
                    </button>
                    {sup.lessonId && (
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => onOpenLesson(path.id, sup.lessonId!)}
                      >
                        Interactive 3-Step Lesson ›
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="sticky-aside">
          <div className="card" style={{ padding: 22 }}>
            {pathUnlocked ? (
              <>
                <span className="eyebrow">{pct}% Complete</span>
                <h3 style={{ fontSize: 24, margin: '8px 0' }}>
                  {doneCount} / {path.coreLessonsCount} Core
                </h3>
                <div className="progress-bar-track">
                  <div className="progress-bar-fill" style={{ width: `${pct}%` }} />
                </div>
                <p style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 16 }}>
                  {cert
                    ? 'All core lessons complete! Your certificate is ready.'
                    : `Finish all ${path.coreLessonsCount} core lessons to earn the path certificate.`}
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => onOpenLesson(path.id, nextCoreLesson.id)}
                  >
                    {doneCount === 0
                      ? 'Start Core Lesson 01'
                      : doneCount === path.coreLessonsCount
                        ? 'Review Lesson 01'
                        : `Continue Lesson ${nextCoreLesson.num}`}
                  </button>
                  {cert && (
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => onOpenCertificate(cert)}
                    >
                      <Award size={15} /> View Path Certificate
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--gold)' }}>
                  <Lock size={16} />
                  <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                    Locked · Prerequisite Guided Order
                  </span>
                </div>
                <p style={{ fontSize: 13.5, color: 'var(--muted)', margin: '10px 0 14px' }}>
                  Complete these prerequisite path(s) to unlock sequentially, or unlock now for
                  preview:
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                  {path.prerequisites.map((preId) => {
                    const pre = LEARNING_PATHS.find((p) => p.id === preId);
                    if (!pre) return null;
                    const preDone = pre.coreLessons.filter((cl) =>
                      state.completedLessons.includes(cl.id),
                    ).length;
                    return (
                      <button
                        key={pre.id}
                        type="button"
                        className="card"
                        style={{ padding: '10px 12px', textAlign: 'left' }}
                        onClick={() => onOpenPath(pre.id)}
                      >
                        <div style={{ fontWeight: 600, fontSize: 13.5 }}>{pre.title}</div>
                        <div className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                          {preDone} of {pre.coreLessonsCount} core lessons
                        </div>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="btn secondary"
                  style={{ width: '100%' }}
                  onClick={() => {
                    unlockPathPreview(path.id);
                    showToast(`Unlocked "${path.title}" for study`);
                  }}
                >
                  <LockOpen size={15} /> Unlock path for preview
                </button>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
