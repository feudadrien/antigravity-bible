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
import { formatSeconds } from '../data';
import { getScoreBedMeta } from '../services/audioMixer';
import { useAudioClock, useAudioReader } from '../state/AudioReaderContext';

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
  const clock = useAudioClock();

  if (session.status === 'idle' || (!session.bookSlug && !session.passageId)) return null;

  const isSpokenPassage = session.sourceKind === 'spoken-passage';
  const isBusy = session.status === 'loading-script' || session.status === 'synthesizing';
  const isPlaying = session.status === 'playing';
  const isMusicActive =
    session.activeMusicMood !== 'silence' && preferences.musicVolume > 0.01;
  const moodLabel =
    session.activeMusicMood === 'silence'
      ? 'Voice Only'
      : getScoreBedMeta(session.activeMusicMood).shortLabel;

  const modeBadge = isSpokenPassage
    ? session.usingBrowserFallback
      ? 'Offline Voice'
      : 'Studio AI'
    : session.activeEngine === 'classic-kjv'
      ? 'Classic KJV'
      : session.activeEngine === 'ai-narrator'
        ? 'AI Narrator'
        : session.usingBrowserFallback
          ? 'Offline Voice'
          : 'AI Dramatized';

  const primaryRef = isSpokenPassage
    ? session.passageTitle
    : `${session.bookName} ${session.chapter}:${session.activeVerse}`;

  const progressPct =
    !isSpokenPassage && session.activeEngine === 'classic-kjv'
      ? clock.durationSec > 0
        ? Math.min(100, (clock.currentTimeSec / clock.durationSec) * 100)
        : 0
      : session.totalTurns > 0
        ? Math.min(100, ((session.turnIndex + 1) / session.totalTurns) * 100)
        : 0;

  const playButtonLabel = isBusy
    ? 'Loading audio'
    : isPlaying
      ? 'Pause audio'
      : 'Play audio';

  const liveStatusText = `${primaryRef}, ${session.activeSpeaker}${
    session.sleepTimerPreset === 'chapter'
      ? isSpokenPassage
        ? ', stopping at end of passage'
        : ', stopping at end of chapter'
      : clock.sleepRemainingSec != null && clock.sleepRemainingSec % 60 === 0
        ? `, sleep timer ${Math.ceil(clock.sleepRemainingSec / 60)} minutes remaining`
        : ''
  }`;

  return (
    <div
      className="audio-mini"
      role="region"
      aria-label={isSpokenPassage ? 'Audio Studio Player' : 'Audio Bible Player'}
      data-testid="audio-mini-player"
    >
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveStatusText}
      </div>

      <div className="audio-mini-progress" aria-hidden="true">
        <div className="audio-mini-progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      <div className="audio-mini-row">
        <button
          type="button"
          className="audio-mini-play"
          onClick={togglePlayPause}
          aria-label={playButtonLabel}
          aria-busy={isBusy || undefined}
        >
          {isBusy ? (
            <Loader2 size={18} className="spin" aria-hidden="true" />
          ) : isPlaying ? (
            <Pause size={18} aria-hidden="true" />
          ) : (
            <Play size={18} style={{ marginLeft: 1 }} aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          className="audio-mini-meta"
          onClick={openActivePassageInBible}
          title={isSpokenPassage ? 'Return to active passage' : 'Jump to active verse in Bible reader'}
        >
          <div className="audio-mini-title-row">
            <span className="audio-mini-ref">{primaryRef}</span>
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
            {isSpokenPassage && session.totalTurns > 0 && (
              <span className="audio-mini-clock mono">
                · Turn {session.turnIndex + 1}/{session.totalTurns}
              </span>
            )}
            {!isSpokenPassage && session.activeEngine === 'classic-kjv' && clock.durationSec > 0 && (
              <span className="audio-mini-clock mono">
                · {formatSeconds(clock.currentTimeSec)} / {formatSeconds(clock.durationSec)}
              </span>
            )}
            {clock.sleepRemainingSec != null && (
              <span className="audio-mini-clock mono">
                · Sleep {formatSeconds(clock.sleepRemainingSec)}
              </span>
            )}
            {session.sleepTimerPreset === 'chapter' && (
              <span className="audio-mini-clock">
                · {isSpokenPassage ? 'Stop at end' : 'Stop after ch.'}
              </span>
            )}
          </div>
        </button>

        <div className="audio-mini-actions">
          <button
            type="button"
            className="icon-btn audio-mini-btn audio-mini-skip-btn"
            data-testid="audio-mini-skip-back-btn"
            onClick={() => skipTurn(-1)}
            aria-label={
              !isSpokenPassage && session.activeEngine === 'classic-kjv'
                ? 'Back 15 seconds'
                : 'Previous turn'
            }
            title={
              !isSpokenPassage && session.activeEngine === 'classic-kjv'
                ? 'Back 15s'
                : isSpokenPassage
                  ? 'Previous spoken turn'
                  : 'Previous verse turn'
            }
          >
            <SkipBack size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-btn audio-mini-btn audio-mini-skip-btn"
            data-testid="audio-mini-skip-forward-btn"
            onClick={() => skipTurn(1)}
            aria-label={
              !isSpokenPassage && session.activeEngine === 'classic-kjv'
                ? 'Forward 15 seconds'
                : 'Next turn'
            }
            title={
              !isSpokenPassage && session.activeEngine === 'classic-kjv'
                ? 'Forward 15s'
                : isSpokenPassage
                  ? 'Next spoken turn'
                  : 'Next verse turn'
            }
          >
            <SkipForward size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`icon-btn audio-mini-btn audio-mini-mute-btn ${isMusicActive ? 'active' : ''}`}
            onClick={toggleQuickMusicMute}
            aria-label={isMusicActive ? 'Mute background music' : 'Unmute background music'}
            aria-pressed={isMusicActive}
            title={isMusicActive ? `Mute music (${moodLabel})` : 'Turn background music on'}
          >
            {isMusicActive ? <Music size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="audio-mini-btn audio-mini-studio-btn audio-settings-pill"
            data-testid="audio-mini-settings-btn"
            onClick={() => setDrawerOpen(!session.drawerOpen)}
            aria-label="Open Audio Studio controls"
            aria-expanded={session.drawerOpen}
            title="Audio Studio (Voice cast, Music mixer, Speed, Sleep timer)"
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span className="audio-settings-pill-label">Audio</span>
            <ChevronUp
              size={13}
              aria-hidden="true"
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
            <X size={15} aria-hidden="true" />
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
              <Headphones size={13} aria-hidden="true" /> Play Classic KJV
            </button>
          )}
        </div>
      )}
    </div>
  );
};
