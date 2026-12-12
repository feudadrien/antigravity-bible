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
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { formatSeconds } from '../data';
import type {
  AudioMusicMood,
  AudioReaderEngine,
  AudioSleepTimerPreset,
} from '../data/types';
import { useModalDialog } from '../hooks/useModalDialog';
import { useRovingGroup } from '../hooks/useRovingGroup';
import { AUDIO_SCORE_BEDS, getScoreBedMeta } from '../services/audioMixer';
import {
  getDailyTtsUsage,
  resetDailyTtsUsage,
  VOICE_CAST_PRESETS,
} from '../services/bibleAudioTts';
import { getLocalBibleBrainKey, setLocalBibleBrainKey } from '../services/classicKjvAudio';
import { useAudioClock, useAudioReader } from '../state/AudioReaderContext';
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

export const AudioStudioDrawer: React.FC = () => {
  const {
    session,
    preferences,
    togglePlayPause,
    skipTurn,
    jumpToSpokenSection,
    nextChapter,
    prevChapter,
    seekClassicSeconds,
    setSleepTimer,
    setDrawerOpen,
    updatePreferences,
  } = useAudioReader();
  const clock = useAudioClock();
  const { showToast } = useStore();

  const isSpokenPassage = session.sourceKind === 'spoken-passage';
  const visibleEngineOptions = isSpokenPassage
    ? [
        {
          id: 'ai-dramatized' as AudioReaderEngine,
          label: 'AI Cast',
          hint: 'Multi-voice studio cast (Scripture, teacher quotes & narrator)',
        },
        {
          id: 'ai-narrator' as AudioReaderEngine,
          label: 'Single Narrator',
          hint: 'Single expressive studio narrator voice for calm listening',
        },
      ]
    : ENGINE_OPTIONS;

  const dialogRef = useModalDialog(session.drawerOpen, () => setDrawerOpen(false));
  const engineRoving = useRovingGroup<HTMLDivElement>({
    orientation: 'horizontal',
    onFocusIndex: (idx) => {
      const opt = visibleEngineOptions[idx];
      if (opt) updatePreferences({ engine: opt.id });
    },
  });

  const [cacheStats, setCacheStats] = useState<{ count: number; totalBytes: number }>({
    count: 0,
    totalBytes: 0,
  });
  const [ttsUsage, setTtsUsage] = useState(() => getDailyTtsUsage());
  const [storedBbKey, setStoredBbKey] = useState<string>(
    () => getLocalBibleBrainKey() || preferences.bibleBrainApiKey?.trim() || '',
  );
  const [bbKeyDraft, setBbKeyDraft] = useState<string>(
    () => getLocalBibleBrainKey() || preferences.bibleBrainApiKey?.trim() || '',
  );
  const [showKeyInput, setShowKeyInput] = useState(false);

  useEffect(() => {
    if (!session.drawerOpen) return;
    void getAudioCacheStats().then(setCacheStats);
    setTtsUsage(getDailyTtsUsage());
    const currentKey = getLocalBibleBrainKey() || preferences.bibleBrainApiKey?.trim() || '';
    setStoredBbKey(currentKey);
    setBbKeyDraft(currentKey);
  }, [session.drawerOpen, preferences.bibleBrainApiKey]);

  if (!session.drawerOpen) return null;

  const isPlaying = session.status === 'playing';
  const activeMoodName =
    session.activeMusicMood === 'silence'
      ? 'Silence'
      : getScoreBedMeta(session.activeMusicMood).label;
  const voicePct = Math.round(preferences.voiceVolume * 100);
  const musicPct = Math.round(preferences.musicVolume * 100);
  const isClassicEngine = !isSpokenPassage && session.activeEngine === 'classic-kjv';
  const effectiveEnginePref: AudioReaderEngine =
    isSpokenPassage && preferences.engine === 'classic-kjv' ? 'ai-dramatized' : preferences.engine;

  const jumpAdjacentSpokenSection = (delta: -1 | 1) => {
    const turns = session.script?.turns || [];
    if (turns.length === 0) {
      skipTurn(delta);
      return;
    }
    const sectionOrder: string[] = [];
    for (const t of turns) {
      if (t.sectionKey && sectionOrder[sectionOrder.length - 1] !== t.sectionKey) {
        sectionOrder.push(t.sectionKey);
      }
    }
    if (sectionOrder.length <= 1 || !session.activeSectionKey) {
      skipTurn(delta);
      return;
    }
    const curSecIdx = sectionOrder.indexOf(session.activeSectionKey);
    if (curSecIdx < 0) {
      skipTurn(delta);
      return;
    }
    const nextSecIdx = Math.max(0, Math.min(sectionOrder.length - 1, curSecIdx + delta));
    if (nextSecIdx === curSecIdx) {
      skipTurn(delta);
      return;
    }
    jumpToSpokenSection(sectionOrder[nextSecIdx]);
  };

  return (
    <div
      className="modal-backdrop audio-drawer-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) setDrawerOpen(false);
      }}
    >
      <div
        ref={dialogRef}
        className="audio-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="audio-studio-drawer-title"
        data-testid="audio-studio-drawer"
      >
        <div className="audio-drawer-head">
          <div>
            <div className="chip-row" style={{ gap: 6, marginBottom: 4 }}>
              <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                <Headphones size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} aria-hidden="true" />
                {isSpokenPassage ? 'Audio Studio' : 'Audio Bible Studio'}
              </span>
              {isSpokenPassage && session.passageTitle ? (
                <span className="pill-badge pill-badge--primary">{session.passageTitle}</span>
              ) : session.bookSlug ? (
                <span className="pill-badge pill-badge--primary">
                  {session.bookName} {session.chapter}:{session.activeVerse}
                </span>
              ) : null}
            </div>
            <h2 id="audio-studio-drawer-title" style={{ fontSize: 19, margin: 0 }}>
              Dramatized Narration &amp; Music Mixer
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close Audio Studio"
            onClick={() => setDrawerOpen(false)}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="audio-drawer-body">
          {/* Quick Transport Strip */}
          {(session.bookSlug || session.passageId) && (
            <div className="audio-drawer-transport">
              <div className="audio-drawer-transport-row">
                {isSpokenPassage ? (
                  <button
                    type="button"
                    className="btn secondary sm audio-transport-prev"
                    onClick={() => jumpAdjacentSpokenSection(-1)}
                    aria-label="Previous section"
                  >
                    <ChevronLeft size={14} aria-hidden="true" /> Prev
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn secondary sm audio-transport-prev"
                    onClick={prevChapter}
                    aria-label="Previous chapter audio"
                  >
                    <ChevronLeft size={14} aria-hidden="true" /> Prev Ch.
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn audio-transport-skip audio-transport-skip--back"
                  onClick={() => skipTurn(-1)}
                  aria-label={isClassicEngine ? 'Back 15 seconds' : 'Previous turn'}
                  title={isClassicEngine ? 'Back 15s' : isSpokenPassage ? 'Previous turn' : 'Previous verse turn'}
                >
                  <SkipBack size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="btn primary audio-transport-play"
                  onClick={togglePlayPause}
                >
                  {isPlaying ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
                <button
                  type="button"
                  className="icon-btn audio-transport-skip audio-transport-skip--fwd"
                  onClick={() => skipTurn(1)}
                  aria-label={isClassicEngine ? 'Forward 15 seconds' : 'Next turn'}
                  title={isClassicEngine ? 'Forward 15s' : isSpokenPassage ? 'Next turn' : 'Next verse turn'}
                >
                  <SkipForward size={15} aria-hidden="true" />
                </button>
                {isSpokenPassage ? (
                  <button
                    type="button"
                    className="btn secondary sm audio-transport-next"
                    onClick={() => jumpAdjacentSpokenSection(1)}
                    aria-label="Next section"
                  >
                    Next <ChevronRight size={14} aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn secondary sm audio-transport-next"
                    onClick={nextChapter}
                    aria-label="Next chapter audio"
                  >
                    Next Ch. <ChevronRight size={14} aria-hidden="true" />
                  </button>
                )}
              </div>

              {isClassicEngine && clock.durationSec > 0 && (
                <div className="audio-scrubber-row">
                  <span className="mono">{formatSeconds(clock.currentTimeSec)}</span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, Math.floor(clock.durationSec))}
                    value={Math.floor(clock.currentTimeSec)}
                    onChange={(e) => seekClassicSeconds(Number(e.target.value))}
                    aria-label="Seek chapter audio"
                    aria-valuetext={`${formatSeconds(clock.currentTimeSec)} of ${formatSeconds(clock.durationSec)}`}
                    className="audio-range"
                  />
                  <span className="mono">{formatSeconds(clock.durationSec)}</span>
                </div>
              )}
            </div>
          )}

          {/* 1. Narration Engine Toggle */}
          <section className="audio-section">
            <span className="eyebrow">1. Narration Engine</span>
            <div
              ref={engineRoving.groupRef}
              onKeyDown={engineRoving.onKeyDown}
              className="audio-engine-grid"
              role="radiogroup"
              aria-label="Narration engine"
            >
              {visibleEngineOptions.map((opt) => {
                const active = effectiveEnginePref === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    tabIndex={active ? 0 : -1}
                    className={`audio-engine-card ${active ? 'active' : ''}`}
                    onClick={() => updatePreferences({ engine: opt.id })}
                  >
                    <div className="audio-engine-title">
                      {opt.id === 'ai-dramatized' ? (
                        <Sparkles size={14} aria-hidden="true" />
                      ) : (
                        <Headphones size={14} aria-hidden="true" />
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
          {isSpokenPassage || preferences.engine !== 'classic-kjv' ? (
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
                      aria-pressed={active}
                      onClick={() => updatePreferences({ narratorPreset: p.id })}
                    >
                      <strong>{p.label}</strong>
                      <span>{p.tagline}</span>
                    </button>
                  );
                })}
              </div>

              {session.script &&
                session.script.cast.length > 0 &&
                effectiveEnginePref === 'ai-dramatized' && (
                  <div className="audio-cast-roster">
                    <span className="audio-cast-label">
                      <Users size={13} aria-hidden="true" />{' '}
                      {isSpokenPassage
                        ? `Voices in ${session.passageTitle}:`
                        : `Cast in ${session.bookName} ${session.chapter}:`}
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
                <span className="pill-badge pill-badge--primary" style={{ fontSize: 11 }}>
                  {storedBbKey ? 'Bible Brain Studio' : 'Public-Domain KJV (Zero Key)'}
                </span>
              </div>

              <div className="chip-row" style={{ gap: 8, marginTop: 8 }}>
                <button
                  type="button"
                  className={`chip ${!preferences.classicDramatized ? 'active' : ''}`}
                  aria-pressed={!preferences.classicDramatized}
                  onClick={() => updatePreferences({ classicDramatized: false })}
                >
                  Clean Voice (Best with our music)
                </button>
                <button
                  type="button"
                  className={`chip ${preferences.classicDramatized ? 'active' : ''}`}
                  aria-pressed={preferences.classicDramatized}
                  onClick={() => updatePreferences({ classicDramatized: true })}
                >
                  Classic Dramatized Cast
                </button>
              </div>

              <div className="audio-bb-box">
                <div className="audio-bb-head">
                  <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                    <KeyRound size={12} style={{ verticalAlign: '-2px', marginRight: 5 }} aria-hidden="true" />
                    Optional Faith Comes By Hearing <strong>Bible Brain</strong> key unlocks exact
                    verse-level timestamps in Classic mode.
                  </span>
                  <button
                    type="button"
                    className="link-btn"
                    style={{ fontSize: 12 }}
                    aria-expanded={showKeyInput}
                    onClick={() => setShowKeyInput((v) => !v)}
                  >
                    {showKeyInput ? 'Hide' : storedBbKey ? 'Edit key' : 'Add key'}
                  </button>
                </div>
                {showKeyInput && (
                  <div className="audio-bb-form">
                    <input
                      type="password"
                      className="input"
                      aria-label="Bible Brain API key"
                      autoComplete="off"
                      placeholder="Paste free Bible Brain v4 API key..."
                      value={bbKeyDraft}
                      onChange={(e) => setBbKeyDraft(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn sm primary"
                      onClick={() => {
                        const trimmed = bbKeyDraft.trim();
                        setLocalBibleBrainKey(trimmed);
                        setStoredBbKey(trimmed);
                        if (preferences.bibleBrainApiKey) {
                          updatePreferences({ bibleBrainApiKey: '' });
                        }
                        setShowKeyInput(false);
                        showToast(
                          trimmed
                            ? 'Bible Brain API key saved for Classic KJV mode.'
                            : 'Bible Brain API key cleared — using keyless Public-Domain KJV.',
                        );
                      }}
                    >
                      <Check size={13} aria-hidden="true" /> Save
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
                <Music size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} aria-hidden="true" />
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
                aria-pressed={preferences.musicMood === 'auto'}
                onClick={() => updatePreferences({ musicMood: 'auto' })}
              >
                Auto (Book Matched)
              </button>
              {AUDIO_SCORE_BEDS.map((bed) => (
                <button
                  key={bed.id}
                  type="button"
                  className={`chip ${preferences.musicMood === bed.id ? 'active' : ''}`}
                  aria-pressed={preferences.musicMood === bed.id}
                  title={bed.description}
                  onClick={() => updatePreferences({ musicMood: bed.id as AudioMusicMood })}
                >
                  {bed.shortLabel}
                </button>
              ))}
              <button
                type="button"
                className={`chip ${preferences.musicMood === 'silence' ? 'active' : ''}`}
                aria-pressed={preferences.musicMood === 'silence'}
                onClick={() => updatePreferences({ musicMood: 'silence' })}
              >
                Silence
              </button>
            </div>

            <div className="audio-sliders-grid">
              <label className="audio-slider-row">
                <span className="audio-slider-label">
                  <Volume2 size={14} aria-hidden="true" /> Voice
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={voicePct}
                  onChange={(e) => updatePreferences({ voiceVolume: Number(e.target.value) / 100 })}
                  className="audio-range"
                  aria-label="Voice volume"
                  aria-valuetext={`${voicePct}%`}
                />
                <span className="mono audio-slider-val">{voicePct}%</span>
              </label>

              <label className="audio-slider-row">
                <span className="audio-slider-label">
                  <Music size={14} aria-hidden="true" /> Music
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={musicPct}
                  onChange={(e) => updatePreferences({ musicVolume: Number(e.target.value) / 100 })}
                  className="audio-range"
                  aria-label="Background music volume"
                  aria-valuetext={`${musicPct}%`}
                />
                <span className="mono audio-slider-val">{musicPct}%</span>
              </label>
            </div>
          </section>

          {/* 4. Speed, Sleep Timer & Study Flow Toggles */}
          <section className="audio-section">
            <span className="eyebrow">
              <SlidersHorizontal size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} aria-hidden="true" />
              4. Speed, Sleep Timer &amp; Reading Flow
            </span>

            <div className="audio-flow-group">
              <span className="audio-sub-label">Playback Speed</span>
              <div className="chip-row" style={{ gap: 6 }}>
                {SPEED_OPTIONS.map((rate) => {
                  const active = Math.abs(preferences.playbackRate - rate) < 0.01;
                  return (
                    <button
                      key={rate}
                      type="button"
                      className={`chip ${active ? 'active' : ''}`}
                      aria-pressed={active}
                      onClick={() => updatePreferences({ playbackRate: rate })}
                    >
                      {rate}x
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="audio-flow-group">
              <span className="audio-sub-label">
                <Clock size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} aria-hidden="true" />
                Sleep Timer (4s smooth fade-out)
              </span>
              <div className="chip-row" style={{ gap: 6 }}>
                {SLEEP_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`chip ${session.sleepTimerPreset === opt.id ? 'active' : ''}`}
                    aria-pressed={session.sleepTimerPreset === opt.id}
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
                    setTtsUsage(getDailyTtsUsage());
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
                  <Trash2 size={12} aria-hidden="true" /> Clear cache
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
