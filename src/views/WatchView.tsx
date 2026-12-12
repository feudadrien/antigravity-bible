import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  MessageSquare,
  NotebookPen,
  Share2,
  Star,
} from 'lucide-react';
import {
  formatSeconds,
  getLessonById,
  getMomentsForVideo,
  getSermonByVideoId,
} from '../data';
import { useStore } from '../state/store';
import { VideoPlayer } from '../components/VideoPlayer';

interface WatchViewProps {
  videoId: string;
  initialSeconds?: number;
  originFrom?: 'ask' | 'bible' | 'explore' | 'som';
  onBackOrigin: () => void;
  onOpenLesson: (pathId: string, lessonId: string) => void;
  onOpenScripture: (ref: string) => void;
  onAskPrompt: (prompt: string) => void;
}

const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export const WatchView: React.FC<WatchViewProps> = ({
  videoId,
  initialSeconds,
  originFrom,
  onBackOrigin,
  onOpenLesson,
  onOpenScripture,
  onAskPrompt,
}) => {
  const { toggleSavedItem, isItemSaved, addJournalNote, showToast } = useStore();
  const sermon = getSermonByVideoId(videoId);
  const isValidVideoId = Boolean(sermon) || YOUTUBE_VIDEO_ID_RE.test(videoId);
  const moments = useMemo(() => (isValidVideoId ? getMomentsForVideo(videoId) : []), [videoId, isValidVideoId]);
  const linkedLesson = sermon?.lessonId ? getLessonById(sermon.lessonId) : undefined;

  const resolvedInitialSeconds = useMemo(() => {
    if (initialSeconds !== undefined) return initialSeconds;
    if (sermon?.startSeconds && sermon.startSeconds > 0) return sermon.startSeconds;
    if (moments[0]?.seconds && moments[0].seconds > 0) return moments[0].seconds;
    return 0;
  }, [initialSeconds, sermon?.startSeconds, moments]);

  const findMomentForTime = (sec: number) => {
    if (moments.length === 0) return null;
    const exact = moments.find((m) => Math.abs(m.seconds - sec) <= 5);
    if (exact) return exact.id;
    const passed = [...moments].reverse().find((m) => m.seconds <= sec);
    return passed ? passed.id : moments[0].id;
  };

  const [playStart, setPlayStart] = useState(resolvedInitialSeconds);
  const [liveTime, setLiveTime] = useState(resolvedInitialSeconds);
  const [expandedMomentIds, setExpandedMomentIds] = useState<Set<string>>(() => {
    const initialId = findMomentForTime(resolvedInitialSeconds);
    return new Set(initialId ? [initialId] : []);
  });
  const [noteMomentId, setNoteMomentId] = useState<string | null>(null);
  const [noteBody, setNoteBody] = useState('');

  useEffect(() => {
    setPlayStart(resolvedInitialSeconds);
    setLiveTime(resolvedInitialSeconds);
    const targetId = findMomentForTime(resolvedInitialSeconds);
    if (targetId) {
      setExpandedMomentIds(new Set([targetId]));
    }
  }, [videoId, resolvedInitialSeconds]);

  // Find active moment synced dynamically to live playback time
  const activeMomentId = useMemo(() => {
    if (moments.length === 0) return null;
    const exact = moments.find((m) => m.seconds === liveTime);
    if (exact) return exact.id;
    const passed = [...moments].reverse().find((m) => m.seconds <= liveTime);
    return passed ? passed.id : moments[0].id;
  }, [moments, liveTime]);

  const sermonSaved = isItemSaved(`sermon-${videoId}`);

  const copyShareUrl = (sec: number) => {
    const shareUrl = `${window.location.origin}/watch/${encodeURIComponent(videoId)}?t=${Math.floor(sec)}`;
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    showToast(`Copied timestamped link (${formatSeconds(sec)})`);
  };

  const backLabel =
    originFrom === 'som'
      ? '← Back to School of Ministry'
      : originFrom === 'ask'
        ? '← Back to Ask Teachers'
        : originFrom === 'bible'
          ? '← Back to Study Bible'
          : '← Explore';

  if (!isValidVideoId) {
    return (
      <div style={{ maxWidth: 600, margin: '40px auto' }}>
        <div className="crumb">
          <button type="button" onClick={onBackOrigin}>
            {backLabel}
          </button>
          <span>/</span>
          <span>Sermon</span>
        </div>
        <div className="card" style={{ padding: '26px 24px', marginTop: 12 }}>
          <span className="eyebrow" style={{ color: 'var(--gold)' }}>
            Message Unavailable
          </span>
          <h1 style={{ fontSize: 'clamp(24px, 3.4vw, 32px)', margin: '8px 0 10px' }}>
            We couldn&apos;t load that video
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.65, color: 'var(--muted)', marginBottom: 18 }}>
            The video identifier{' '}
            <code className="mono" style={{ fontSize: 13 }}>
              {videoId}
            </code>{' '}
            is not a valid sermon or YouTube message ID.
          </p>
          <button type="button" className="btn" onClick={onBackOrigin}>
            {backLabel}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="crumb">
        <button type="button" onClick={onBackOrigin}>
          {backLabel}
        </button>
        <span>/</span>
        <span>Sermon</span>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 14,
          marginBottom: 16,
        }}
      >
        <div>
          <span className="eyebrow">
            {sermon?.teacherFull || 'RCN Faculty'} · {sermon?.duration || 'Teaching'}
          </span>
          <h1 style={{ fontSize: 'clamp(28px, 3.8vw, 38px)', marginTop: 4 }}>
            {sermon?.title || 'Watch Teaching'}
          </h1>
          {sermon?.groupLabel && (
            <p className="mono" style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
              {sermon.groupLabel}
            </p>
          )}
        </div>

        <div className="chip-row">
          <button
            type="button"
            className={`chip ${sermonSaved ? 'gold' : ''}`}
            onClick={() => {
              toggleSavedItem({
                id: `sermon-${videoId}`,
                kind: 'sermon',
                title: sermon?.title || videoId,
                subtitle: `${sermon?.teacherFull || 'RCN'} · ${sermon?.duration || ''}`,
                videoId,
                seconds: liveTime,
              });
              showToast(sermonSaved ? 'Removed sermon from Saved' : 'Sermon saved');
            }}
          >
            <Star size={14} fill={sermonSaved ? 'currentColor' : 'none'} />
            {sermonSaved ? 'Saved sermon' : 'Save sermon'}
          </button>

          <button type="button" className="btn secondary sm" onClick={() => copyShareUrl(liveTime)}>
            <Share2 size={14} /> Share ({formatSeconds(liveTime)})
          </button>
        </div>
      </div>

      <div
        className="watch-layout"
        style={moments.length === 0 ? { gridTemplateColumns: '1fr' } : undefined}
      >
        <div>
          <VideoPlayer
            videoId={videoId}
            startSeconds={playStart}
            title={sermon?.title || 'RCN Teaching'}
            initiallyExpanded
            showAbLoop
            onTimeUpdate={(sec) => setLiveTime(sec)}
            onResetToStart={() => {
              setPlayStart(0);
              setLiveTime(0);
            }}
          />

          {linkedLesson && (
            <div className="card" style={{ padding: 18, marginTop: 18 }}>
              <span className="eyebrow" style={{ color: 'var(--primary)' }}>
                Study in 3 Guided Steps
              </span>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  marginTop: 6,
                }}
              >
                <div>
                  <h3 style={{ fontSize: 20 }}>{linkedLesson.title}</h3>
                  <p style={{ fontSize: 13.5, color: 'var(--muted)' }}>{linkedLesson.keyIdea}</p>
                </div>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => onOpenLesson(linkedLesson.pathId, linkedLesson.id)}
                >
                  Start 3-Step Lesson →
                </button>
              </div>
            </div>
          )}
        </div>

        {moments.length > 0 && (
        <aside className="card" style={{ overflow: 'hidden' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '14px 16px',
              borderBottom: '1px solid var(--line)',
            }}
          >
            <span className="eyebrow">Key Moments ({moments.length})</span>
            <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
              {formatSeconds(liveTime)}
            </span>
          </div>

          <div className="moments-list">
            {moments.map((m) => {
              const isActive = m.id === activeMomentId;
              const isExpanded = expandedMomentIds.has(m.id);
              const saved = isItemSaved(m.id);

              return (
                <div key={m.id} className={`moment-row ${isActive ? 'active' : ''}`}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <button
                      type="button"
                      className="chip"
                      style={{ padding: '3px 9px', fontSize: 12 }}
                      onClick={() => {
                        setPlayStart(m.seconds);
                        setLiveTime(m.seconds);
                      }}
                    >
                      ▶ {formatSeconds(m.seconds)}
                    </button>
                    <span className="pill-badge">{m.kind}</span>
                  </div>

                  <button
                    type="button"
                    style={{
                      display: 'block',
                      width: '100%',
                      textAlign: 'left',
                      fontWeight: 600,
                      fontSize: 14.5,
                      margin: '8px 0 4px',
                    }}
                    onClick={() => {
                      setPlayStart(m.seconds);
                      setLiveTime(m.seconds);
                    }}
                  >
                    {m.title}
                  </button>

                  {isExpanded && (
                    <div style={{ marginTop: 6 }}>
                      <p style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 8 }}>
                        {m.summary}
                      </p>

                      {m.scriptures.length > 0 && (
                        <div className="chip-row" style={{ marginBottom: 10 }}>
                          {m.scriptures.map((ref) => (
                            <button
                              key={ref}
                              type="button"
                              className="chip"
                              style={{ padding: '3px 9px', fontSize: 12 }}
                              onClick={() => onOpenScripture(ref)}
                            >
                              {ref}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="chip-row">
                        <button
                          type="button"
                          className={`btn secondary sm`}
                          onClick={() => {
                            toggleSavedItem({
                              id: m.id,
                              kind: 'moment',
                              title: m.title,
                              subtitle: `${sermon?.title || videoId} · ${formatSeconds(m.seconds)}`,
                              videoId,
                              seconds: m.seconds,
                            });
                            showToast(saved ? 'Moment bookmark removed' : 'Moment bookmarked');
                          }}
                        >
                          <Star size={12} fill={saved ? 'var(--gold)' : 'none'} />
                          {saved ? 'Saved' : 'Save'}
                        </button>

                        <button
                          type="button"
                          className="btn secondary sm"
                          onClick={() =>
                            onAskPrompt(
                              `Explain "${m.title}" taught at ${formatSeconds(m.seconds)} in "${sermon?.title || 'this message'}".`,
                            )
                          }
                        >
                          <MessageSquare size={12} /> Ask Teachers
                        </button>

                        <button
                          type="button"
                          className="btn secondary sm"
                          onClick={() => copyShareUrl(m.seconds)}
                        >
                          <Share2 size={12} /> Share
                        </button>

                        <button
                          type="button"
                          className="btn secondary sm"
                          onClick={() => {
                            setNoteMomentId(noteMomentId === m.id ? null : m.id);
                            setNoteBody('');
                          }}
                        >
                          <NotebookPen size={12} /> Take Note @ {formatSeconds(m.seconds)}
                        </button>
                      </div>

                      {noteMomentId === m.id && (
                        <div style={{ marginTop: 10 }}>
                          <textarea
                            className="textarea"
                            style={{ minHeight: 70, fontSize: 13 }}
                            placeholder={`Write note for ${formatSeconds(m.seconds)}...`}
                            value={noteBody}
                            onChange={(e) => setNoteBody(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn sm"
                            style={{ marginTop: 6 }}
                            onClick={() => {
                              if (!noteBody.trim()) return;
                              addJournalNote({
                                type: 'watch-note',
                                title: `${m.title} (${formatSeconds(m.seconds)})`,
                                subtitle: sermon?.title || videoId,
                                body: noteBody,
                                videoId,
                                seconds: m.seconds,
                              });
                              setNoteMomentId(null);
                              setNoteBody('');
                              showToast('Timestamped sermon note saved to Journal');
                            }}
                          >
                            Save to Journal
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    className="link-btn"
                    style={{ fontSize: 12.5, marginTop: 6 }}
                    onClick={() => {
                      setExpandedMomentIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(m.id)) next.delete(m.id);
                        else next.add(m.id);
                        return next;
                      });
                    }}
                  >
                    {isExpanded ? (
                      <>
                        Less <ChevronUp size={13} />
                      </>
                    ) : (
                      <>
                        More <ChevronDown size={13} />
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </aside>
        )}
      </div>
    </div>
  );
};
