import React, { useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, MonitorUp, Play, Repeat, RotateCcw, Scissors } from 'lucide-react';
import { buildYoutubeWatchUrl, formatSeconds } from '../data';
import { useOptionalAudioReader } from '../state/AudioReaderContext';

declare global {
  interface Window {
    YT?: {
      Player: new (
        elId: string,
        opts: {
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
            onError?: () => void;
          };
        },
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  playVideo: () => void;
  getCurrentTime?: () => number;
  destroy?: () => void;
}

let ytApiPromise: Promise<typeof window.YT | null> | null = null;

function loadYouTubeIframeApi(): Promise<typeof window.YT | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(null);
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (yt: typeof window.YT | null) => {
      if (settled) return;
      settled = true;
      if (!yt?.Player) {
        ytApiPromise = null;
      }
      resolve(yt);
    };

    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      finish(window.YT || null);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    tag.onerror = () => finish(null);
    document.head.appendChild(tag);
    window.setTimeout(() => {
      if (window.YT?.Player) {
        finish(window.YT);
      } else {
        finish(null);
      }
    }, 4500);
  });

  return ytApiPromise;
}

interface VideoPlayerProps {
  videoId: string;
  startSeconds: number;
  clipEnd?: number | null;
  title: string;
  posterLabel?: string;
  initiallyExpanded?: boolean;
  showAbLoop?: boolean;
  onTimeUpdate?: (seconds: number) => void;
  onDockToTop?: () => void;
  onOpenWatch?: () => void;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  videoId,
  startSeconds,
  clipEnd,
  title,
  posterLabel,
  initiallyExpanded = false,
  showAbLoop = false,
  onTimeUpdate,
  onDockToTop,
  onOpenWatch,
}) => {
  const audio = useOptionalAudioReader();
  const pauseAudio = audio?.pauseForExternalMedia;

  const [expanded, setExpanded] = useState(initiallyExpanded);
  const [loop, setLoop] = useState(false);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [embedUnavailable, setEmbedUnavailable] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [currentTime, setCurrentTime] = useState(startSeconds);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const frameId = useId().replace(/:/g, '_');

  const callbacksRef = useRef({
    onTimeUpdate,
    loop,
    loopA,
    loopB,
    startSeconds,
    clipEnd,
    pauseAudio,
  });
  callbacksRef.current = {
    onTimeUpdate,
    loop,
    loopA,
    loopB,
    startSeconds,
    clipEnd,
    pauseAudio,
  };

  useEffect(() => {
    setExpanded(initiallyExpanded);
  }, [initiallyExpanded, videoId]);

  useEffect(() => {
    if (expanded) {
      pauseAudio?.();
    }
  }, [expanded, pauseAudio]);

  useEffect(() => {
    setCurrentTime(startSeconds);
    setEmbedUnavailable(false);
    if (playerRef.current && expanded) {
      try {
        playerRef.current.seekTo(startSeconds, true);
        playerRef.current.playVideo();
      } catch {
        // ignore seek errors before player ready
      }
    }
  }, [startSeconds, videoId, expanded]);

  useEffect(() => {
    if (!expanded) return;
    let cancelled = false;
    let pollTimer: number | null = null;

    loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !YT?.Player) return;
      const el = document.getElementById(frameId);
      if (!el) return;
      try {
        playerRef.current = new YT.Player(frameId, {
          events: {
            onError: () => {
              if (!cancelled) setEmbedUnavailable(true);
            },
            onStateChange: (ev) => {
              const cb = callbacksRef.current;
              if (ev.data === (YT.PlayerState?.PLAYING ?? 1)) {
                cb.pauseAudio?.();
              } else if (ev.data === (YT.PlayerState?.ENDED ?? 0) && cb.loop) {
                ev.target.seekTo(cb.loopA ?? cb.startSeconds, true);
                ev.target.playVideo();
              }
            },
          },
        });
        pollTimer = window.setInterval(() => {
          const p = playerRef.current;
          if (!p?.getCurrentTime) return;
          try {
            const t = Math.floor(p.getCurrentTime());
            if (Number.isFinite(t)) {
              const cb = callbacksRef.current;
              setCurrentTime(t);
              cb.onTimeUpdate?.(t);
              if (cb.loopA !== null && cb.loopB !== null && cb.loopB > cb.loopA && t >= cb.loopB) {
                p.seekTo(cb.loopA, true);
              } else if (cb.loop && cb.clipEnd && t >= cb.clipEnd) {
                p.seekTo(cb.startSeconds, true);
              }
            }
          } catch {
            // ignore
          }
        }, 700);
      } catch {
        // fallback iframe remains usable
      }
    });

    return () => {
      cancelled = true;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      try {
        playerRef.current?.destroy?.();
      } catch {
        // ignore
      }
      playerRef.current = null;
    };
  }, [expanded, videoId, reloadNonce, frameId]);

  const originParam =
    typeof window !== 'undefined' ? `&origin=${encodeURIComponent(window.location.origin)}` : '';
  const endParam = clipEnd && clipEnd > startSeconds && !showAbLoop ? `&end=${Math.floor(clipEnd)}` : '';
  const embedUrl = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?start=${Math.max(0, Math.floor(startSeconds))}${endParam}&autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1${originParam}`;
  const externalUrl = buildYoutubeWatchUrl(videoId, currentTime || startSeconds);

  if (!expanded) {
    return (
      <div className="clip-card">
        <button
          type="button"
          className="clip-poster"
          onClick={() => {
            pauseAudio?.();
            setExpanded(true);
          }}
          aria-label={posterLabel || `Play clip from ${title}`}
        >
          <div className="clip-poster-left">
            <span className="clip-play-circle">
              <Play size={16} fill="currentColor" />
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--ink)' }}>
                {posterLabel || `Play the clip ${formatSeconds(startSeconds)}${clipEnd ? `–${formatSeconds(clipEnd)}` : ''}`}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{title}</div>
            </div>
          </div>
          <span className="pill-badge mono">{formatSeconds(startSeconds)}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="clip-card">
      <div className="clip-frame-wrap">
        <iframe
          key={`${videoId}-${reloadNonce}`}
          id={frameId}
          src={embedUrl}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>

      {embedUnavailable && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '10px 14px',
            background: 'var(--gold-soft)',
            color: 'var(--ink)',
            fontSize: 13,
          }}
        >
          <span>This message can&apos;t play embedded here.</span>
          <a href={externalUrl} target="_blank" rel="noopener noreferrer" className="btn sm">
            Watch on YouTube <ExternalLink size={13} />
          </a>
        </div>
      )}

      <div className="cp-bar">
        <div className="cp-actions">
          <button
            type="button"
            className="btn secondary sm"
            onClick={() => {
              if (playerRef.current) {
                try {
                  playerRef.current.seekTo(startSeconds, true);
                  playerRef.current.playVideo();
                  return;
                } catch {
                  // fallback reload
                }
              }
              setReloadNonce((n) => n + 1);
            }}
          >
            <RotateCcw size={13} /> Watch again
          </button>

          <button
            type="button"
            className={`chip ${loop ? 'active' : ''}`}
            aria-pressed={loop}
            onClick={() => setLoop((v) => !v)}
          >
            <Repeat size={13} /> Loop clip: {loop ? 'on' : 'off'}
          </button>

          {showAbLoop && (
            <>
              <button
                type="button"
                className={`chip ${loopA !== null ? 'gold' : ''}`}
                onClick={() => {
                  if (loopA === null) setLoopA(currentTime);
                  else if (loopB === null && currentTime > loopA) setLoopB(currentTime);
                  else {
                    setLoopA(null);
                    setLoopB(null);
                  }
                }}
              >
                <Scissors size={13} />
                {loopA === null
                  ? 'Set A'
                  : loopB === null
                    ? `A=${formatSeconds(loopA)} · Set B`
                    : `Loop ${formatSeconds(loopA)}–${formatSeconds(loopB)} (Clear)`}
              </button>
            </>
          )}

          {onDockToTop && (
            <button type="button" className="btn secondary sm" onClick={onDockToTop}>
              <MonitorUp size={13} /> Dock to top
            </button>
          )}

          {onOpenWatch && (
            <button type="button" className="link-btn" onClick={onOpenWatch}>
              Watch with outline ›
            </button>
          )}
        </div>

        {!embedUnavailable && (
          <a
            href={externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="link-btn"
            style={{ fontSize: 12.5 }}
          >
            Watch on YouTube <ExternalLink size={12} />
          </a>
        )}
      </div>
    </div>
  );
};
