import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  GraduationCap,
  Home,
  MessageSquare,
  Monitor,
  Moon,
  NotebookPen,
  Sun,
  X,
} from 'lucide-react';
import type { ActiveVideoState, NavTab, PlayerMode, ThemeMode } from '../data/types';
import { useOptionalAudioReader } from '../state/AudioReaderContext';
import { useStore } from '../state/store';
import { AudioMiniPlayer } from './AudioMiniPlayer';
import { AudioStudioDrawer } from './AudioStudioDrawer';
import { VideoPlayer } from './VideoPlayer';

interface AppShellProps {
  activeTab: NavTab;
  totalCurriculumLessons: number;
  activeDockedVideo: ActiveVideoState | null;
  onCloseDockedVideo: () => void;
  onNavigateTab: (tab: NavTab) => void;
  onOpenWatch: (
    videoId: string,
    seconds?: number,
    origin?: { from?: 'ask' | 'bible' | 'explore'; threadId?: string },
  ) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: NavTab; label: string; mobileLabel: string; icon: React.ReactNode }[] = [
  { id: 'home', label: 'Home', mobileLabel: 'Home', icon: <Home size={18} /> },
  { id: 'som', label: 'School of Ministry', mobileLabel: 'SOM 26', icon: <GraduationCap size={18} /> },
  { id: 'bible', label: 'Bible', mobileLabel: 'Bible', icon: <BookOpen size={18} /> },
  { id: 'explore', label: 'Explore', mobileLabel: 'Explore', icon: <Compass size={18} /> },
  { id: 'ask', label: 'Ask Teachers', mobileLabel: 'Ask', icon: <MessageSquare size={18} /> },
  { id: 'journal', label: 'Journal', mobileLabel: 'Journal', icon: <NotebookPen size={18} /> },
];

export const AppShell: React.FC<AppShellProps> = ({
  activeTab,
  totalCurriculumLessons,
  activeDockedVideo,
  onCloseDockedVideo,
  onNavigateTab,
  onOpenWatch,
  children,
}) => {
  const {
    state,
    resolvedTheme,
    streakDays,
    toast,
    showToast,
    setThemeMode,
    setPlayerMode,
    setTelemetryEnabled,
    resetProgress,
  } = useStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const audio = useOptionalAudioReader();

  useEffect(() => {
    if (activeDockedVideo) {
      audio?.pauseForExternalMedia();
    }
  }, [activeDockedVideo, audio]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const themeIcon =
    state.themeMode === 'system' ? (
      <Monitor size={16} />
    ) : resolvedTheme === 'dark' ? (
      <Moon size={16} />
    ) : (
      <Sun size={16} />
    );

  return (
    <>
      <header className="bar" role="banner">
        <div className="wrap bar-inner">
          <div className="bar-left">
            <button
              type="button"
              className="brand"
              aria-label="RCN Academy home"
              onClick={() => onNavigateTab('home')}
            >
              <span className="brand-mark" aria-hidden="true">
                <svg width="28" height="28" viewBox="0 0 64 64" fill="none">
                  <rect width="64" height="64" rx="14" fill="#22584B" />
                  <path
                    d="M18 46V27c0-2 1.2-3.2 2.5-3.2S23 25 23 27v19"
                    stroke="#F3F4EF"
                    strokeWidth="3.4"
                    strokeLinecap="round"
                  />
                  <path
                    d="M29.5 46V21c0-2.4 1.2-4 2.5-4s2.5 1.6 2.5 4v25"
                    stroke="#DFB05C"
                    strokeWidth="3.6"
                    strokeLinecap="round"
                  />
                  <path
                    d="M41 46V27c0-2 1.2-3.2 2.5-3.2S46 25 46 27v19"
                    stroke="#F3F4EF"
                    strokeWidth="3.4"
                    strokeLinecap="round"
                  />
                  <path d="M14 48h36" stroke="#DFB05C" strokeWidth="2.6" strokeLinecap="round" />
                </svg>
              </span>
              <span className="brand-word">
                <span className="brand-rcn">RCN</span>
                <span className="brand-academy">Academy</span>
              </span>
              <span className="brand-tag">Expanded</span>
            </button>

            <nav className="nav" aria-label="Main navigation">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                  aria-current={activeTab === item.id ? 'page' : undefined}
                  onClick={() => onNavigateTab(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="bar-right">
            <span className="stat-pill streak-pill" title="Daily study streak">
              <span className="stat-dot stat-dot--green" />
              {streakDays} {streakDays === 1 ? 'day' : 'days'}
            </span>

            <span className="stat-pill" title="Study points and lessons completed">
              <span className="stat-dot stat-dot--gold" />
              {state.points} pts · {state.completedLessons.length}/{totalCurriculumLessons}
            </span>

            <div className="popover-anchor" ref={menuRef}>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Appearance (${state.themeMode}) and Video Player (${state.playerMode}) preferences`}
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((o) => !o)}
              >
                {themeIcon}
              </button>

              {menuOpen && (
                <div className="popover-menu" role="dialog" aria-label="Display and player preferences">
                  <div className="popover-group">
                    <span className="eyebrow">Appearance</span>
                    {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        className={`popover-opt ${state.themeMode === mode ? 'active' : ''}`}
                        onClick={() => setThemeMode(mode)}
                      >
                        <span>
                          {mode === 'light'
                            ? 'Light — Warm parchment'
                            : mode === 'dark'
                              ? 'Dark — Evening study'
                              : 'System — Follow device'}
                        </span>
                        <span className="mono" style={{ fontSize: 11 }}>
                          {state.themeMode === mode ? 'Active' : ''}
                        </span>
                      </button>
                    ))}
                  </div>

                  <div className="popover-group">
                    <span className="eyebrow">Video Player</span>
                    {(['inline', 'top'] as PlayerMode[]).map((pm) => (
                      <button
                        key={pm}
                        type="button"
                        className={`popover-opt ${state.playerMode === pm ? 'active' : ''}`}
                        onClick={() => setPlayerMode(pm)}
                      >
                        <span>
                          {pm === 'inline'
                            ? 'Inline — Inside lessons'
                            : 'Top Drawer — Dock at top'}
                        </span>
                        <span className="mono" style={{ fontSize: 11 }}>
                          {state.playerMode === pm ? 'Active' : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {activeDockedVideo && (
        <div className="top-dock" role="region" aria-label="Docked Teaching Clip">
          <div className="wrap top-dock-grid">
            <VideoPlayer
              videoId={activeDockedVideo.videoId}
              startSeconds={activeDockedVideo.startSeconds}
              clipEnd={activeDockedVideo.clipEnd}
              title={activeDockedVideo.title}
              initiallyExpanded
              onOpenWatch={() => {
                onCloseDockedVideo();
                onOpenWatch(activeDockedVideo.videoId, activeDockedVideo.startSeconds, {
                  from: activeDockedVideo.from,
                  threadId: activeDockedVideo.threadId,
                });
              }}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                  Docked Teaching Clip
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Close docked video"
                  onClick={onCloseDockedVideo}
                >
                  <X size={15} />
                </button>
              </div>
              <h3 style={{ fontSize: 22 }}>{activeDockedVideo.title}</h3>
              {activeDockedVideo.teacher && (
                <p style={{ color: 'var(--muted)', fontSize: 14 }}>{activeDockedVideo.teacher}</p>
              )}
              <div className="chip-row" style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="btn secondary sm"
                  onClick={() => {
                    onCloseDockedVideo();
                    onOpenWatch(activeDockedVideo.videoId, activeDockedVideo.startSeconds, {
                      from: activeDockedVideo.from,
                      threadId: activeDockedVideo.threadId,
                    });
                  }}
                >
                  Open in Watch Studio →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <main className="main-content">
        <div className="wrap">{children}</div>
      </main>

      <footer className="site-footer">
        <div className="wrap footer-inner">
          <div style={{ maxWidth: 640 }}>
            <p>
              Teaching from the recorded sermons of Apostle Arome Osayi, Apostle Gideon Odoma,
              Apostle Daniel Ogidi, Apostle Tolu Agboola, Prophet Ezekiel Oiganji, and Rev. Tony
              George Audu. Quotes &amp; timestamps link directly to the moments taught.
            </p>
            <p style={{ marginTop: 6, fontSize: 12 }}>
              Offline-first PWA. Your journal, verse notes, and Ask Teachers chats stay strictly in
              this browser.{' '}
              <button
                type="button"
                className="link-btn"
                style={{ fontSize: 12 }}
                onClick={() => {
                  setTelemetryEnabled(!state.telemetryEnabled);
                  showToast(
                    state.telemetryEnabled
                      ? 'Anonymous usage stats turned off'
                      : 'Anonymous usage stats enabled',
                  );
                }}
              >
                {state.telemetryEnabled ? 'Turn off stats' : 'Turn on stats'}
              </button>
            </p>
          </div>

          <div className="footer-actions">
            {!confirmReset ? (
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setConfirmReset(true)}
              >
                Reset local progress
              </button>
            ) : (
              <div className="chip-row">
                <span style={{ fontSize: 12.5, color: 'var(--bad)' }}>Erase all local data?</span>
                <button
                  type="button"
                  className="btn sm"
                  style={{ background: 'var(--bad)', borderColor: 'var(--bad)' }}
                  onClick={() => {
                    resetProgress();
                    setConfirmReset(false);
                    showToast('Local progress reset');
                  }}
                >
                  Confirm reset
                </button>
                <button
                  type="button"
                  className="btn secondary sm"
                  onClick={() => setConfirmReset(false)}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </footer>

      <nav className="mobile-nav" aria-label="Mobile Navigation">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`mobile-nav-btn ${activeTab === item.id ? 'active' : ''}`}
            aria-current={activeTab === item.id ? 'page' : undefined}
            onClick={() => onNavigateTab(item.id)}
          >
            {item.icon}
            <span>{item.mobileLabel}</span>
          </button>
        ))}
      </nav>

      {audio && (
        <>
          <AudioMiniPlayer />
          <AudioStudioDrawer />
        </>
      )}

      {toast && (
        <div className="toast-banner" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </>
  );
};
