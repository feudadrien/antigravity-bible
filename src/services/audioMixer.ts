import type { AudioMusicMood, AudioScoreMood } from '../data/types';

export interface AudioScoreBedMeta {
  id: AudioScoreMood;
  label: string;
  shortLabel: string;
  description: string;
  assetUrl: string;
}

export const AUDIO_SCORE_BEDS: AudioScoreBedMeta[] = [
  {
    id: 'psalms-harp',
    label: 'Harp & Warm Strings',
    shortLabel: 'Harp & Strings',
    description: 'Flowing acoustic harp arpeggios and gentle cello warmth for Psalms & poetry.',
    assetUrl: '/assets/audio/scores/psalms-harp.mp3',
  },
  {
    id: 'gospels-levantine',
    label: 'Levantine Oud & Flute',
    shortLabel: 'Levantine Oud',
    description: 'Warm plucked acoustic strings and airy wooden flute for Gospels & narrative.',
    assetUrl: '/assets/audio/scores/gospels-levantine.mp3',
  },
  {
    id: 'prophecy-cinematic',
    label: 'Cinematic Prophecy',
    shortLabel: 'Prophecy Swell',
    description: 'Deep reverent orchestral swells and subtle pulse for Prophecy, Kings & Revelation.',
    assetUrl: '/assets/audio/scores/prophecy-cinematic.mp3',
  },
  {
    id: 'epistles-piano',
    label: 'Quiet Felt Piano',
    shortLabel: 'Quiet Piano',
    description: 'Calm, meditative felt piano voicings and warm harmonic pad for Epistles & study.',
    assetUrl: '/assets/audio/scores/epistles-piano.mp3',
  },
  {
    id: 'sanctuary-strings',
    label: 'Sanctuary Strings',
    shortLabel: 'Sanctuary Strings',
    description: 'Reverent chamber string ensemble for Covenant, Law, Tabernacle & Hebrews.',
    assetUrl: '/assets/audio/scores/sanctuary-strings.mp3',
  },
];

const SCORE_BY_ID = new Map<AudioScoreMood, AudioScoreBedMeta>(
  AUDIO_SCORE_BEDS.map((b) => [b.id, b]),
);

export function getScoreBedMeta(mood: AudioScoreMood): AudioScoreBedMeta {
  return SCORE_BY_ID.get(mood) || AUDIO_SCORE_BEDS[0];
}

const PSALMS_POETRY_BOOKS = new Set([
  'psalms',
  'proverbs',
  'song-of-solomon',
  'lamentations',
  'job',
]);

const PROPHECY_BATTLE_BOOKS = new Set([
  'joshua',
  'judges',
  '1-kings',
  '2-kings',
  'isaiah',
  'jeremiah',
  'ezekiel',
  'daniel',
  'hosea',
  'joel',
  'amos',
  'obadiah',
  'jonah',
  'micah',
  'nahum',
  'habakkuk',
  'zephaniah',
  'haggai',
  'zechariah',
  'malachi',
  'revelation',
]);

const SANCTUARY_LAW_BOOKS = new Set([
  'exodus',
  'leviticus',
  'numbers',
  'deuteronomy',
  '1-chronicles',
  '2-chronicles',
  'ezra',
  'nehemiah',
  'hebrews',
]);

const EPISTLE_WISDOM_BOOKS = new Set([
  'ecclesiastes',
  'romans',
  '1-corinthians',
  '2-corinthians',
  'galatians',
  'ephesians',
  'philippians',
  'colossians',
  '1-thessalonians',
  '2-thessalonians',
  '1-timothy',
  '2-timothy',
  'titus',
  'philemon',
  'james',
  '1-peter',
  '2-peter',
  '1-john',
  '2-john',
  '3-john',
  'jude',
]);

/**
 * Maps any of the 66 Bible books (with selective dramatic chapter overrides) to the best-fitting
 * offline instrumental score mood.
 */
export function resolveDefaultMusicMoodForChapter(
  bookSlug: string,
  chapter = 1,
): AudioScoreMood {
  const slug = bookSlug.toLowerCase().trim();
  // Notable dramatic/poetic chapter overrides
  if (slug === 'genesis' && (chapter === 1 || chapter === 2 || chapter === 22)) {
    return 'sanctuary-strings';
  }
  if (slug === 'exodus' && (chapter === 14 || chapter === 15 || chapter === 19)) {
    return 'prophecy-cinematic';
  }
  if (slug === '1-samuel' && chapter === 17) {
    return 'prophecy-cinematic';
  }
  if (slug === 'john' && (chapter === 1 || chapter === 17)) {
    return 'sanctuary-strings';
  }
  if (slug === '1-corinthians' && chapter === 13) {
    return 'psalms-harp';
  }
  if (slug === 'romans' && chapter === 8) {
    return 'sanctuary-strings';
  }
  if (slug === 'isaiah' && (chapter === 40 || chapter === 53)) {
    return 'sanctuary-strings';
  }
  if (PSALMS_POETRY_BOOKS.has(slug)) return 'psalms-harp';
  if (PROPHECY_BATTLE_BOOKS.has(slug)) return 'prophecy-cinematic';
  if (SANCTUARY_LAW_BOOKS.has(slug)) return 'sanctuary-strings';
  if (EPISTLE_WISDOM_BOOKS.has(slug)) return 'epistles-piano';
  return 'gospels-levantine';
}

export function resolveEffectiveMusicMood(
  preference: AudioMusicMood,
  bookSlug: string,
  chapter: number,
  scriptRecommended?: AudioScoreMood,
  classicDramatized?: boolean,
): AudioScoreMood | 'silence' {
  if (preference === 'silence') return 'silence';
  if (preference === 'auto' && classicDramatized) return 'silence';
  if (preference !== 'auto') return preference;
  if (scriptRecommended && SCORE_BY_ID.has(scriptRecommended)) return scriptRecommended;
  return resolveDefaultMusicMoodForChapter(bookSlug, chapter);
}

const MAX_CACHED_SCORE_MOODS = 2;

/**
 * Web Audio API Studio Mixer:
 * - Independent Voice & Music GainNodes
 * - Smooth 1.2s equal-power crossfade when changing instrumental score beds
 * - Real-time Auto-Ducking (dips music to 55% while voice is actively speaking, swells on pauses)
 * - Gentle voice presence shelf EQ + soft compressor for clarity on phone speakers
 * - Seamless buffer playback for AI TTS turns + MediaElement playback for Classic KJV MP3s
 */
export class BibleAudioStudioMixer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private voiceEq: BiquadFilterNode | null = null;
  private voiceComp: DynamicsCompressorNode | null = null;
  private musicMasterGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;

  private activeMusicMood: AudioScoreMood | 'silence' = 'silence';
  private activeMusicSource: AudioBufferSourceNode | null = null;
  private activeMusicBedGain: GainNode | null = null;
  private scoreBufferCache = new Map<AudioScoreMood, AudioBuffer>();
  private scoreFetchInflight = new Map<AudioScoreMood, Promise<AudioBuffer | null>>();

  private activeVoiceBufferSource: AudioBufferSourceNode | null = null;
  private voiceVolume = 1;
  private musicVolume = 0.32;
  private autoDuckEnabled = true;
  private isSpeakingNow = false;
  private musicPlaying = false;
  private musicReqId = 0;
  private fadeTimer: number | null = null;

  private mediaElementNodes = new WeakMap<HTMLAudioElement, MediaElementAudioSourceNode>();

  private clearFadeTimer(): void {
    if (this.fadeTimer != null) {
      window.clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  private async resumeContextIfNeeded(ctx: AudioContext): Promise<void> {
    const state = ctx.state as AudioContextState | 'interrupted';
    if (state === 'suspended' || state === 'interrupted') {
      try {
        await ctx.resume();
      } catch {
        // Autoplay restriction before gesture
      }
    }
  }

  public ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.bindContextLifecycle(this.ctx);
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1;
      this.masterGain.connect(this.ctx.destination);

      // Voice chain: soft compressor -> gentle presence EQ -> voiceGain -> master
      this.voiceComp = this.ctx.createDynamicsCompressor();
      this.voiceComp.threshold.value = -18;
      this.voiceComp.knee.value = 16;
      this.voiceComp.ratio.value = 3.2;
      this.voiceComp.attack.value = 0.008;
      this.voiceComp.release.value = 0.18;

      this.voiceEq = this.ctx.createBiquadFilter();
      this.voiceEq.type = 'highshelf';
      this.voiceEq.frequency.value = 2600;
      this.voiceEq.gain.value = 1.8;

      this.voiceGain = this.ctx.createGain();
      this.voiceGain.gain.value = this.voiceVolume;

      this.voiceComp.connect(this.voiceEq);
      this.voiceEq.connect(this.voiceGain);
      this.voiceGain.connect(this.masterGain);

      // Music chain: per-bed fadeGain -> duckGain -> musicMasterGain -> master
      this.musicDuckGain = this.ctx.createGain();
      this.musicDuckGain.gain.value = 1;

      this.musicMasterGain = this.ctx.createGain();
      this.musicMasterGain.gain.value = this.musicVolume;

      this.musicDuckGain.connect(this.musicMasterGain);
      this.musicMasterGain.connect(this.masterGain);
    }

    const state = this.ctx.state as AudioContextState | 'interrupted';
    if (state === 'suspended' || state === 'interrupted') {
      void this.ctx.resume().catch(() => {
        // Autoplay restriction before gesture
      });
    }
    return this.ctx;
  }

  public setVoiceVolume(vol: number): void {
    this.voiceVolume = Math.max(0, Math.min(1, vol));
    if (this.ctx && this.voiceGain) {
      const now = this.ctx.currentTime;
      this.voiceGain.gain.cancelScheduledValues(now);
      this.voiceGain.gain.setTargetAtTime(this.voiceVolume, now, 0.04);
    }
  }

  public setMusicVolume(vol: number): void {
    this.musicVolume = Math.max(0, Math.min(1, vol));
    if (this.ctx && this.musicMasterGain) {
      const now = this.ctx.currentTime;
      this.musicMasterGain.gain.cancelScheduledValues(now);
      this.musicMasterGain.gain.setTargetAtTime(this.musicVolume, now, 0.08);
    }
  }

  public setAutoDuck(enabled: boolean): void {
    this.autoDuckEnabled = enabled;
    this.applyDuckLevel(this.isSpeakingNow);
  }

  public setSpeechActive(speaking: boolean): void {
    this.isSpeakingNow = speaking;
    this.applyDuckLevel(speaking);
  }

  private applyDuckLevel(speaking: boolean): void {
    if (!this.ctx || !this.musicDuckGain) return;
    const now = this.ctx.currentTime;
    const target = speaking && this.autoDuckEnabled ? 0.52 : 1.0;
    const tc = speaking ? 0.14 : 0.45;
    this.musicDuckGain.gain.cancelScheduledValues(now);
    this.musicDuckGain.gain.setTargetAtTime(target, now, tc);
  }

  private async loadScoreBuffer(mood: AudioScoreMood): Promise<AudioBuffer | null> {
    const cached = this.scoreBufferCache.get(mood);
    if (cached) {
      // Refresh LRU position
      this.scoreBufferCache.delete(mood);
      this.scoreBufferCache.set(mood, cached);
      return cached;
    }
    const inflight = this.scoreFetchInflight.get(mood);
    if (inflight) return inflight;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    const meta = getScoreBedMeta(mood);
    const p = (async () => {
      try {
        const res = await fetch(meta.assetUrl);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        this.scoreBufferCache.delete(mood);
        this.scoreBufferCache.set(mood, decoded);
        while (this.scoreBufferCache.size > MAX_CACHED_SCORE_MOODS) {
          const oldest = this.scoreBufferCache.keys().next().value;
          if (oldest === undefined) break;
          this.scoreBufferCache.delete(oldest);
        }
        return decoded;
      } catch {
        return null;
      } finally {
        this.scoreFetchInflight.delete(mood);
      }
    })();

    this.scoreFetchInflight.set(mood, p);
    return p;
  }

  public async startMusicBed(mood: AudioScoreMood | 'silence'): Promise<void> {
    this.clearFadeTimer();

    if (mood === 'silence' || this.musicVolume <= 0.001) {
      this.stopMusicBed(0.8);
      this.activeMusicMood = mood;
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.musicDuckGain || !this.musicMasterGain) return;

    // Reset master gain in case a prior sleep-timer fade lowered it
    const now = ctx.currentTime;
    this.masterGain?.gain.cancelScheduledValues(now);
    this.masterGain?.gain.setTargetAtTime(1, now, 0.08);
    this.musicMasterGain.gain.cancelScheduledValues(now);
    this.musicMasterGain.gain.setTargetAtTime(this.musicVolume, now, 0.08);

    if (this.musicPlaying && this.activeMusicMood === mood && this.activeMusicSource) {
      await this.resumeContextIfNeeded(ctx);
      return;
    }

    const reqId = ++this.musicReqId;
    const buffer = await this.loadScoreBuffer(mood);
    if (reqId !== this.musicReqId || !buffer || !this.ctx || !this.musicDuckGain) return;

    await this.resumeContextIfNeeded(this.ctx);
    if (reqId !== this.musicReqId || !this.ctx || !this.musicDuckGain) return;

    const prevSource = this.activeMusicSource;
    const prevGain = this.activeMusicBedGain;
    const t0 = this.ctx.currentTime;

    const bedGain = this.ctx.createGain();
    bedGain.gain.setValueAtTime(0.0001, t0);
    bedGain.gain.linearRampToValueAtTime(1.0, t0 + 1.2);
    bedGain.connect(this.musicDuckGain);

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(bedGain);
    src.start(t0);

    this.activeMusicSource = src;
    this.activeMusicBedGain = bedGain;
    this.activeMusicMood = mood;
    this.musicPlaying = true;
    this.applyDuckLevel(this.isSpeakingNow);

    // Smoothly crossfade out previous mood bed and disconnect its GainNode on completion
    if (prevSource && prevGain) {
      prevSource.onended = () => {
        try {
          prevSource.disconnect();
          prevGain.disconnect();
        } catch {
          // ignore
        }
      };
      try {
        prevGain.gain.cancelScheduledValues(t0);
        prevGain.gain.setValueAtTime(Math.max(0.001, prevGain.gain.value), t0);
        prevGain.gain.linearRampToValueAtTime(0.0001, t0 + 1.2);
        prevSource.stop(t0 + 1.25);
      } catch {
        try {
          prevSource.disconnect();
          prevGain.disconnect();
        } catch {
          // ignore
        }
      }
    }
  }

  public stopMusicBed(fadeSeconds = 0.65): void {
    this.clearFadeTimer();
    this.musicReqId += 1;
    this.musicPlaying = false;
    const src = this.activeMusicSource;
    const gain = this.activeMusicBedGain;
    this.activeMusicSource = null;
    this.activeMusicBedGain = null;

    if (!src || !gain || !this.ctx) return;
    const now = this.ctx.currentTime;
    src.onended = () => {
      try {
        src.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.001, gain.gain.value), now);
      gain.gain.linearRampToValueAtTime(0.0001, now + fadeSeconds);
      src.stop(now + fadeSeconds + 0.05);
    } catch {
      try {
        src.disconnect();
        gain.disconnect();
      } catch {
        // ignore already-stopped buffer
      }
    }
  }

  public async decodeAudioBlob(blob: Blob): Promise<AudioBuffer | null> {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    try {
      const arr = await blob.arrayBuffer();
      return await ctx.decodeAudioData(arr);
    } catch {
      return null;
    }
  }

  /**
   * Plays a decoded voice AudioBuffer through the studio voice EQ/compressor chain,
   * automatically ducking background music while the voice plays.
   */
  public playVoiceBuffer(
    buffer: AudioBuffer,
    playbackRate: number,
    onEnded: () => void,
    onInterrupted?: () => void,
  ): { stop: () => void; setRate: (rate: number) => void } {
    this.stopActiveVoiceBuffer();
    const ctx = this.ensureContext();
    if (!ctx || !this.voiceComp) {
      onEnded();
      return { stop: () => {}, setRate: () => {} };
    }

    const now = ctx.currentTime;
    this.masterGain?.gain.cancelScheduledValues(now);
    this.masterGain?.gain.setTargetAtTime(1, now, 0.05);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    let currentRate = Math.max(0.5, Math.min(2, playbackRate));
    src.playbackRate.value = currentRate;
    src.connect(this.voiceComp);
    this.activeVoiceBufferSource = src;
    this.setSpeechActive(true);

    let finished = false;
    let started = false;
    let watchdog: number | null = null;
    let lastCtxTime = 0;
    let progressedSeconds = 0;
    let stalledTicks = 0;
    let interruptReported = false;

    const finish = (fireCallback: boolean) => {
      if (finished) return;
      finished = true;
      if (watchdog != null) window.clearInterval(watchdog);
      watchdog = null;
      if (this.activeVoiceBufferSource === src) {
        this.activeVoiceBufferSource = null;
      }
      try {
        src.disconnect();
      } catch {
        // ignore
      }
      this.setSpeechActive(false);
      if (fireCallback) onEnded();
    };

    const startNow = () => {
      if (finished || started || this.activeVoiceBufferSource !== src) return;
      try {
        started = true;
        lastCtxTime = ctx.currentTime;
        src.start(ctx.currentTime);
      } catch {
        finish(true);
      }
    };

    src.onended = () => finish(true);

    const state = ctx.state as AudioContextState | 'interrupted';
    if (state === 'suspended' || state === 'interrupted') {
      void this.resumeContextIfNeeded(ctx).then(startNow);
    } else {
      startNow();
    }

    // Watchdog: (1) force-start if resume() never settles, (2) complete the turn if the
    // browser drops `onended`, (3) surface long interruptions (phone call, Siri, BT switch).
    if (typeof window !== 'undefined') {
      watchdog = window.setInterval(() => {
        if (finished) return;
        const ctxState = ctx.state as AudioContextState | 'interrupted';
        if (ctxState !== 'running') {
          stalledTicks += 1;
          void this.resumeContextIfNeeded(ctx);
          if (stalledTicks >= 3 && !interruptReported) {
            interruptReported = true;
            onInterrupted?.();
          }
          return;
        }
        stalledTicks = 0;
        interruptReported = false;
        if (!started) {
          startNow();
          return;
        }
        const t = ctx.currentTime;
        progressedSeconds += Math.max(0, t - lastCtxTime) * currentRate;
        lastCtxTime = t;
        if (progressedSeconds > buffer.duration + 1.5) {
          finish(true);
        }
      }, 1000);
    }

    return {
      stop: () => {
        try {
          src.onended = null;
          if (started) src.stop();
        } catch {
          // ignore
        }
        finish(false);
      },
      setRate: (rate: number) => {
        try {
          currentRate = Math.max(0.5, Math.min(2, rate));
          src.playbackRate.value = currentRate;
        } catch {
          // ignore
        }
      },
    };
  }

  /** True while a voice turn or music bed should be audible (used for auto-resume). */
  private hasActivePlayback(): boolean {
    return this.activeVoiceBufferSource != null || this.musicPlaying;
  }

  private lifecycleBound = false;

  /**
   * Re-resumes the AudioContext when the OS suspends/interrupts it (iOS lock screen, calls,
   * Bluetooth route changes) or when the tab becomes visible again, as long as audio is active.
   */
  private bindContextLifecycle(ctx: AudioContext): void {
    if (this.lifecycleBound || typeof document === 'undefined') return;
    this.lifecycleBound = true;
    const tryResume = () => {
      const state = ctx.state as AudioContextState | 'interrupted';
      if ((state === 'suspended' || state === 'interrupted') && this.hasActivePlayback()) {
        void ctx.resume().catch(() => {
          // needs a user gesture — the watchdog reports the interruption to the UI
        });
      }
    };
    ctx.addEventListener?.('statechange', tryResume);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') tryResume();
    });
    window.addEventListener('pageshow', tryResume);
  }

  public stopActiveVoiceBuffer(): void {
    this.clearFadeTimer();
    if (!this.activeVoiceBufferSource) return;
    try {
      this.activeVoiceBufferSource.onended = null;
      this.activeVoiceBufferSource.stop();
      this.activeVoiceBufferSource.disconnect();
    } catch {
      // ignore
    }
    this.activeVoiceBufferSource = null;
    this.setSpeechActive(false);
  }

  /**
   * Connects a CORS-enabled HTMLAudioElement (Classic KJV MP3) into our Web Audio voice chain.
   * Returns true if routed via Web Audio; returns false if caller should fall back to native element volume.
   */
  public attachMediaElement(audioEl: HTMLAudioElement): boolean {
    const ctx = this.ensureContext();
    if (!ctx || !this.voiceComp) return false;
    try {
      let node = this.mediaElementNodes.get(audioEl);
      if (!node) {
        node = ctx.createMediaElementSource(audioEl);
        node.connect(this.voiceComp);
        this.mediaElementNodes.set(audioEl, node);
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Smooth sleep-timer fade out across both Voice and Music over ~4 seconds.
   */
  public fadeOutAll(seconds = 4, onComplete?: () => void): void {
    if (!this.ctx || !this.masterGain) {
      this.stopActiveVoiceBuffer();
      this.stopMusicBed(0.1);
      onComplete?.();
      return;
    }
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.001, this.masterGain.gain.value), now);
    this.masterGain.gain.linearRampToValueAtTime(0.0001, now + seconds);

    if (this.fadeTimer != null) window.clearTimeout(this.fadeTimer);
    this.fadeTimer = window.setTimeout(() => {
      this.fadeTimer = null;
      this.stopActiveVoiceBuffer();
      this.stopMusicBed(0.1);
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.setValueAtTime(1, this.ctx.currentTime);
      }
      onComplete?.();
    }, seconds * 1000 + 80);
  }

  public getCurrentMood(): AudioScoreMood | 'silence' {
    return this.activeMusicMood;
  }
}

export const audioMixer = new BibleAudioStudioMixer();
