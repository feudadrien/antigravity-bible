import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Home } from 'lucide-react';
import { ALL_LESSONS } from './data';
import { BOOK_BY_SLUG } from './data/bibleLoader';
import type { ActiveVideoState, CertificateRecord, NavTab } from './data/types';
import {
  type AppRoute,
  getActiveNavTab,
  getDocumentTitle,
  parseRoute,
  serializeRoute,
} from './router/router';
import { AudioReaderProvider, useOptionalAudioReader } from './state/AudioReaderContext';
import { StoreProvider, useStore } from './state/store';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeView } from './views/HomeView';

const AskTeachersView = lazy(() =>
  import('./views/AskTeachersView').then((m) => ({ default: m.AskTeachersView })),
);
const BibleView = lazy(() =>
  import('./views/BibleView').then((m) => ({ default: m.BibleView })),
);
const DevotionView = lazy(() =>
  import('./views/DevotionView').then((m) => ({ default: m.DevotionView })),
);
const ExploreView = lazy(() =>
  import('./views/ExploreView').then((m) => ({ default: m.ExploreView })),
);
const JournalView = lazy(() =>
  import('./views/JournalView').then((m) => ({ default: m.JournalView })),
);
const LessonView = lazy(() =>
  import('./views/LessonView').then((m) => ({ default: m.LessonView })),
);
const PathDetailView = lazy(() =>
  import('./views/PathDetailView').then((m) => ({ default: m.PathDetailView })),
);
const ReadingPlansView = lazy(() =>
  import('./views/ReadingPlansView').then((m) => ({ default: m.ReadingPlansView })),
);
const SchoolOfMinistryView = lazy(() =>
  import('./views/SchoolOfMinistryView').then((m) => ({ default: m.SchoolOfMinistryView })),
);
const WatchView = lazy(() =>
  import('./views/WatchView').then((m) => ({ default: m.WatchView })),
);
const ScriptureModal = lazy(() =>
  import('./components/ScriptureModal').then((m) => ({ default: m.ScriptureModal })),
);
const CertificateModal = lazy(() =>
  import('./components/CertificateModal').then((m) => ({ default: m.CertificateModal })),
);

const ROUTE_FALLBACK = (
  <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--muted)' }}>
    Loading…
  </div>
);

const CANONICAL_ORIGIN = 'https://antigravity-68c54.web.app';

interface BibleLocation {
  bookSlug: string;
  chapter: number;
  verse?: number;
}

const DEFAULT_BIBLE_LOCATION: BibleLocation = {
  bookSlug: 'john',
  chapter: 16,
};

const WatchAudioGuard: React.FC<{ isWatchRoute: boolean }> = ({ isWatchRoute }) => {
  const audio = useOptionalAudioReader();
  const pauseForExternalMedia = audio?.pauseForExternalMedia;
  useEffect(() => {
    if (isWatchRoute) {
      pauseForExternalMedia?.();
    }
  }, [isWatchRoute, pauseForExternalMedia]);
  return null;
};

function getRouteSectionLabel(route: AppRoute): string {
  switch (route.name) {
    case 'home':
      return 'Home';
    case 'devotion':
      return "Today's Word";
    case 'path':
      return 'Learning Path';
    case 'lesson':
      return 'Study Lesson';
    case 'som':
      return 'School of Ministry';
    case 'bible':
      return 'Study Bible';
    case 'explore':
      return 'Explore';
    case 'watch':
      return 'Watch Message';
    case 'ask':
      return 'Ask Teachers';
    case 'journal':
      return 'Study Journal';
    case 'plans':
      return 'Daily Practice';
    case 'not-found':
      return 'Page Not Found';
  }
}

function getDocumentDescription(route: AppRoute): string {
  switch (route.name) {
    case 'home':
      return "Guided learning paths, a daily word, RCN School of Ministry 2026, KJV Study Bible with Greek & Hebrew Strong's lexicon, and grounded Ask Teachers study companion.";
    case 'devotion':
      return route.isoDate
        ? `Daily Scripture reading, reflection, and prayer for ${route.isoDate} on RCN Academy.`
        : 'Daily Scripture reading, teaching reflection, and guided prayer on RCN Academy.';
    case 'path':
      return 'Structured Scripture learning path with ordered lessons, comprehension checks, and practical application on RCN Academy.';
    case 'lesson':
      return 'Interactive study lesson with grounded sermon teaching, Scripture references, and application prompts on RCN Academy.';
    case 'som':
      return route.dayNum
        ? `Day ${route.dayNum} sessions, transcripts, and study notes from RCN School of Ministry 2026.`
        : 'RCN School of Ministry 2026 archive with ordered sessions, transcripts, and study guides.';
    case 'bible': {
      const bookName =
        BOOK_BY_SLUG.get(route.bookSlug)?.name ??
        route.bookSlug
          .split('-')
          .filter(Boolean)
          .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
          .join(' ');
      const ref = `${bookName} ${route.chapter}${route.verse ? `:${route.verse}` : ''}`;
      return `Read ${ref} (KJV) with Greek & Hebrew Strong's word study, linked sermon teachings, and audio narration on RCN Academy.`;
    }
    case 'explore':
      return route.q
        ? `Search results for "${route.q}" across RCN Academy teachings, transcripts, and Scripture lessons.`
        : 'Explore indexed sermons, study lessons, and Scripture teachings across RCN Academy.';
    case 'watch':
      return 'Watch grounded teaching messages with synced transcripts and clickable Scripture references on RCN Academy.';
    case 'ask':
      return 'Ask Teachers study companion grounded in recorded RCN sermons, transcripts, and KJV Scripture.';
    case 'journal':
      return 'Your local study journal, verse highlights, saved teachings, and study plates on RCN Academy.';
    case 'plans':
      return 'Guided KJV Bible reading plans, progressive Scripture memory drills, and ambient guided prayer sessions on RCN Academy.';
    case 'not-found':
      return 'The requested page could not be found in RCN Academy.';
  }
}

function getCanonicalUrl(route: AppRoute): string {
  if (route.name === 'home') {
    return `${CANONICAL_ORIGIN}/`;
  }
  const serialized = serializeRoute(route);
  const path = serialized.startsWith('/') ? serialized : `/${serialized}`;
  return `${CANONICAL_ORIGIN}${path}`;
}

const AppContent: React.FC = () => {
  const { state, setLearnerName } = useStore();
  const [route, setRoute] = useState<AppRoute>(() =>
    parseRoute(window.location.pathname, window.location.search),
  );
  const routeRef = useRef<AppRoute>(route);
  const lastBibleLocationRef = useRef<BibleLocation>(
    route.name === 'bible'
      ? { bookSlug: route.bookSlug, chapter: route.chapter, verse: route.verse }
      : DEFAULT_BIBLE_LOCATION,
  );
  const [scriptureModalRef, setScriptureModalRef] = useState<string | null>(null);
  const [certificateModal, setCertificateModal] = useState<CertificateRecord | null>(null);
  const [dockedVideo, setDockedVideo] = useState<ActiveVideoState | null>(null);
  const [pendingAskPrompt, setPendingAskPrompt] = useState<string | null>(null);

  useEffect(() => {
    routeRef.current = route;
    if (route.name === 'bible') {
      lastBibleLocationRef.current = {
        bookSlug: route.bookSlug,
        chapter: route.chapter,
        verse: route.verse,
      };
    }
  }, [route]);

  const navigate = useCallback((nextRoute: AppRoute, replace = false) => {
    const prev = routeRef.current;
    const sameBibleChapter =
      prev.name === 'bible' &&
      nextRoute.name === 'bible' &&
      prev.bookSlug === nextRoute.bookSlug &&
      prev.chapter === nextRoute.chapter;

    routeRef.current = nextRoute;
    if (nextRoute.name === 'bible') {
      lastBibleLocationRef.current = {
        bookSlug: nextRoute.bookSlug,
        chapter: nextRoute.chapter,
        verse: nextRoute.verse,
      };
    }
    setRoute(nextRoute);
    const url = serializeRoute(nextRoute);
    if (replace) {
      window.history.replaceState(null, '', url);
    } else {
      window.history.pushState(null, '', url);
    }
    if (!sameBibleChapter) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const next = parseRoute(window.location.pathname, window.location.search);
      routeRef.current = next;
      setRoute(next);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.title = getDocumentTitle(route);

    let descMeta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!descMeta) {
      descMeta = document.createElement('meta');
      descMeta.name = 'description';
      document.head.appendChild(descMeta);
    }
    descMeta.content = getDocumentDescription(route);

    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.href = getCanonicalUrl(route);

    const existingRobots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (route.name === 'not-found') {
      if (existingRobots) {
        existingRobots.content = 'noindex';
      } else {
        const robotsMeta = document.createElement('meta');
        robotsMeta.name = 'robots';
        robotsMeta.content = 'noindex';
        document.head.appendChild(robotsMeta);
      }
    } else if (existingRobots) {
      existingRobots.remove();
    }
  }, [route]);

  useEffect(() => {
    if (route.name === 'home' && route.hash) {
      const target = document.getElementById(route.hash);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [route]);

  const activeNavTab = getActiveNavTab(route);

  const handleNavigateTab = (tab: NavTab) => {
    switch (tab) {
      case 'home':
        navigate({ name: 'home' });
        break;
      case 'som':
        navigate({ name: 'som' });
        break;
      case 'bible': {
        const last = lastBibleLocationRef.current;
        navigate({
          name: 'bible',
          bookSlug: last.bookSlug,
          chapter: last.chapter,
          verse: last.verse,
        });
        break;
      }
      case 'explore':
        navigate({ name: 'explore' });
        break;
      case 'ask':
        navigate({ name: 'ask', threadId: state.activeChatId || undefined });
        break;
      case 'journal':
        navigate({ name: 'journal' });
        break;
    }
  };

  const handleAskPrompt = (prompt: string) => {
    setPendingAskPrompt(prompt);
    navigate({ name: 'ask' });
  };

  const handleOpenWatch = (
    videoId: string,
    t?: number,
    origin?: { from?: 'ask' | 'bible' | 'explore' | 'som'; threadId?: string },
  ) => {
    setDockedVideo(null);
    navigate({
      name: 'watch',
      videoId,
      t,
      from: origin?.from,
      threadId: origin?.threadId,
    });
  };

  const handleAudioNavigateBible = useCallback(
    (bookSlug: string, chapter: number, verse?: number) => {
      navigate({ name: 'bible', bookSlug, chapter, verse });
    },
    [navigate],
  );

  const handleAudioNavigatePath = useCallback(
    (path: string) => {
      const [pathname, search = ''] = path.split('?');
      navigate(parseRoute(pathname, search ? `?${search}` : ''));
    },
    [navigate],
  );

  const routeKey = serializeRoute(route);

  return (
    <AudioReaderProvider
      onNavigateBible={handleAudioNavigateBible}
      onNavigatePath={handleAudioNavigatePath}
    >
      <WatchAudioGuard isWatchRoute={route.name === 'watch'} />
      <AppShell
        activeTab={activeNavTab}
        totalCurriculumLessons={ALL_LESSONS.length}
        activeDockedVideo={dockedVideo}
        onCloseDockedVideo={() => setDockedVideo(null)}
        onNavigateTab={handleNavigateTab}
        onOpenWatch={handleOpenWatch}
      >
        <ErrorBoundary
          sectionLabel={getRouteSectionLabel(route)}
          resetKey={routeKey}
          onReturnHome={() => navigate({ name: 'home' })}
        >
          <Suspense fallback={ROUTE_FALLBACK}>
            {route.name === 'home' && (
              <HomeView
                onOpenDevotion={(isoDate) => navigate({ name: 'devotion', isoDate })}
                onOpenPath={(pathId) => navigate({ name: 'path', pathId })}
                onOpenLesson={(pathId, lessonId) =>
                  navigate({ name: 'lesson', pathId, lessonId, step: 'learn' })
                }
                onOpenSom={(dayNum) => navigate({ name: 'som', dayNum })}
                onOpenCertificate={(cert) => setCertificateModal(cert)}
                onOpenPlans={(tab) => navigate({ name: 'plans', tab })}
              />
            )}

            {route.name === 'devotion' && (
              <DevotionView
                isoDate={route.isoDate}
                onSelectDate={(isoDate) => navigate({ name: 'devotion', isoDate })}
                onBackHome={() => navigate({ name: 'home' })}
                onOpenBible={(bookSlug, chapter, verse) =>
                  navigate({ name: 'bible', bookSlug, chapter, verse })
                }
                onOpenLesson={(pathId, lessonId) =>
                  navigate({ name: 'lesson', pathId, lessonId, step: 'learn' })
                }
                onAskPrompt={handleAskPrompt}
                onDockVideo={(vid) => setDockedVideo(vid)}
                onOpenWatch={handleOpenWatch}
              />
            )}

            {route.name === 'path' && (
              <PathDetailView
                pathId={route.pathId}
                onBackHome={() => navigate({ name: 'home' })}
                onOpenPath={(pathId) => navigate({ name: 'path', pathId })}
                onOpenLesson={(pathId, lessonId) =>
                  navigate({ name: 'lesson', pathId, lessonId, step: 'learn' })
                }
                onOpenWatch={handleOpenWatch}
                onOpenCertificate={(cert) => setCertificateModal(cert)}
              />
            )}

            {route.name === 'lesson' && (
              <LessonView
                pathId={route.pathId}
                lessonId={route.lessonId}
                step={route.step}
                onChangeStep={(step) =>
                  navigate({ name: 'lesson', pathId: route.pathId, lessonId: route.lessonId, step })
                }
                onSelectLesson={(pathId, lessonId, step = 'learn') =>
                  navigate({ name: 'lesson', pathId, lessonId, step })
                }
                onOpenPath={(pathId) => navigate({ name: 'path', pathId })}
                onOpenSom={() => navigate({ name: 'som' })}
                onOpenPlans={(tab) => navigate({ name: 'plans', tab })}
                onOpenScripture={(ref) => setScriptureModalRef(ref)}
                onAskPrompt={handleAskPrompt}
                onDockVideo={(vid) =>
                  setDockedVideo({
                    ...vid,
                    from: route.pathId === 'som-2026' ? 'som' : vid.from,
                  })
                }
                onOpenWatch={(vid, sec) =>
                  handleOpenWatch(
                    vid,
                    sec,
                    route.pathId === 'som-2026' ? { from: 'som' } : undefined,
                  )
                }
                onOpenCertificate={(cert) => setCertificateModal(cert)}
              />
            )}

            {route.name === 'som' && (
              <SchoolOfMinistryView
                initialDayNum={route.dayNum}
                onOpenWatch={(vid, sec) => handleOpenWatch(vid, sec, { from: 'som' })}
                onOpenLesson={(pathId, lessonId) =>
                  navigate({ name: 'lesson', pathId, lessonId, step: 'learn' })
                }
                onOpenCertificate={(cert) => setCertificateModal(cert)}
                onOpenScripture={(ref) => setScriptureModalRef(ref)}
              />
            )}

            {route.name === 'bible' && (
              <BibleView
                bookSlug={route.bookSlug}
                chapter={route.chapter}
                selectedVerse={route.verse}
                selectedStrongs={route.strongsCode}
                onNavigateBible={(bookSlug, chapter, verse, strongsCode) =>
                  navigate({ name: 'bible', bookSlug, chapter, verse, strongsCode })
                }
                onOpenLesson={(pathId, lessonId) =>
                  navigate({ name: 'lesson', pathId, lessonId, step: 'learn' })
                }
                onAskPrompt={handleAskPrompt}
                onDockVideo={(vid) => setDockedVideo({ ...vid, from: 'bible' })}
                onOpenWatch={(vid, sec) => handleOpenWatch(vid, sec, { from: 'bible' })}
                onOpenScripture={(ref) => setScriptureModalRef(ref)}
                onOpenJournalVisuals={() => navigate({ name: 'journal', tab: 'visuals' })}
                onOpenPlans={(tab) => navigate({ name: 'plans', tab })}
              />
            )}

            {route.name === 'explore' && (
              <ExploreView
                initialQuery={route.q}
                initialTeacher={route.teacher}
                initialFormat={route.format}
                initialKind={route.kind}
                initialTab={route.tab}
                onUpdateExploreUrl={(params) =>
                  navigate({ name: 'explore', ...params }, true)
                }
                onOpenWatch={handleOpenWatch}
                onOpenPath={(pathId) => navigate({ name: 'path', pathId })}
                onOpenLesson={(pathId, lessonId) =>
                  navigate({ name: 'lesson', pathId, lessonId, step: 'learn' })
                }
                onOpenBible={(bookSlug, chapter, verse) =>
                  navigate({ name: 'bible', bookSlug, chapter, verse })
                }
                onAskPrompt={handleAskPrompt}
              />
            )}

            {route.name === 'watch' && (
              <WatchView
                videoId={route.videoId}
                initialSeconds={route.t}
                originFrom={route.from}
                onBackOrigin={() => {
                  if (route.from === 'som') {
                    navigate({ name: 'som' });
                  } else if (route.from === 'ask') {
                    navigate({
                      name: 'ask',
                      threadId: route.threadId || state.activeChatId || undefined,
                    });
                  } else if (route.from === 'bible') {
                    const last = lastBibleLocationRef.current;
                    navigate({
                      name: 'bible',
                      bookSlug: last.bookSlug,
                      chapter: last.chapter,
                      verse: last.verse,
                    });
                  } else {
                    navigate({ name: 'explore' });
                  }
                }}
                onOpenLesson={(pathId, lessonId) =>
                  navigate({ name: 'lesson', pathId, lessonId, step: 'learn' })
                }
                onOpenScripture={(ref) => setScriptureModalRef(ref)}
                onAskPrompt={handleAskPrompt}
              />
            )}

            {route.name === 'ask' && (
              <AskTeachersView
                threadId={route.threadId}
                pendingPrompt={pendingAskPrompt}
                onClearPendingPrompt={() => setPendingAskPrompt(null)}
                onSelectThread={(threadId) => navigate({ name: 'ask', threadId }, true)}
                onOpenScripture={(ref) => setScriptureModalRef(ref)}
                onOpenLesson={(pathId, lessonId) =>
                  navigate({ name: 'lesson', pathId, lessonId, step: 'learn' })
                }
                onOpenWatch={(vid, sec, threadId) =>
                  handleOpenWatch(vid, sec, { from: 'ask', threadId })
                }
                onDockVideo={(vid) => setDockedVideo(vid)}
              />
            )}

            {route.name === 'journal' && (
              <JournalView
                initialTab={route.tab}
                initialQuery={route.q}
                onOpenBible={(bookSlug, chapter, verse) =>
                  navigate({ name: 'bible', bookSlug, chapter, verse })
                }
                onOpenLesson={(pathId, lessonId) =>
                  navigate({ name: 'lesson', pathId, lessonId, step: 'learn' })
                }
                onOpenDevotion={(isoDate) => navigate({ name: 'devotion', isoDate })}
                onOpenWatch={handleOpenWatch}
                onOpenAsk={() => navigate({ name: 'ask' })}
                onOpenCertificate={(cert) => setCertificateModal(cert)}
              />
            )}

            {route.name === 'plans' && (
              <ReadingPlansView
                initialTab={route.tab}
                onOpenBible={(bookSlug, chapter, verse) =>
                  navigate({ name: 'bible', bookSlug, chapter, verse })
                }
                onBackHome={() => navigate({ name: 'home' })}
              />
            )}

            {route.name === 'not-found' && (
              <div style={{ maxWidth: 600, margin: '48px auto' }}>
                <div className="card" style={{ padding: '28px 26px' }}>
                  <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                    404 · Page Not Found
                  </span>
                  <h1 style={{ fontSize: 'clamp(26px, 3.6vw, 34px)', margin: '8px 0 10px' }}>
                    We couldn&apos;t find that page
                  </h1>
                  <p style={{ fontSize: 15.5, lineHeight: 1.65, color: 'var(--muted)', marginBottom: 18 }}>
                    The address{' '}
                    <code className="mono" style={{ fontSize: 13 }}>
                      {route.path}
                    </code>{' '}
                    does not match a lesson, passage, or study section in RCN Academy.
                  </p>
                  <div className="chip-row">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => navigate({ name: 'home' })}
                    >
                      <Home size={15} /> Return Home
                    </button>
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => {
                        const last = lastBibleLocationRef.current;
                        navigate({
                          name: 'bible',
                          bookSlug: last.bookSlug,
                          chapter: last.chapter,
                          verse: last.verse,
                        });
                      }}
                    >
                      Open Study Bible
                    </button>
                  </div>
                </div>
              </div>
            )}
          </Suspense>
        </ErrorBoundary>

        {scriptureModalRef && (
          <Suspense fallback={null}>
            <ScriptureModal
              scriptureRef={scriptureModalRef}
              onClose={() => setScriptureModalRef(null)}
              onOpenInBible={(bookSlug, chapter, verse) =>
                navigate({ name: 'bible', bookSlug, chapter, verse })
              }
            />
          </Suspense>
        )}

        {certificateModal && (
          <Suspense fallback={null}>
            <CertificateModal
              certificate={certificateModal}
              learnerName={state.learnerName}
              onChangeLearnerName={setLearnerName}
              onClose={() => setCertificateModal(null)}
            />
          </Suspense>
        )}
      </AppShell>
    </AudioReaderProvider>
  );
};

export function App() {
  return (
    <ErrorBoundary sectionLabel="RCN Academy">
      <StoreProvider>
        <AppContent />
      </StoreProvider>
    </ErrorBoundary>
  );
}

export default App;
