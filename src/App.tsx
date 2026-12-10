import React, { useCallback, useEffect, useState } from 'react';
import { ALL_LESSONS } from './data';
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
import { CertificateModal } from './components/CertificateModal';
import { ScriptureModal } from './components/ScriptureModal';
import { AskTeachersView } from './views/AskTeachersView';
import { BibleView } from './views/BibleView';
import { DevotionView } from './views/DevotionView';
import { ExploreView } from './views/ExploreView';
import { HomeView } from './views/HomeView';
import { JournalView } from './views/JournalView';
import { LessonView } from './views/LessonView';
import { PathDetailView } from './views/PathDetailView';
import { SchoolOfMinistryView } from './views/SchoolOfMinistryView';
import { WatchView } from './views/WatchView';

const WatchAudioGuard: React.FC<{ isWatchRoute: boolean }> = ({ isWatchRoute }) => {
  const audio = useOptionalAudioReader();
  useEffect(() => {
    if (isWatchRoute) {
      audio?.pauseForExternalMedia();
    }
  }, [isWatchRoute, audio]);
  return null;
};

const AppContent: React.FC = () => {
  const { state, setLearnerName } = useStore();
  const [route, setRoute] = useState<AppRoute>(() =>
    parseRoute(window.location.pathname, window.location.search),
  );
  const [scriptureModalRef, setScriptureModalRef] = useState<string | null>(null);
  const [certificateModal, setCertificateModal] = useState<CertificateRecord | null>(null);
  const [dockedVideo, setDockedVideo] = useState<ActiveVideoState | null>(null);
  const [pendingAskPrompt, setPendingAskPrompt] = useState<string | null>(null);

  const navigate = useCallback((nextRoute: AppRoute, replace = false) => {
    setRoute(nextRoute);
    const url = serializeRoute(nextRoute);
    if (replace) {
      window.history.replaceState(null, '', url);
    } else {
      window.history.pushState(null, '', url);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRoute(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.title = getDocumentTitle(route);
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
      case 'bible':
        navigate({ name: 'bible', bookSlug: 'john', chapter: 16 });
        break;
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
    origin?: { from?: 'ask' | 'bible' | 'explore'; threadId?: string },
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

  return (
    <AudioReaderProvider onNavigateBible={handleAudioNavigateBible}>
      <WatchAudioGuard isWatchRoute={route.name === 'watch'} />
      <AppShell
        activeTab={activeNavTab}
        totalCurriculumLessons={ALL_LESSONS.length}
        activeDockedVideo={dockedVideo}
        onCloseDockedVideo={() => setDockedVideo(null)}
        onNavigateTab={handleNavigateTab}
        onOpenWatch={handleOpenWatch}
      >
      {route.name === 'home' && (
        <HomeView
          onOpenDevotion={(isoDate) => navigate({ name: 'devotion', isoDate })}
          onOpenPath={(pathId) => navigate({ name: 'path', pathId })}
          onOpenLesson={(pathId, lessonId) =>
            navigate({ name: 'lesson', pathId, lessonId, step: 'learn' })
          }
          onOpenSom={(dayNum) => navigate({ name: 'som', dayNum })}
          onOpenCertificate={(cert) => setCertificateModal(cert)}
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
          onOpenScripture={(ref) => setScriptureModalRef(ref)}
          onAskPrompt={handleAskPrompt}
          onDockVideo={(vid) => setDockedVideo(vid)}
          onOpenWatch={handleOpenWatch}
          onOpenCertificate={(cert) => setCertificateModal(cert)}
        />
      )}

      {route.name === 'som' && (
        <SchoolOfMinistryView
          initialDayNum={route.dayNum}
          onOpenWatch={handleOpenWatch}
          onOpenLesson={(pathId, lessonId) =>
            navigate({ name: 'lesson', pathId, lessonId, step: 'learn' })
          }
          onOpenCertificate={(cert) => setCertificateModal(cert)}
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
            if (route.from === 'ask') {
              navigate({ name: 'ask', threadId: route.threadId || state.activeChatId || undefined });
            } else if (route.from === 'bible') {
              navigate({ name: 'bible', bookSlug: 'john', chapter: 16 });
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

      <ScriptureModal
        scriptureRef={scriptureModalRef}
        onClose={() => setScriptureModalRef(null)}
        onOpenInBible={(bookSlug, chapter, verse) =>
          navigate({ name: 'bible', bookSlug, chapter, verse })
        }
      />

      <CertificateModal
        certificate={certificateModal}
        learnerName={state.learnerName}
        onChangeLearnerName={setLearnerName}
        onClose={() => setCertificateModal(null)}
      />
      </AppShell>
    </AudioReaderProvider>
  );
};

export function App() {
  return (
    <StoreProvider>
      <AppContent />
    </StoreProvider>
  );
}

export default App;
