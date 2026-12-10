import React from 'react';
import {
  ChevronUp,
  Headphones,
  Loader2,
  Music,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  VolumeX,
  X,
} from 'lucide-react';
import { getScoreBedMeta } from '../services/audioMixer';
import { useAudioReader } from '../state/AudioReaderContext';

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const AudioMiniPlayer: React.FC = () => {
  const {
    session,
    preferences,
    togglePlayPause,
    stopPlayback,
    skipTurn,
    setDrawerOpen,
    toggleQuickMusicMute,
    switchToClassicAndPlay,
    openActivePassageInBible,
  } = useAudioReader();

  if (session.status === 'idle' || !session.bookSlug) return null;

  const isBusy = session.status === 'loading-script' || session.status === 'synthesizing';
  const isPlaying = session.status === 'playing';
  const isMusicActive =
    session.activeMusicMood !== 'silence' && preferences.musicVolume > 0.01;
  const moodLabel =
    session.activeMusicMood === 'silence'
      ? 'Voice Only'
      : getScoreBedMeta(session.activeMusicMood).shortLabel;

  const modeBadge =
    session.activeEngine === 'classic-kjv'
      ? 'Classic KJV'
      : session.activeEngine === 'ai-narrator'
        ? 'AI Narrator'
        : session.usingBrowserFallback
          ? 'Offline Voice'
          : 'AI Dramatized';

  const progressPct =
    session.activeEngine === 'classic-kjv'
      ? session.durationSec > 0
        ? Math.min(100, (session.currentTimeSec / session.durationSec) * 100)
        : 0
      : session.totalTurns > 0
        ? Math.min(100, ((session.turnIndex + 1) / session.totalTurns) * 100)
        : 0;

  return (
    <div
      className="audio-mini"
      role="region"
      aria-label="Audio Bible Player"
      data-testid="audio-mini-player"
    >
      <div className="audio-mini-progress" aria-hidden="true">
        <div className="audio-mini-progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      <div className="audio-mini-row">
        <button
          type="button"
          className="audio-mini-play"
          onClick={togglePlayPause}
          aria-label={isPlaying ? 'Pause audio Bible' : 'Play audio Bible'}
        >
          {isBusy ? (
            <Loader2 size={18} className="spin" />
          ) : isPlaying ? (
            <Pause size={18} />
          ) : (
            <Play size={18} style={{ marginLeft: 1 }} />
          )}
        </button>

        <button
          type="button"
          className="audio-mini-meta"
          onClick={openActivePassageInBible}
          title="Jump to active verse in Bible reader"
        >
          <div className="audio-mini-title-row">
            <span className="audio-mini-ref">
              {session.bookName} {session.chapter}:{session.activeVerse}
            </span>
            <span
              className={`audio-speaker-pill audio-speaker-pill--${session.activeRole}`}
              data-testid="audio-speaker-pill"
            >
              {isPlaying && (
                <span className="audio-eq-bars" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
              )}
              {session.activeSpeaker}
            </span>
          </div>
          <div className="audio-mini-sub">
            <span className="audio-mini-sub-text">
              {modeBadge} · {isMusicActive ? moodLabel : 'Music Muted'}
            </span>
            {session.activeEngine === 'classic-kjv' && session.durationSec > 0 && (
              <span className="audio-mini-clock mono">
                · {formatClock(session.currentTimeSec)} / {formatClock(session.durationSec)}
              </span>
            )}
            {session.sleepRemainingSec != null && (
              <span className="audio-mini-clock mono">
                · Sleep {formatClock(session.sleepRemainingSec)}
              </span>
            )}
            {session.sleepTimerPreset === 'chapter' && (
              <span className="audio-mini-clock">· Stop after ch.</span>
            )}
          </div>
        </button>

        <div className="audio-mini-actions">
          <button
            type="button"
            className="icon-btn audio-mini-btn"
            onClick={() => skipTurn(-1)}
            aria-label={session.activeEngine === 'classic-kjv' ? 'Back 15 seconds' : 'Previous turn'}
            title={session.activeEngine === 'classic-kjv' ? 'Back 15s' : 'Previous verse turn'}
          >
            <SkipBack size={15} />
          </button>
          <button
            type="button"
            className="icon-btn audio-mini-btn"
            onClick={() => skipTurn(1)}
            aria-label={session.activeEngine === 'classic-kjv' ? 'Forward 15 seconds' : 'Next turn'}
            title={session.activeEngine === 'classic-kjv' ? 'Forward 15s' : 'Next verse turn'}
          >
            <SkipForward size={15} />
          </button>
          <button
            type="button"
            className={`icon-btn audio-mini-btn ${isMusicActive ? 'active' : ''}`}
            onClick={toggleQuickMusicMute}
            aria-label={isMusicActive ? 'Mute background music' : 'Unmute background music'}
            title={isMusicActive ? `Mute music (${moodLabel})` : 'Turn background music on'}
          >
            {isMusicActive ? <Music size={15} /> : <VolumeX size={15} />}
          </button>
          <button
            type="button"
            className="icon-btn audio-mini-btn audio-mini-studio-btn"
            onClick={() => setDrawerOpen(!session.drawerOpen)}
            aria-label="Open Audio Studio controls"
            aria-expanded={session.drawerOpen}
            title="Audio Studio (Voice cast, Music mixer, Speed, Sleep timer)"
          >
            <SlidersHorizontal size={15} />
            <ChevronUp
              size={13}
              style={{
                transform: session.drawerOpen ? 'rotate(180deg)' : undefined,
                transition: 'transform 160ms ease',
              }}
            />
          </button>
          <button
            type="button"
            className="icon-btn audio-mini-btn"
            onClick={stopPlayback}
            aria-label="Close audio player"
            title="Stop and close"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {session.status === 'error' && session.errorMessage && (
        <div className="audio-mini-error" role="alert">
          <span className="audio-mini-error-text">{session.errorMessage}</span>
          {session.errorSuggestsClassic && (
            <button
              type="button"
              className="btn sm primary"
              onClick={switchToClassicAndPlay}
              style={{ flexShrink: 0 }}
            >
              <Headphones size={13} /> Play Classic KJV
            </button>
          )}
        </div>
      )}
    </div>
  );
};
