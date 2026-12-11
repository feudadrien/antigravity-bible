import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Music,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DEVOTIONS } from '../data';
import { getPrayerPromptsForVerse } from '../data/readingPlans';
import type { AudioScoreMood } from '../data/types';
import { useStore } from '../state/store';

type AmbientBedChoice = AudioScoreMood | 'silence';

const PRESET_MINUTES = [5, 10, 15, 30] as const;

const AMBIENT_BEDS: { id: AmbientBedChoice; label: string }[] = [
  { id: 'sanctuary-strings', label: 'Sanctuary Strings' },
  { id: 'psalms-harp', label: 'Harp & Strings' },
  { id: 'epistles-piano', label: 'Quiet Piano' },
  { id: 'gospels-levantine', label: 'Levantine Oud' },
  { id: 'prophecy-cinematic', label: 'Prophecy Swell' },
  { id: 'silence', label: 'Silence' },
];

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const GuidedPrayerStudio: React.FC = () => {
  const { state, completePrayerSession, showToast } = useStore();
  const reflectionId = useId();
  const volumeId = useId();

  const [presetMinutes, setPresetMinutes] = useState<number>(10);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(10 * 60);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [timerCompleted, setTimerCompleted] = useState<boolean>(false);
  const [selectedBed, setSelectedBed] = useState<AmbientBedChoice>('sanctuary-strings');
  const [volume, setVolume] = useState<number>(0.35);
  const [reflection, setReflection] = useState<string>('');
  const [announcement, setAnnouncement] = useState<string>('');

  const startedAmbientRef = useRef<boolean>(false);
  const mixerModRef = useRef<typeof import('../services/audioMixer') | null>(null);

  const loadMixer = async () => {
    if (mixerModRef.current) return mixerModRef.current;
    const mod = await import('../services/audioMixer');
    mixerModRef.current = mod;
    return mod;
  };

  // Pick scripture anchor: first saved memory verse if available, otherwise Today's Word
  const activeScripture = useMemo(() => {
    if (state.memoryVerses.length > 0) {
      const card = state.memoryVerses[0];
      return {
        ref: card.ref,
        text: card.text,
        sourceLabel: 'From Your Memory Deck',
      };
    }
    const dow = new Date().getDay();
    const dev = DEVOTIONS.find((d) => d.dayIndex === dow) || DEVOTIONS[0];
    return {
      ref: dev.scriptureRef,
      text: dev.verseText,
      sourceLabel: "Today's Word · KJV",
    };
  }, [state.memoryVerses]);

  const prompts = useMemo(
    () => getPrayerPromptsForVerse(activeScripture.ref, activeScripture.text),
    [activeScripture.ref, activeScripture.text],
  );

  // Countdown tick
  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setIsRunning(false);
          setTimerCompleted(true);
          setAnnouncement('Prayer timer completed. Fading ambient score out.');
          if (startedAmbientRef.current) {
            void loadMixer()
              .then((mod) => {
                mod.audioMixer.stopMusicBed(4);
                startedAmbientRef.current = false;
              })
              .catch(() => {
                // ignore
              });
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRunning]);

  // Clean up ambient audio on unmount
  useEffect(() => {
    return () => {
      if (startedAmbientRef.current && mixerModRef.current) {
        mixerModRef.current.audioMixer.stopMusicBed(0.8);
        startedAmbientRef.current = false;
      }
    };
  }, []);

  const applyAmbientBed = async (bed: AmbientBedChoice, vol: number) => {
    try {
      const mod = await loadMixer();
      mod.audioMixer.setMusicVolume(vol);
      if (bed === 'silence' || vol <= 0.001) {
        mod.audioMixer.stopMusicBed(0.8);
        startedAmbientRef.current = false;
      } else {
        startedAmbientRef.current = true;
        await mod.audioMixer.startMusicBed(bed);
      }
    } catch {
      // AudioContext unavailable in headless/test environment
    }
  };

  const handleSelectPreset = (minutes: number) => {
    setPresetMinutes(minutes);
    setRemainingSeconds(minutes * 60);
    setIsRunning(false);
    setTimerCompleted(false);
    setAnnouncement(`Prayer timer set to ${minutes} minutes.`);
  };

  const handleTogglePlayPause = () => {
    if (isRunning) {
      setIsRunning(false);
      setAnnouncement('Prayer timer paused.');
      if (startedAmbientRef.current) {
        void loadMixer()
          .then((mod) => {
            mod.audioMixer.stopMusicBed(0.8);
            startedAmbientRef.current = false;
          })
          .catch(() => {
            // ignore
          });
      }
      return;
    }

    if (remainingSeconds <= 0) {
      setRemainingSeconds(presetMinutes * 60);
    }
    setTimerCompleted(false);
    setIsRunning(true);
    setAnnouncement(`Prayer timer started for ${presetMinutes} minutes.`);
    if (selectedBed !== 'silence') {
      void applyAmbientBed(selectedBed, volume);
    }
  };

  const handleReset = () => {
    setIsRunning(false);
    setTimerCompleted(false);
    setRemainingSeconds(presetMinutes * 60);
    setAnnouncement(`Prayer timer reset to ${presetMinutes} minutes.`);
    if (startedAmbientRef.current) {
      void loadMixer()
        .then((mod) => {
          mod.audioMixer.stopMusicBed(0.8);
          startedAmbientRef.current = false;
        })
        .catch(() => {
          // ignore
        });
    }
  };

  const handleSelectBed = (bed: AmbientBedChoice) => {
    setSelectedBed(bed);
    void applyAmbientBed(bed, volume);
    const label = AMBIENT_BEDS.find((b) => b.id === bed)?.label ?? bed;
    setAnnouncement(`Ambient score set to ${label}.`);
  };

  const handleVolumeChange = (nextPct: number) => {
    const nextVol = Math.max(0, Math.min(1, nextPct / 100));
    setVolume(nextVol);
    if (mixerModRef.current) {
      mixerModRef.current.audioMixer.setMusicVolume(nextVol);
    }
  };

  const handleCompleteSession = () => {
    const elapsedMinutes = Math.max(
      1,
      Math.round((presetMinutes * 60 - remainingSeconds) / 60) || presetMinutes,
    );
    completePrayerSession(elapsedMinutes, activeScripture.ref, reflection);
    setIsRunning(false);
    setTimerCompleted(false);
    setRemainingSeconds(presetMinutes * 60);
    setReflection('');
    if (startedAmbientRef.current && mixerModRef.current) {
      mixerModRef.current.audioMixer.stopMusicBed(1.5);
      startedAmbientRef.current = false;
    }
    showToast(
      reflection.trim()
        ? 'Prayer session & reflection saved to Journal (+10 pts)'
        : 'Prayer session completed (+10 pts)',
    );
    setAnnouncement('Prayer session completed and saved. Awarded 10 points.');
  };

  // Circular SVG ring math
  const totalSeconds = presetMinutes * 60;
  const progressRatio = totalSeconds > 0 ? (totalSeconds - remainingSeconds) / totalSeconds : 0;
  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.max(0, Math.min(1, progressRatio)));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <section
        className="card prayer-studio-card"
        aria-label="Guided Prayer Studio"
        data-testid="prayer-studio-card"
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 18,
          }}
        >
          <div>
            <span className="eyebrow" style={{ color: 'var(--gold)' }}>
              GUIDED PRAYER STUDIO
            </span>
            <h2 style={{ fontSize: 24, marginTop: 4 }}>Quiet Time with the Word</h2>
          </div>
          <span className="pill-badge" data-testid="prayer-sessions-badge">
            {state.prayerSessionsCount}{' '}
            {state.prayerSessionsCount === 1 ? 'session' : 'sessions'} logged
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: 24,
            alignItems: 'start',
          }}
        >
          {/* Left column: Circular timer + presets + ambient score */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
            <div className="prayer-ring-wrap" style={{ position: 'relative', width: 200, height: 200 }}>
              <svg
                className="prayer-ring-svg"
                viewBox="0 0 200 200"
                width="200"
                height="200"
                role="img"
                aria-label={`Prayer countdown timer: ${formatCountdown(remainingSeconds)} remaining`}
              >
                <circle
                  cx="100"
                  cy="100"
                  r={radius}
                  fill="none"
                  stroke="var(--line)"
                  strokeWidth="8"
                />
                <circle
                  cx="100"
                  cy="100"
                  r={radius}
                  fill="none"
                  stroke="var(--primary)"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  transform="rotate(-90 100 100)"
                  style={{ transition: 'stroke-dashoffset 0.5s ease' }}
                />
              </svg>
              <div
                className="prayer-ring-time"
                data-testid="prayer-timer-display"
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <span className="mono" style={{ fontSize: 32, fontWeight: 700 }}>
                  {formatCountdown(remainingSeconds)}
                </span>
                <span style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                  {timerCompleted ? 'Amen · Complete' : isRunning ? 'Praying...' : `${presetMinutes} min`}
                </span>
              </div>
            </div>

            {/* Duration Presets */}
            <div
              className="chip-row"
              role="group"
              aria-label="Prayer duration presets"
              style={{ justifyContent: 'center', gap: 8 }}
            >
              {PRESET_MINUTES.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`btn sm ${presetMinutes === m ? '' : 'secondary'}`}
                  style={{ minHeight: 44, minWidth: 52, justifyContent: 'center' }}
                  aria-pressed={presetMinutes === m}
                  data-testid={`prayer-preset-${m}m`}
                  onClick={() => handleSelectPreset(m)}
                >
                  {m}m
                </button>
              ))}
            </div>

            {/* Play / Pause / Reset */}
            <div className="chip-row" style={{ justifyContent: 'center', gap: 10 }}>
              <button
                type="button"
                className="btn"
                style={{ minHeight: 44 }}
                data-testid="prayer-start-pause-btn"
                onClick={handleTogglePlayPause}
              >
                {isRunning ? (
                  <>
                    <Pause size={15} aria-hidden="true" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play size={15} fill="currentColor" aria-hidden="true" />
                    <span>Start Prayer</span>
                  </>
                )}
              </button>
              <button
                type="button"
                className="btn secondary"
                style={{ minHeight: 44 }}
                data-testid="prayer-reset-btn"
                onClick={handleReset}
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>

            {/* Ambient Instrumental Score Controls */}
            <div
              style={{
                width: '100%',
                padding: 14,
                borderRadius: 'var(--radius-md)',
                background: 'var(--surface-elevated)',
                border: '1px solid var(--line)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  marginBottom: 10,
                }}
              >
                <Music size={14} style={{ color: 'var(--gold)' }} aria-hidden="true" />
                <h3 style={{ fontSize: 14, margin: 0 }}>Ambient Instrumental Score</h3>
              </div>

              <div
                className="chip-row"
                role="group"
                aria-label="Ambient instrumental score bed"
                style={{ gap: 6, marginBottom: 12 }}
              >
                {AMBIENT_BEDS.map((bed) => (
                  <button
                    key={bed.id}
                    type="button"
                    className={`btn sm ${selectedBed === bed.id ? '' : 'secondary'}`}
                    style={{ minHeight: 40, fontSize: 12.5 }}
                    aria-pressed={selectedBed === bed.id}
                    data-testid={`prayer-bed-${bed.id}`}
                    onClick={() => handleSelectBed(bed.id)}
                  >
                    {bed.label}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <label
                  htmlFor={volumeId}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12.5,
                    color: 'var(--muted)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {selectedBed === 'silence' || volume <= 0.01 ? (
                    <VolumeX size={14} aria-hidden="true" />
                  ) : (
                    <Volume2 size={14} aria-hidden="true" />
                  )}
                  <span>Score Volume</span>
                </label>
                <input
                  id={volumeId}
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(volume * 100)}
                  aria-valuetext={`${Math.round(volume * 100)}%`}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  style={{ flex: 1 }}
                />
                <span className="mono" style={{ fontSize: 12, color: 'var(--muted)', minWidth: 36 }}>
                  {Math.round(volume * 100)}%
                </span>
              </div>
            </div>
          </div>

          {/* Right column: Scripture focus, 3 grounded prompts, reflection & save */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div
              style={{
                padding: 16,
                borderRadius: 'var(--radius-md)',
                background: 'var(--surface-elevated)',
                border: '1px solid var(--line)',
                borderLeft: '3px solid var(--gold)',
              }}
            >
              <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                {activeScripture.sourceLabel} · {activeScripture.ref}
              </span>
              <blockquote
                style={{
                  fontFamily: 'var(--serif)',
                  fontSize: 16.5,
                  lineHeight: 1.65,
                  margin: '8px 0 0',
                }}
              >
                &ldquo;{activeScripture.text}&rdquo;
              </blockquote>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h3 style={{ fontSize: 16, margin: 0 }}>Prayer Focus Prompts</h3>
              {prompts.map((item, idx) => (
                <div key={idx} className="prayer-prompt-item">
                  <div
                    className="mono"
                    style={{
                      fontSize: 11.5,
                      color: 'var(--primary)',
                      fontWeight: 600,
                      marginBottom: 4,
                    }}
                  >
                    {idx + 1}. {item.title}
                  </div>
                  <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.55 }}>
                    {item.prompt}
                  </p>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label htmlFor={reflectionId} style={{ fontSize: 13.5, fontWeight: 600 }}>
                Prayer Reflection (Optional — saves to Study Journal)
              </label>
              <textarea
                id={reflectionId}
                aria-label="Prayer reflection"
                rows={3}
                value={reflection}
                onChange={(e) => setReflection(e.target.value)}
                placeholder="Write a brief prayer, burden, or promise the Lord highlighted..."
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--line-control)',
                  background: 'var(--surface)',
                  color: 'var(--ink)',
                  fontFamily: 'var(--sans)',
                  fontSize: 14,
                  resize: 'vertical',
                }}
              />
              <div>
                <button
                  type="button"
                  className="btn"
                  style={{ minHeight: 44 }}
                  data-testid="prayer-complete-btn"
                  onClick={handleCompleteSession}
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  <span>Complete &amp; Save to Journal (+10 pts)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
