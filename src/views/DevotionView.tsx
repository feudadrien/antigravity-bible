import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Headphones, MessageSquare, Pause, SlidersHorizontal, Volume2 } from 'lucide-react';
import { DEVOTIONS, buildYoutubeWatchUrl, getLessonById } from '../data';
import { parseScriptureRef } from '../data/bibleLoader';
import type { ActiveVideoState } from '../data/types';
import { buildDevotionAudioSource } from '../services/spokenPassageBuilder';
import { useOptionalAudioReader } from '../state/AudioReaderContext';
import { todayIsoDate, useStore } from '../state/store';
import { VideoPlayer } from '../components/VideoPlayer';
import { getRollingSevenDays } from './HomeView';

interface DevotionViewProps {
  isoDate?: string;
  onSelectDate: (isoDate: string) => void;
  onBackHome: () => void;
  onOpenBible: (bookSlug: string, chapter: number, verse?: number) => void;
  onOpenLesson: (pathId: string, lessonId: string) => void;
  onAskPrompt: (prompt: string) => void;
  onDockVideo: (video: ActiveVideoState) => void;
  onOpenWatch: (videoId: string, seconds?: number) => void;
}

export const DevotionView: React.FC<DevotionViewProps> = ({
  isoDate,
  onSelectDate,
  onBackHome,
  onOpenBible,
  onOpenLesson,
  onAskPrompt,
  onDockVideo,
  onOpenWatch,
}) => {
  const { state, showToast, saveDevotionReflection } = useStore();
  const audio = useOptionalAudioReader();
  const rollingDays = useMemo(() => getRollingSevenDays(), []);
  const activeIso = isoDate || todayIsoDate();

  const parsedDate = new Date(`${activeIso}T12:00:00`);
  const dayOfWeek = Number.isNaN(parsedDate.getTime()) ? new Date().getDay() : parsedDate.getDay();
  const devotion = DEVOTIONS.find((d) => d.dayIndex === dayOfWeek) || DEVOTIONS[0];
  const existing = state.completedDevotions[activeIso];
  const isCompleted = Boolean(existing?.completed);

  const devotionAudioSource = useMemo(
    () => buildDevotionAudioSource(devotion, activeIso),
    [devotion, activeIso],
  );
  const devotionAudioId = devotionAudioSource.id;
  const isThisDevotionActive =
    audio?.session.sourceKind === 'spoken-passage' &&
    audio?.session.passageId === devotionAudioId &&
    audio?.session.status !== 'idle';
  const isThisDevotionPlaying =
    isThisDevotionActive &&
    (audio?.session.status === 'playing' ||
      audio?.session.status === 'loading-script' ||
      audio?.session.status === 'synthesizing');
  const activeSectionKey = isThisDevotionActive ? audio?.session.activeSectionKey : null;

  const [reflection, setReflection] = useState(existing?.reflection || '');

  useEffect(() => {
    setReflection(state.completedDevotions[activeIso]?.reflection || '');
  }, [activeIso]);

  const deepLesson = getLessonById(devotion.deepLessonId);
  const parsedScripture = parseScriptureRef(devotion.scriptureRef);

  const displayDateLabel = Number.isNaN(parsedDate.getTime())
    ? devotion.dayLabel
    : parsedDate.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      });

  return (
    <div style={{ maxWidth: 760, margin: '0 auto' }}>
      <div className="crumb">
        <button type="button" onClick={onBackHome}>
          Home
        </button>
        <span>/</span>
        <span>Today&apos;s Word</span>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 16,
        }}
      >
        <span className="eyebrow" style={{ color: 'var(--gold)' }}>
          {displayDateLabel}
        </span>
        <div className="day-strip" role="group" aria-label="Switch day">
          {rollingDays.map((day) => {
            const done = Boolean(state.completedDevotions[day.isoDate]?.completed);
            const selected = day.isoDate === activeIso;
            return (
              <button
                key={day.isoDate}
                type="button"
                className={`day-circle ${selected ? 'today' : ''} ${done ? 'done' : ''}`}
                aria-label={`${day.label}${done ? ', done' : ''}`}
                onClick={() => {
                  onSelectDate(day.isoDate);
                }}
              >
                {day.shortDay}
              </button>
            );
          })}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 16,
        }}
      >
        <h1 style={{ fontSize: 'clamp(30px, 4vw, 40px)', margin: 0 }}>{devotion.title}</h1>
        {audio && (
          <div className="chip-row" style={{ gap: 8 }}>
            <button
              type="button"
              className={`btn sm bb-listen-btn ${isThisDevotionPlaying ? 'is-playing' : ''}`}
              data-testid="devotion-listen-btn"
              aria-label={
                isThisDevotionPlaying
                  ? `Pause audio devotion: ${devotion.title}`
                  : `Listen to devotion: ${devotion.title}`
              }
              onClick={() => {
                if (isThisDevotionActive) {
                  audio.togglePlayPause();
                } else {
                  void audio.playSpokenPassage(buildDevotionAudioSource(devotion, activeIso));
                }
              }}
            >
              {isThisDevotionPlaying ? (
                <Pause size={14} aria-hidden="true" />
              ) : (
                <Headphones size={14} aria-hidden="true" />
              )}
              <span>
                {isThisDevotionPlaying
                  ? 'Listening'
                  : isThisDevotionActive
                    ? 'Resume'
                    : 'Listen · 3 min'}
              </span>
            </button>
            <button
              type="button"
              className="btn secondary sm audio-settings-entry-btn"
              data-testid="devotion-audio-settings-btn"
              aria-label="Open Audio Studio settings"
              title="Audio Studio settings (Voice cast, Music, Speed)"
              onClick={() => audio.setDrawerOpen(true)}
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              <span>Audio</span>
            </button>
          </div>
        )}
      </div>

      <div
        className={`card spoken-block ${activeSectionKey === 'verse' ? 'spoken-block--active' : ''}`}
        data-section-key="verse"
        style={{ padding: '20px 22px', marginBottom: 24 }}
      >
        <blockquote
          style={{
            margin: 0,
            fontFamily: 'var(--serif)',
            fontSize: 21,
            lineHeight: 1.48,
            color: 'var(--ink)',
          }}
        >
          &ldquo;{devotion.verseText}&rdquo;
        </blockquote>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginTop: 12,
          }}
        >
          <span className="mono" style={{ fontSize: 12.5, color: 'var(--muted)' }}>
            {devotion.scriptureRef} · KJV
          </span>
          {parsedScripture && (
            <button
              type="button"
              className="link-btn"
              onClick={() =>
                onOpenBible(
                  parsedScripture.bookSlug,
                  parsedScripture.chapter,
                  parsedScripture.verseStart ?? undefined,
                )
              }
            >
              <BookOpen size={14} /> Read {parsedScripture.bookName} {parsedScripture.chapter} in the
              Study Bible ›
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 24 }}>
        {devotion.paragraphs.map((p, idx) => {
          const sectionKey = `para-${idx}`;
          const isSpeakingThisPara = activeSectionKey === sectionKey;
          return (
            <p
              key={idx}
              className={`spoken-block ${isSpeakingThisPara ? 'spoken-block--active' : ''}`}
              data-section-key={sectionKey}
              style={{
                fontSize: 16,
                lineHeight: 1.7,
                cursor: isThisDevotionActive ? 'pointer' : undefined,
              }}
              onClick={
                isThisDevotionActive ? () => audio?.jumpToSpokenSection(sectionKey) : undefined
              }
            >
              {p}
              {isSpeakingThisPara && audio?.session.activeSpeaker && (
                <span
                  className="bb-speaking-badge"
                  title={`Currently reading aloud (${audio.session.activeSpeaker})`}
                >
                  <Volume2 size={11} aria-hidden="true" />
                  <span>{audio.session.activeSpeaker}</span>
                </span>
              )}
            </p>
          );
        })}
      </div>

      <figure
        className={`quote-figure spoken-block ${activeSectionKey === 'quote' ? 'spoken-block--active' : ''}`}
        data-section-key="quote"
        style={{ margin: '0 0 26px' }}
      >
        <span className="eyebrow">{devotion.clip.teacher}</span>
        <VideoPlayer
          videoId={devotion.clip.videoId}
          startSeconds={devotion.clip.startSeconds}
          clipEnd={devotion.clip.startSeconds + 55}
          title={devotion.clip.label}
          posterLabel={devotion.clip.label}
          onDockToTop={() =>
            onDockVideo({
              videoId: devotion.clip.videoId,
              startSeconds: devotion.clip.startSeconds,
              clipEnd: devotion.clip.startSeconds + 55,
              title: devotion.clip.label,
              teacher: devotion.clip.teacher,
            })
          }
          onOpenWatch={() => onOpenWatch(devotion.clip.videoId, devotion.clip.startSeconds)}
        />
        <blockquote>&ldquo;{devotion.clip.quote}&rdquo;</blockquote>
        <a
          href={buildYoutubeWatchUrl(devotion.clip.videoId, devotion.clip.startSeconds)}
          target="_blank"
          rel="noopener noreferrer"
          className="mono devotion-watch-link"
          style={{ fontSize: 12.5 }}
        >
          ▶ Watch full moment on YouTube
        </a>
      </figure>

      <section
        className={`card spoken-block ${activeSectionKey === 'prompt' ? 'spoken-block--active' : ''}`}
        data-section-key="prompt"
        style={{ padding: 22, marginBottom: 22 }}
      >
        <span className="eyebrow" style={{ color: 'var(--primary)' }}>
          Think about it
        </span>
        <p style={{ fontWeight: 600, fontSize: 15.5, margin: '8px 0 12px' }}>
          {devotion.thinkPrompt}
        </p>
        <textarea
          className="textarea"
          aria-label="Write your reflection"
          placeholder="Write your answer. It saves locally to your Study Journal."
          value={reflection}
          onChange={(e) => {
            setReflection(e.target.value);
            saveDevotionReflection(activeIso, devotion.title, e.target.value, false);
          }}
        />
      </section>

      <section
        className="card"
        style={{ padding: 22, marginBottom: 22, background: 'var(--surface-elevated)' }}
      >
        <span className="eyebrow" style={{ color: 'var(--gold)' }}>
          Pray
        </span>
        <p style={{ fontFamily: 'var(--serif)', fontSize: 18, lineHeight: 1.6, marginTop: 8 }}>
          {devotion.prayer}
        </p>
      </section>

      {deepLesson && (
        <section className="card" style={{ padding: 20, marginBottom: 24 }}>
          <span className="eyebrow">Go deeper</span>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginTop: 8,
            }}
          >
            <div>
              <div className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
                {deepLesson.parentLabel}
              </div>
              <h3 style={{ fontSize: 20 }}>{deepLesson.title}</h3>
            </div>
            <button
              type="button"
              className="btn secondary"
              onClick={() => onOpenLesson(deepLesson.pathId, deepLesson.id)}
            >
              Open 3-step lesson · {deepLesson.duration}
            </button>
          </div>
        </section>
      )}

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          paddingTop: 12,
          borderTop: '1px solid var(--line)',
        }}
      >
        <button
          type="button"
          className="link-btn"
          onClick={() => onAskPrompt(devotion.askPrompt)}
        >
          <MessageSquare size={15} /> Ask Teachers: {devotion.askPrompt}
        </button>

        <div className="chip-row">
          <button type="button" className="btn ghost" onClick={onBackHome}>
            Back to home
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              const firstTime = !isCompleted;
              saveDevotionReflection(activeIso, devotion.title, reflection, true);
              showToast(
                firstTime
                  ? "Today's Word complete · +15 pts & streak updated"
                  : 'Devotion reflection updated in Journal',
              );
              if (firstTime) onBackHome();
            }}
          >
            <CheckCircle2 size={16} />
            {isCompleted ? 'Update Devotion Reflection' : 'Complete Devotion (+15 pts)'}
          </button>
        </div>
      </div>
    </div>
  );
};
