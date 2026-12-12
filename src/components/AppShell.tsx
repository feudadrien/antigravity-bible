import React, { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
import { useModalDialog } from '../hooks/useModalDialog';
import { serializeRoute } from '../router/router';
import { useOptionalAudioReader } from '../state/AudioReaderContext';
import { useStore } from '../state/store';
import { AudioMiniPlayer } from './AudioMiniPlayer';
import { VideoPlayer } from './VideoPlayer';

const AudioStudioDrawer = lazy(() =>
  import('./AudioStudioDrawer').then((m) => ({ default: m.AudioStudioDrawer })),
);

interface AppShellProps {
  activeTab: NavTab;
  totalCurriculumLessons: number;
  activeDockedVideo: ActiveVideoState | null;
  onCloseDockedVideo: () => void;
  onNavigateTab: (tab: NavTab) => void;
  onOpenWatch: (
    videoId: string,
    seconds?: number,
    origin?: { from?: 'ask' | 'bible' | 'explore' | 'som'; threadId?: string },
  ) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: NavTab; label: string; mobileLabel: string; icon: React.ReactNode }[] = [
  { id: 'home', label: 'Home', mobileLabel: 'Home', icon: <Home size={18} aria-hidden="true" /> },
  {
    id: 'som',
    label: 'School of Ministry',
    mobileLabel: 'SOM 26',
    icon: <GraduationCap size={18} aria-hidden="true" />,
  },
  {
    id: 'bible',
    label: 'Bible',
    mobileLabel: 'Bible',
    icon: <BookOpen size={18} aria-hidden="true" />,
  },
  {
    id: 'explore',
    label: 'Explore',
    mobileLabel: 'Explore',
    icon: <Compass size={18} aria-hidden="true" />,
  },
  {
    id: 'ask',
    label: 'Ask Teachers',
    mobileLabel: 'Ask',
    icon: <MessageSquare size={18} aria-hidden="true" />,
  },
  {
    id: 'journal',
    label: 'Journal',
    mobileLabel: 'Journal',
    icon: <NotebookPen size={18} aria-hidden="true" />,
  },
];

function getTabHref(tab: NavTab): string {
  switch (tab) {
    case 'home':
      return serializeRoute({ name: 'home' });
    case 'som':
      return serializeRoute({ name: 'som' });
    case 'bible':
      return serializeRoute({ name: 'bible', bookSlug: 'john', chapter: 16 });
    case 'explore':
      return serializeRoute({ name: 'explore' });
    case 'ask':
      return serializeRoute({ name: 'ask' });
    case 'journal':
      return serializeRoute({ name: 'journal' });
  }
}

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
    resetProgress,
  } = useStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [routeAnnouncement, setRouteAnnouncement] = useState('');
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const menuPopoverRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
  const isFirstRenderRef = useRef(true);
  const audio = useOptionalAudioReader();
  const pauseForExternalMedia = audio?.pauseForExternalMedia;

  const resetDialogRef = useModalDialog(confirmReset, () => setConfirmReset(false));

  const hasAudioMini = Boolean(audio && audio.session.status !== 'idle');

  useEffect(() => {
    if (activeDockedVideo && pauseForExternalMedia) {
      pauseForExternalMedia();
    }
  }, [activeDockedVideo, pauseForExternalMedia]);

  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    const currentNav = NAV_ITEMS.find((item) => item.id === activeTab);
    if (currentNav) {
      setRouteAnnouncement(`Navigated to ${currentNav.label}`);
    }
  }, [activeTab]);

  // Anchor the portaled preferences popover to its trigger. It renders in
  // document.body so it escapes the header's stacking context (z-header) and
  // sits above the mobile nav / mini player instead of being clipped by them.
  useLayoutEffect(() => {
    if (!menuOpen) {
      setMenuPos(null);
      return;
    }
    const rect = menuTriggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setMenuPos({
      top: Math.round(rect.bottom + 8),
      right: Math.max(8, Math.round(window.innerWidth - rect.right)),
    });
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (menuPopoverRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    const onViewportChange = () => setMenuOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenuOpen(false);
        menuTriggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown, { passive: true });
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange);
    };
  }, [menuOpen]);

  const handleLinkNav = (tab: NavTab) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
      e.preventDefault();
      onNavigateTab(tab);
    }
  };

  const themeIcon =
    state.themeMode === 'system' ? (
      <Monitor size={16} aria-hidden="true" />
    ) : resolvedTheme === 'dark' ? (
      <Moon size={16} aria-hidden="true" />
    ) : (
      <Sun size={16} aria-hidden="true" />
    );

  return (
    <>
      <div id="app-shell-root" className={`app-shell ${hasAudioMini ? 'has-audio-mini' : ''}`}>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>

        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {routeAnnouncement}
        </div>

        <header className="bar">
          <div className="wrap bar-inner">
            <div className="bar-left">
              <a
                href={getTabHref('home')}
                className="brand"
                aria-label="RCN Academy home"
                onClick={handleLinkNav('home')}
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
              </a>

              <nav className="nav" aria-label="Main navigation">
                {NAV_ITEMS.map((item) => (
                  <a
                    key={item.id}
                    href={getTabHref(item.id)}
                    className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                    aria-current={activeTab === item.id ? 'page' : undefined}
                    onClick={handleLinkNav(item.id)}
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
            </div>

            <div className="bar-right">
              <span className="stat-pill streak-pill" title="Daily study streak">
                <span className="stat-dot stat-dot--green" aria-hidden="true" />
                {streakDays} {streakDays === 1 ? 'day' : 'days'}
              </span>

              <span className="stat-pill" title="Study points and lessons completed">
                <span className="stat-dot stat-dot--gold" aria-hidden="true" />
                {state.points} pts · {state.completedLessons.length}/{totalCurriculumLessons}
              </span>

              <div className="popover-anchor" ref={menuRef}>
                <button
                  ref={menuTriggerRef}
                  type="button"
                  className="icon-btn"
                  aria-label={`Appearance (${state.themeMode}) and Video Player (${state.playerMode}) preferences`}
                  aria-expanded={menuOpen}
                  aria-haspopup="dialog"
                  onClick={() => setMenuOpen((o) => !o)}
                >
                  {themeIcon}
                </button>

                {menuOpen &&
                  createPortal(
                  <div
                    ref={menuPopoverRef}
                    className="popover-menu popover-menu--portal"
                    role="dialog"
                    aria-label="Display and player preferences"
                    data-testid="app-preferences-popover"
                    style={
                      menuPos
                        ? { top: menuPos.top, right: menuPos.right }
                        : { visibility: 'hidden' }
                    }
                  >
                    <div className="popover-group">
                      <span className="eyebrow">Appearance</span>
                      {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          className={`popover-opt ${state.themeMode === mode ? 'active' : ''}`}
                          aria-pressed={state.themeMode === mode}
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
                          aria-pressed={state.playerMode === pm}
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
                  </div>,
                  document.body,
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
                <div
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                >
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
                <h2 style={{ fontSize: 22 }}>{activeDockedVideo.title}</h2>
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

        <main id="main-content" className="main-content" tabIndex={-1}>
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
                Offline-first PWA. Your journal, verse notes, and Ask Teachers chats stay strictly
                in this browser.
              </p>
            </div>

            <div className="footer-actions">
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setConfirmReset(true)}
              >
                Reset local progress
              </button>
            </div>
          </div>
        </footer>

        <nav className="mobile-nav" aria-label="Mobile Navigation">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.id}
              href={getTabHref(item.id)}
              className={`mobile-nav-btn ${activeTab === item.id ? 'active' : ''}`}
              aria-current={activeTab === item.id ? 'page' : undefined}
              onClick={handleLinkNav(item.id)}
            >
              {item.icon}
              <span>{item.mobileLabel}</span>
            </a>
          ))}
        </nav>

        {audio && <AudioMiniPlayer />}

        {toast && (
          <div className="toast-banner" role="status" aria-live="polite">
            {toast}
          </div>
        )}
      </div>

      {audio?.session.drawerOpen && (
        <Suspense fallback={null}>
          <AudioStudioDrawer />
        </Suspense>
      )}

      {confirmReset && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmReset(false);
          }}
        >
          <div
            ref={resetDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-progress-dialog-title"
            className="rcn-dialog-panel"
            style={{ maxWidth: 440 }}
          >
            <div className="dialog-head">
              <div>
                <span className="eyebrow" style={{ color: 'var(--bad)' }}>
                  Confirm Action
                </span>
                <h2 id="reset-progress-dialog-title" style={{ fontSize: 21, margin: 0 }}>
                  Erase all local study data?
                </h2>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close reset confirmation"
                onClick={() => setConfirmReset(false)}
              >
                <X size={16} />
              </button>
            </div>
            <div className="dialog-body">
              <p style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 16 }}>
                This clears your completed lessons, quiz scores, journal entries, verse notes,
                highlights, saved visuals, and Ask Teachers chat history on this device. This
                action cannot be undone.
              </p>
              <div className="chip-row" style={{ justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn secondary sm"
                  onClick={() => setConfirmReset(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn sm"
                  style={{
                    background: 'var(--bad)',
                    borderColor: 'var(--bad)',
                    color: 'var(--primary-ink)',
                  }}
                  onClick={() => {
                    resetProgress();
                    setConfirmReset(false);
                    showToast('Local progress reset');
                  }}
                >
                  Confirm reset
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
