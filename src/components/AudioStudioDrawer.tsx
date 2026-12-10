import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Headphones,
  KeyRound,
  Music,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AudioMusicMood,
  AudioReaderEngine,
  AudioSleepTimerPreset,
} from '../data/types';
import { AUDIO_SCORE_BEDS, getScoreBedMeta } from '../services/audioMixer';
import {
  getDailyTtsUsage,
  resetDailyTtsUsage,
  VOICE_CAST_PRESETS,
} from '../services/bibleAudioTts';
import { useAudioReader } from '../state/AudioReaderContext';
import { clearAllAudioBlobs, getAudioCacheStats } from '../state/mediaStore';
import { useStore } from '../state/store';

const SPEED_OPTIONS = [0.75, 1, 1.15, 1.25, 1.5, 1.75];

const SLEEP_OPTIONS: { id: AudioSleepTimerPreset; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'chapter', label: 'End of Ch.' },
  { id: '10m', label: '10 min' },
  { id: '20m', label: '20 min' },
  { id: '30m', label: '30 min' },
];

const ENGINE_OPTIONS: { id: AudioReaderEngine; label: string; hint: string }[] = [
  {
    id: 'ai-dramatized',
    label: 'AI Dramatized',
    hint: 'Multi-voice studio cast (Gemini 3.8 Flash TTS) with live verse follow',
  },
  {
    id: 'ai-narrator',
    label: 'AI Narrator',
    hint: 'Single expressive studio narrator voice for calm study',
  },
  {
    id: 'classic-kjv',
    label: 'Classic KJV',
    hint: 'Pre-recorded human KJV audio ($0 AI cost) + your adaptive music',
  },
];

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const AudioStudioDrawer: React.FC = () => {
  const {
    session,
    preferences,
    togglePlayPause,
    nextChapter,
    prevChapter,
    seekClassicSeconds,
    setSleepTimer,
    setDrawerOpen,
    updatePreferences,
  } = useAudioReader();
  const { showToast } = useStore();

  const [cacheStats, setCacheStats] = useState<{ count: number; totalBytes: number }>({
    count: 0,
    totalBytes: 0,
  });
  const [bbKeyDraft, setBbKeyDraft] = useState(preferences.bibleBrainApiKey || '');
  const [showKeyInput, setShowKeyInput] = useState(false);

  useEffect(() => {
    setBbKeyDraft(preferences.bibleBrainApiKey || '');
  }, [preferences.bibleBrainApiKey]);

  useEffect(() => {
    if (!session.drawerOpen) return;
    void getAudioCacheStats().then(setCacheStats);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [session.drawerOpen, setDrawerOpen]);

  if (!session.drawerOpen) return null;

  const ttsUsage = getDailyTtsUsage();
  const isPlaying = session.status === 'playing';
  const activeMoodName =
    session.activeMusicMood === 'silence'
      ? 'Silence'
      : getScoreBedMeta(session.activeMusicMood).label;

  return (
    <div
      className="modal-backdrop audio-drawer-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) setDrawerOpen(false);
      }}
    >
      <div
        className="audio-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Audio Bible Studio Controls"
        data-testid="audio-studio-drawer"
      >
        <div className="audio-drawer-head">
          <div>
            <div className="chip-row" style={{ gap: 6, marginBottom: 4 }}>
              <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                <Headphones size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                Audio Bible Studio
              </span>
              {session.bookSlug && (
                <span className="pill-badge pill-badge--primary">
                  {session.bookName} {session.chapter}:{session.activeVerse}
                </span>
              )}
            </div>
            <h3 style={{ fontSize: 19, margin: 0 }}>Dramatized Narration & Music Mixer</h3>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close Audio Studio"
            onClick={() => setDrawerOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <div className="audio-drawer-body">
          {/* Quick Transport Strip */}
          {session.bookSlug && (
            <div className="audio-drawer-transport">
              <div className="audio-drawer-transport-row">
                <button
                  type="button"
                  className="btn secondary sm"
                  onClick={prevChapter}
                  aria-label="Previous chapter audio"
                >
                  <ChevronLeft size={14} /> Prev Ch.
                </button>
                <button
                  type="button"
                  className="btn primary"
                  onClick={togglePlayPause}
                  style={{ minWidth: 136 }}
                >
                  {isPlaying ? <Pause size={15} /> : <Play size={15} />}
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
                <button
                  type="button"
                  className="btn secondary sm"
                  onClick={nextChapter}
                  aria-label="Next chapter audio"
                >
                  Next Ch. <ChevronRight size={14} />
                </button>
              </div>

              {session.activeEngine === 'classic-kjv' && session.durationSec > 0 && (
                <div className="audio-scrubber-row">
                  <span className="mono">{formatClock(session.currentTimeSec)}</span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, Math.floor(session.durationSec))}
                    value={Math.floor(session.currentTimeSec)}
                    onChange={(e) => seekClassicSeconds(Number(e.target.value))}
                    aria-label="Seek chapter audio"
                    className="audio-range"
                  />
                  <span className="mono">{formatClock(session.durationSec)}</span>
                </div>
              )}
            </div>
          )}

          {/* 1. Narration Engine Toggle */}
          <section className="audio-section">
            <span className="eyebrow">1. Narration Engine</span>
            <div className="audio-engine-grid" role="radiogroup" aria-label="Narration engine">
              {ENGINE_OPTIONS.map((opt) => {
                const active = preferences.engine === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`audio-engine-card ${active ? 'active' : ''}`}
                    onClick={() => updatePreferences({ engine: opt.id })}
                  >
                    <div className="audio-engine-title">
                      {opt.id === 'ai-dramatized' ? (
                        <Sparkles size={14} />
                      ) : (
                        <Headphones size={14} />
                      )}
                      <span>{opt.label}</span>
                    </div>
                    <p className="audio-engine-hint">{opt.hint}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2A. AI Voice Cast Presets & Chapter Cast Roster */}
          {preferences.engine !== 'classic-kjv' ? (
            <section className="audio-section">
              <div className="audio-section-head">
                <span className="eyebrow">2. Reverent Study Bible Voice Cast</span>
                <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
                  Today: {ttsUsage.usedMinutes} / {ttsUsage.limitMinutes} min
                </span>
              </div>
              <div className="audio-preset-row">
                {VOICE_CAST_PRESETS.map((p) => {
                  const active = preferences.narratorPreset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`audio-preset-pill ${active ? 'active' : ''}`}
                      onClick={() => updatePreferences({ narratorPreset: p.id })}
                    >
                      <strong>{p.label}</strong>
                      <span>{p.tagline}</span>
                    </button>
                  );
                })}
              </div>

              {session.script && session.script.cast.length > 0 && preferences.engine === 'ai-dramatized' && (
                <div className="audio-cast-roster">
                  <span className="audio-cast-label">
                    <Users size={13} /> Cast in {session.bookName} {session.chapter}:
                  </span>
                  <div className="chip-row" style={{ gap: 6 }}>
                    {session.script.cast.map((member) => (
                      <span
                        key={`${member.speaker}-${member.role}`}
                        className={`audio-speaker-pill audio-speaker-pill--${member.role}`}
                      >
                        {member.speaker}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>
          ) : (
            /* 2B. Classic KJV Source & Optional Bible Brain Upgrade Slot */
            <section className="audio-section">
              <div className="audio-section-head">
                <span className="eyebrow">2. Classic Human KJV Source</span>
                <span className="pill-badge pill-badge--sage" style={{ fontSize: 11 }}>
                  {preferences.bibleBrainApiKey?.trim()
                    ? 'Bible Brain Studio'
                    : 'Public-Domain KJV (Zero Key)'}
                </span>
              </div>

              <div className="chip-row" style={{ gap: 8, marginTop: 8 }}>
                <button
                  type="button"
                  className={`chip ${!preferences.classicDramatized ? 'active' : ''}`}
                  onClick={() => updatePreferences({ classicDramatized: false })}
                >
                  Clean Voice (Best with our music)
                </button>
                <button
                  type="button"
                  className={`chip ${preferences.classicDramatized ? 'active' : ''}`}
                  onClick={() => updatePreferences({ classicDramatized: true })}
                >
                  Classic Dramatized Cast
                </button>
              </div>

              <div className="audio-bb-box">
                <div className="audio-bb-head">
                  <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                    <KeyRound size={12} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                    Optional Faith Comes By Hearing <strong>Bible Brain</strong> key unlocks exact
                    verse-level timestamps in Classic mode.
                  </span>
                  <button
                    type="button"
                    className="link-btn"
                    style={{ fontSize: 12 }}
                    onClick={() => setShowKeyInput((v) => !v)}
                  >
                    {showKeyInput ? 'Hide' : preferences.bibleBrainApiKey ? 'Edit key' : 'Add key'}
                  </button>
                </div>
                {showKeyInput && (
                  <div className="audio-bb-form">
                    <input
                      type="password"
                      className="input"
                      placeholder="Paste free Bible Brain v4 API key..."
                      value={bbKeyDraft}
                      onChange={(e) => setBbKeyDraft(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn sm primary"
                      onClick={() => {
                        updatePreferences({ bibleBrainApiKey: bbKeyDraft.trim() });
                        setShowKeyInput(false);
                        showToast(
                          bbKeyDraft.trim()
                            ? 'Bible Brain API key saved for Classic KJV mode.'
                            : 'Bible Brain API key cleared — using keyless Public-Domain KJV.',
                        );
                      }}
                    >
                      <Check size={13} /> Save
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* 3. Adaptive Music Score & Independent Mixer */}
          <section className="audio-section">
            <div className="audio-section-head">
              <span className="eyebrow">
                <Music size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                3. Adaptive Musical Score
              </span>
              <span style={{ fontSize: 12, color: 'var(--primary)' }}>
                Now: {activeMoodName}
              </span>
            </div>

            <div className="chip-row" style={{ gap: 6, marginTop: 8 }}>
              <button
                type="button"
                className={`chip ${preferences.musicMood === 'auto' ? 'active' : ''}`}
                onClick={() => updatePreferences({ musicMood: 'auto' })}
              >
                Auto (Book Matched)
              </button>
              {AUDIO_SCORE_BEDS.map((bed) => (
                <button
                  key={bed.id}
                  type="button"
                  className={`chip ${preferences.musicMood === bed.id ? 'active' : ''}`}
                  title={bed.description}
                  onClick={() => updatePreferences({ musicMood: bed.id as AudioMusicMood })}
                >
                  {bed.shortLabel}
                </button>
              ))}
              <button
                type="button"
                className={`chip ${preferences.musicMood === 'silence' ? 'active' : ''}`}
                onClick={() => updatePreferences({ musicMood: 'silence' })}
              >
                Silence
              </button>
            </div>

            <div className="audio-sliders-grid">
              <label className="audio-slider-row">
                <span className="audio-slider-label">
                  <Volume2 size={14} /> Voice
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(preferences.voiceVolume * 100)}
                  onChange={(e) => updatePreferences({ voiceVolume: Number(e.target.value) / 100 })}
                  className="audio-range"
                  aria-label="Voice volume"
                />
                <span className="mono audio-slider-val">
                  {Math.round(preferences.voiceVolume * 100)}%
                </span>
              </label>

              <label className="audio-slider-row">
                <span className="audio-slider-label">
                  <Music size={14} /> Music
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(preferences.musicVolume * 100)}
                  onChange={(e) => updatePreferences({ musicVolume: Number(e.target.value) / 100 })}
                  className="audio-range"
                  aria-label="Background music volume"
                />
                <span className="mono audio-slider-val">
                  {Math.round(preferences.musicVolume * 100)}%
                </span>
              </label>
            </div>
          </section>

          {/* 4. Speed, Sleep Timer & Study Flow Toggles */}
          <section className="audio-section">
            <span className="eyebrow">
              <SlidersHorizontal size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
              4. Speed, Sleep Timer & Reading Flow
            </span>

            <div className="audio-flow-group">
              <span className="audio-sub-label">Playback Speed</span>
              <div className="chip-row" style={{ gap: 6 }}>
                {SPEED_OPTIONS.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    className={`chip ${Math.abs(preferences.playbackRate - rate) < 0.01 ? 'active' : ''}`}
                    onClick={() => updatePreferences({ playbackRate: rate })}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>

            <div className="audio-flow-group">
              <span className="audio-sub-label">
                <Clock size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                Sleep Timer (4s smooth fade-out)
              </span>
              <div className="chip-row" style={{ gap: 6 }}>
                {SLEEP_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`chip ${session.sleepTimerPreset === opt.id ? 'active' : ''}`}
                    onClick={() => setSleepTimer(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="audio-toggles-row">
              <label className="audio-check">
                <input
                  type="checkbox"
                  checked={preferences.autoDuckMusic}
                  onChange={(e) => updatePreferences({ autoDuckMusic: e.target.checked })}
                />
                <span>Auto-duck music under speech</span>
              </label>
              <label className="audio-check">
                <input
                  type="checkbox"
                  checked={preferences.autoScrollVerse}
                  onChange={(e) => updatePreferences({ autoScrollVerse: e.target.checked })}
                />
                <span>Auto-scroll spoken verse</span>
              </label>
              <label className="audio-check">
                <input
                  type="checkbox"
                  checked={preferences.autoAdvanceChapter}
                  onChange={(e) => updatePreferences({ autoAdvanceChapter: e.target.checked })}
                />
                <span>Auto-advance to next chapter</span>
              </label>
            </div>
          </section>

          {/* 5. Offline Audio Cache Footer */}
          <section className="audio-cache-footer">
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>
              Offline voice cache: <strong>{cacheStats.count}</strong> clips (
              {formatBytes(cacheStats.totalBytes)}) · Shared scripts synced via Firestore
            </span>
            <div className="chip-row" style={{ gap: 8 }}>
              {ttsUsage.usedSeconds > 0 && (
                <button
                  type="button"
                  className="link-btn"
                  style={{ fontSize: 12 }}
                  onClick={() => {
                    resetDailyTtsUsage();
                    showToast('Daily AI audio counter reset.');
                  }}
                >
                  Reset counter
                </button>
              )}
              {cacheStats.count > 0 && (
                <button
                  type="button"
                  className="link-btn"
                  style={{ fontSize: 12 }}
                  onClick={() => {
                    void clearAllAudioBlobs().then(() => {
                      setCacheStats({ count: 0, totalBytes: 0 });
                      showToast('Cleared local offline audio cache.');
                    });
                  }}
                >
                  <Trash2 size={12} /> Clear cache
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
