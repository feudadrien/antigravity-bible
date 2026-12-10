import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Frame,
  Headphones,
  Layers,
  MapPin,
  MessageSquare,
  Pause,
  Play,
  Search,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import {
  BIBLE_TEACHINGS_MAP,
  WELL_KNOWN_PASSAGES,
  buildYoutubeWatchUrl,
  formatSeconds,
  getChapterRangePills,
  getCuratedFallbackChapterIndex,
  getLessonById,
  getPassagesForVerse,
  getTaughtChaptersMap,
  isVerseTaughtInMap,
} from '../data';
import {
  BIBLE_BOOKS,
  BOOK_BY_SLUG,
  getCachedBibleTeachingsIndex,
  loadBibleBook,
  loadBibleTeachingsIndex,
  lookupStrongsEntry,
  parseScriptureRef,
} from '../data/bibleLoader';
import {
  buildDynamicBookTimelineResource,
  buildDynamicChapterMapResource,
  getCachedGeoIndex,
  getCachedPeopleIndex,
  getCachedTimelineIndex,
  getCategoryLabel,
  getCuratedResourcesForChapter,
  getCuratedResourcesForVerse,
  getCuratedResourcesStartingAtVerse,
  getPeopleForChapter,
  getPeopleForVerse,
  getPlacesForChapter,
  getPlacesForVerse,
  getTimelineEventsForBook,
  loadBibleGeoIndex,
  loadBiblePeopleIndex,
  loadBibleTimelineIndex,
} from '../data/resourcesLoader';
import type {
  ActiveVideoState,
  BibleBookData,
  BibleGeoIndexFile,
  BiblePeopleIndexFile,
  BibleTeachingsIndexFile,
  BibleTimelineIndexFile,
  BibleVerse,
  CuratedStudyResource,
  HighlightCategory,
  PhraseHighlight,
  StrongsEntry,
  StudyResourceCategory,
} from '../data/types';
import { type BibleSearchHit, searchBibleVerses } from '../services/searchClient';
import {
  fetchAllSharedStudyPlates,
  fetchSharedStudyPlatesForChapter,
} from '../services/sharedStudyPlateStore';
import { useOptionalAudioReader } from '../state/AudioReaderContext';
import { useStore } from '../state/store';
import { GenerateStudyPlateModal } from '../components/GenerateStudyPlateModal';
import { StudyPlateThumb } from '../components/StudyPlateThumb';
import {
  type ActiveStudyResourceItem,
  StudyResourceModal,
} from '../components/StudyResourceModal';
import { StudyResourcesDrawer } from '../components/StudyResourcesDrawer';
import { VideoPlayer } from '../components/VideoPlayer';

interface BibleViewProps {
  bookSlug: string;
  chapter: number;
  selectedVerse?: number;
  selectedStrongs?: string;
  onNavigateBible: (bookSlug: string, chapter: number, verse?: number, strongsCode?: string) => void;
  onOpenLesson: (pathId: string, lessonId: string) => void;
  onAskPrompt: (prompt: string) => void;
  onDockVideo: (video: ActiveVideoState) => void;
  onOpenWatch: (videoId: string, seconds?: number) => void;
  onOpenScripture?: (ref: string) => void;
  onOpenJournalVisuals?: () => void;
}

const HL_META: { id: HighlightCategory; label: string; color: string }[] = [
  { id: 'promises', label: 'Promises', color: 'var(--hl-promises-line)' },
  { id: 'life', label: 'Life', color: 'var(--hl-life-line)' },
  { id: 'warning', label: 'Warning', color: 'var(--hl-warning-line)' },
  { id: 'study', label: 'Study', color: 'var(--hl-study-line)' },
];

function renderVerseWithPhraseMarks(
  verse: BibleVerse,
  phrases: PhraseHighlight[],
  wordStudyEnabled: boolean,
  activeStrongsCode: string | undefined,
  onSelectWord: (code: string, surfaceWord: string, verseNum: number) => void,
) {
  if (wordStudyEnabled && verse.tokens && verse.tokens.length > 0) {
    return verse.tokens.map((tok, idx) => {
      const code = tok.s?.[0];
      if (!code) return <React.Fragment key={idx}>{tok.t}</React.Fragment>;
      const active = activeStrongsCode === code;
      return (
        <button
          key={idx}
          type="button"
          className={`bb-word ${active ? 'active' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            onSelectWord(code, tok.t.trim(), verse.v);
          }}
        >
          {tok.t}
        </button>
      );
    });
  }

  if (phrases.length === 0) return verse.text;

  // Render sorted phrase highlight spans cleanly
  const text = verse.text;
  const ranges: { start: number; end: number; category: HighlightCategory }[] = [];
  for (const ph of phrases) {
    let s = ph.startOffset;
    let e = ph.endOffset;
    if (s == null || e == null || s < 0 || e > text.length) {
      const foundIdx = text.indexOf(ph.text);
      if (foundIdx >= 0) {
        s = foundIdx;
        e = foundIdx + ph.text.length;
      }
    }
    if (s != null && e != null && e > s) {
      ranges.push({ start: s, end: e, category: ph.category });
    }
  }
  if (ranges.length === 0) return text;
  ranges.sort((a, b) => a.start - b.start);

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  ranges.forEach((r, idx) => {
    if (r.start < cursor) return;
    if (r.start > cursor) nodes.push(text.slice(cursor, r.start));
    nodes.push(
      <mark key={idx} className={`bb-phrase-mark bb-phrase-mark--${r.category}`}>
        {text.slice(r.start, r.end)}
      </mark>,
    );
    cursor = r.end;
  });
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

export const BibleView: React.FC<BibleViewProps> = ({
  bookSlug,
  chapter,
  selectedVerse,
  selectedStrongs,
  onNavigateBible,
  onOpenLesson,
  onAskPrompt,
  onDockVideo,
  onOpenWatch,
  onOpenScripture,
}) => {
  const {
    state,
    setBiblePreferences,
    setVerseHighlight,
    addPhraseHighlight,
    removePhraseHighlight,
    saveVerseNote,
    deleteVerseNote,
    saveCustomStudyResource,
    mergeSharedStudyResources,
    showToast,
  } = useStore();
  const audio = useOptionalAudioReader();

  const bookMeta = BOOK_BY_SLUG.get(bookSlug) || BOOK_BY_SLUG.get('john')!;
  const safeChapter = Math.min(Math.max(1, chapter), bookMeta.chapters);
  const chapterId = `${bookMeta.slug}-${safeChapter}`;

  const isAudioOnThisChapter = Boolean(
    audio &&
      audio.session.status !== 'idle' &&
      audio.session.bookSlug === bookMeta.slug &&
      audio.session.chapter === safeChapter,
  );
  const isAudioPlayingHere = Boolean(
    isAudioOnThisChapter &&
      (audio?.session.status === 'playing' ||
        audio?.session.status === 'synthesizing' ||
        audio?.session.status === 'loading-script'),
  );
  const speakingVerseNum = isAudioOnThisChapter ? audio?.session.activeVerse ?? null : null;

  useEffect(() => {
    if (!isAudioPlayingHere || !speakingVerseNum || !audio?.preferences.autoScrollVerse) return;
    const el = document.querySelector(`[data-bible-verse="${chapterId}:${speakingVerseNum}"]`);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [isAudioPlayingHere, speakingVerseNum, chapterId, audio?.preferences.autoScrollVerse]);

  const [bookData, setBookData] = useState<BibleBookData | null>(null);
  const [loadingBook, setLoadingBook] = useState(true);
  const [teachingsIndex, setTeachingsIndex] = useState<BibleTeachingsIndexFile | null>(() =>
    getCachedBibleTeachingsIndex(),
  );
  const [geoIndex, setGeoIndex] = useState<BibleGeoIndexFile | null>(() => getCachedGeoIndex());
  const [peopleIndex, setPeopleIndex] = useState<BiblePeopleIndexFile | null>(() =>
    getCachedPeopleIndex(),
  );
  const [timelineIndex, setTimelineIndex] = useState<BibleTimelineIndexFile | null>(() =>
    getCachedTimelineIndex(),
  );

  const [activeVerseNum, setActiveVerseNum] = useState<number>(selectedVerse || 1);
  const [sidebarTab, setSidebarTab] = useState<'teaching' | 'visuals' | 'word'>(
    selectedStrongs ? 'word' : 'teaching',
  );
  const [teacherFilter, setTeacherFilter] = useState<string>('All');
  const [showAllTeachings, setShowAllTeachings] = useState<boolean>(false);
  const [openCompanionClips, setOpenCompanionClips] = useState<Record<string, boolean>>({});
  const [strongsEntry, setStrongsEntry] = useState<StrongsEntry | null>(null);
  const [selectedSurfaceWord, setSelectedSurfaceWord] = useState<string>('');
  const [loadingStrongs, setLoadingStrongs] = useState(false);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerBookFilter, setPickerBookFilter] = useState('');
  const [pickerBookSlug, setPickerBookSlug] = useState<string | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<'whole' | 'OT' | 'NT' | string>('whole');
  const [searchHits, setSearchHits] = useState<BibleSearchHit[]>([]);
  const [searchTotal, setSearchTotal] = useState(0);
  const [searching, setSearching] = useState(false);

  const [resourcesDrawerOpen, setResourcesDrawerOpen] = useState(false);
  const [resourcesInitialCat, setResourcesInitialCat] = useState<StudyResourceCategory | null>(
    null,
  );
  const [activeResource, setActiveResource] = useState<ActiveStudyResourceItem | null>(null);
  const [resourceOpenedFromDrawer, setResourceOpenedFromDrawer] = useState(false);
  const [generatePlateOpen, setGeneratePlateOpen] = useState(false);
  const [generatePlateFocus, setGeneratePlateFocus] = useState('');

  const [noteDraft, setNoteDraft] = useState('');
  const [selectedPhrase, setSelectedPhrase] = useState<{
    verseNum: number;
    text: string;
    startOffset?: number;
    endOffset?: number;
  } | null>(null);

  const taughtMap = useMemo(() => getTaughtChaptersMap(), []);

  useEffect(() => {
    let active = true;
    if (!teachingsIndex) {
      loadBibleTeachingsIndex()
        .then((idx) => {
          if (active) setTeachingsIndex(idx);
        })
        .catch(() => {
          // Graceful fallback to curated notes + compact map if offline before first cache
        });
    }
    if (!geoIndex) {
      loadBibleGeoIndex()
        .then((idx) => {
          if (active) setGeoIndex(idx);
        })
        .catch(() => {});
    }
    if (!peopleIndex) {
      loadBiblePeopleIndex()
        .then((idx) => {
          if (active) setPeopleIndex(idx);
        })
        .catch(() => {});
    }
    if (!timelineIndex) {
      loadBibleTimelineIndex()
        .then((idx) => {
          if (active) setTimelineIndex(idx);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [teachingsIndex, geoIndex, peopleIndex, timelineIndex]);

  // Hydrate shared Cloud Firestore Study Bible plates for the current chapter
  useEffect(() => {
    let active = true;
    fetchSharedStudyPlatesForChapter(chapterId)
      .then((shared) => {
        if (active && shared.length > 0) {
          mergeSharedStudyResources(shared);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [chapterId, mergeSharedStudyResources]);

  // Hydrate full shared Study Bible library when opening the Resources drawer
  useEffect(() => {
    if (!resourcesDrawerOpen) return;
    let active = true;
    fetchAllSharedStudyPlates(120)
      .then((shared) => {
        if (active && shared.length > 0) {
          mergeSharedStudyResources(shared);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [resourcesDrawerOpen, mergeSharedStudyResources]);

  const chapterCuratedResources = useMemo(
    () => getCuratedResourcesForChapter(chapterId, state.customStudyResources),
    [chapterId, state.customStudyResources],
  );
  const verseCuratedResources = useMemo(
    () => getCuratedResourcesForVerse(chapterId, activeVerseNum, state.customStudyResources),
    [chapterId, activeVerseNum, state.customStudyResources],
  );
  const chapterPlaces = useMemo(
    () => getPlacesForChapter(chapterId, geoIndex),
    [chapterId, geoIndex],
  );
  const versePlaces = useMemo(
    () => getPlacesForVerse(chapterId, activeVerseNum, geoIndex),
    [chapterId, activeVerseNum, geoIndex],
  );
  const versePlaceIdSet = useMemo(() => new Set(versePlaces.map((p) => p.id)), [versePlaces]);
  const chapterPeople = useMemo(
    () => getPeopleForChapter(chapterId, peopleIndex),
    [chapterId, peopleIndex],
  );
  const versePeople = useMemo(
    () => getPeopleForVerse(chapterId, activeVerseNum, peopleIndex),
    [chapterId, activeVerseNum, peopleIndex],
  );
  const bookEvents = useMemo(
    () => getTimelineEventsForBook(bookMeta.slug, timelineIndex),
    [bookMeta.slug, timelineIndex],
  );
  const dynamicChapterMap = useMemo(
    () =>
      buildDynamicChapterMapResource(
        chapterId,
        bookMeta.name,
        safeChapter,
        chapterPlaces,
        versePlaces,
      ),
    [chapterId, bookMeta.name, safeChapter, chapterPlaces, versePlaces],
  );
  const dynamicBookTimeline = useMemo(
    () => buildDynamicBookTimelineResource(bookMeta.slug, bookMeta.name, chapterId, bookEvents),
    [bookMeta.slug, bookMeta.name, chapterId, bookEvents],
  );

  // Ordered visual study plates for the active verse + chapter (curated first, then auto-atlas & chronology)
  const chapterVisualResources = useMemo<CuratedStudyResource[]>(() => {
    const out: CuratedStudyResource[] = [...chapterCuratedResources];
    const hasCuratedMap = out.some((r) => r.category === 'map');
    if (dynamicChapterMap && (!hasCuratedMap || chapterPlaces.length > 0)) {
      out.push(dynamicChapterMap);
    }
    const hasCuratedChart = out.some((r) => r.category === 'chart');
    if (dynamicBookTimeline && !hasCuratedChart) {
      out.push(dynamicBookTimeline);
    }
    return out;
  }, [chapterCuratedResources, dynamicChapterMap, chapterPlaces.length, dynamicBookTimeline]);

  // Featured visuals directly tied to the clicked verse (falls back cleanly to chapter map/plates if verse has places)
  const activeVerseVisualCards = useMemo<CuratedStudyResource[]>(() => {
    const list: CuratedStudyResource[] = [...verseCuratedResources];
    const hasMap = list.some((r) => r.category === 'map');
    if (!hasMap && versePlaces.length > 0) {
      const chMap = chapterCuratedResources.find((r) => r.category === 'map') || dynamicChapterMap;
      if (chMap) list.push(chMap);
    }
    return list;
  }, [verseCuratedResources, versePlaces.length, chapterCuratedResources, dynamicChapterMap]);

  const totalChapterVisualsCount =
    chapterVisualResources.length + (chapterPeople.length > 0 ? 1 : 0);

  const openResourceItem = (item: ActiveStudyResourceItem, fromDrawer = false) => {
    setResourceOpenedFromDrawer(fromDrawer);
    if (fromDrawer) setResourcesDrawerOpen(false);
    setActiveResource(item);
  };

  const handleOpenRefFromResource = (ref: string) => {
    if (onOpenScripture) {
      onOpenScripture(ref);
      return;
    }
    const parsed = parseScriptureRef(ref);
    if (parsed) {
      setActiveResource(null);
      onNavigateBible(parsed.bookSlug, parsed.chapter, parsed.verseStart ?? undefined);
    }
  };

  useEffect(() => {
    if (!pickerOpen && !searchOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPickerOpen(false);
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickerOpen, searchOpen]);

  useEffect(() => {
    let active = true;
    setLoadingBook(true);
    loadBibleBook(bookMeta.slug)
      .then((data) => {
        if (!active) return;
        setBookData(data);
      })
      .finally(() => {
        if (active) setLoadingBook(false);
      });
    return () => {
      active = false;
    };
  }, [bookMeta.slug]);

  useEffect(() => {
    if (selectedVerse) setActiveVerseNum(selectedVerse);
    else setActiveVerseNum(1);
  }, [bookMeta.slug, safeChapter, selectedVerse]);

  useEffect(() => {
    setTeacherFilter('All');
    setShowAllTeachings(false);
    setOpenCompanionClips({});
  }, [chapterId, activeVerseNum]);

  useEffect(() => {
    const key = `${chapterId}:${activeVerseNum}`;
    setNoteDraft(state.verseNotes[key]?.text || '');
  }, [chapterId, activeVerseNum, state.verseNotes]);

  useEffect(() => {
    if (!selectedStrongs) {
      setStrongsEntry(null);
      return;
    }
    let active = true;
    setLoadingStrongs(true);
    setSidebarTab('word');
    lookupStrongsEntry(selectedStrongs)
      .then((entry) => {
        if (active) setStrongsEntry(entry);
      })
      .finally(() => {
        if (active) setLoadingStrongs(false);
      });
    return () => {
      active = false;
    };
  }, [selectedStrongs]);

  const verses: BibleVerse[] = useMemo(
    () => bookData?.chapters[String(safeChapter)] || [],
    [bookData, safeChapter],
  );
  const compactChapter = BIBLE_TEACHINGS_MAP.chapters?.[chapterId];
  const chapterTeaching = useMemo(
    () => teachingsIndex?.chapters?.[chapterId] ?? getCuratedFallbackChapterIndex(chapterId),
    [teachingsIndex, chapterId],
  );
  const chapterSummary = chapterTeaching?.summary || compactChapter?.summary;
  const passagePills = useMemo(
    () => getChapterRangePills(chapterTeaching),
    [chapterTeaching],
  );

  const activeVerseKey = `${chapterId}:${activeVerseNum}`;
  const activeVerseObj = verses.find((v) => v.v === activeVerseNum) || verses[0];
  const activeVerseTeachings = useMemo(
    () => getPassagesForVerse(chapterTeaching, activeVerseNum, true),
    [chapterTeaching, activeVerseNum],
  );
  const teachersForActiveVerse = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of activeVerseTeachings) {
      counts.set(p.teacher, (counts.get(p.teacher) || 0) + 1);
    }
    return [...counts.entries()];
  }, [activeVerseTeachings]);
  const filteredActiveTeachings = useMemo(
    () =>
      teacherFilter === 'All'
        ? activeVerseTeachings
        : activeVerseTeachings.filter((p) => p.teacher === teacherFilter),
    [activeVerseTeachings, teacherFilter],
  );
  const visibleActiveTeachings = showAllTeachings
    ? filteredActiveTeachings
    : filteredActiveTeachings.slice(0, 3);
  const activeVerseHighlight = state.bibleHighlights[activeVerseKey];
  const activeVersePhrases = state.phraseHighlights.filter(
    (p) => p.verseKey === activeVerseKey,
  );

  const goPrevChapter = () => {
    if (safeChapter > 1) {
      onNavigateBible(bookMeta.slug, safeChapter - 1);
      return;
    }
    const idx = BIBLE_BOOKS.findIndex((b) => b.slug === bookMeta.slug);
    if (idx > 0) {
      const prevBook = BIBLE_BOOKS[idx - 1];
      onNavigateBible(prevBook.slug, prevBook.chapters);
    }
  };

  const goNextChapter = () => {
    if (safeChapter < bookMeta.chapters) {
      onNavigateBible(bookMeta.slug, safeChapter + 1);
      return;
    }
    const idx = BIBLE_BOOKS.findIndex((b) => b.slug === bookMeta.slug);
    if (idx >= 0 && idx < BIBLE_BOOKS.length - 1) {
      const nextBook = BIBLE_BOOKS[idx + 1];
      onNavigateBible(nextBook.slug, 1);
    }
  };

  const handleRunBibleSearch = async (qOverride?: string) => {
    const q = (qOverride ?? searchQuery).trim();
    if (!q) return;
    // Direct reference jump if user typed e.g. "Obadiah 1:17" or "John 3:16"
    const directRef = parseScriptureRef(q);
    if (directRef && directRef.verseStart) {
      setSearchOpen(false);
      onNavigateBible(directRef.bookSlug, directRef.chapter, directRef.verseStart);
      return;
    }

    setSearching(true);
    try {
      const res = await searchBibleVerses(q, searchScope, 60);
      setSearchHits(res.hits);
      setSearchTotal(res.totalMatches);
    } finally {
      setSearching(false);
    }
  };

  const handleVerseMouseUp = (verse: BibleVerse) => {
    if (typeof window === 'undefined' || !window.getSelection) return;
    const sel = window.getSelection();
    const raw = sel?.toString().trim();
    if (!raw || raw.length < 3 || raw.length > 240) {
      setSelectedPhrase(null);
      return;
    }
    const idx = verse.text.indexOf(raw);
    if (idx >= 0) {
      setActiveVerseNum(verse.v);
      setSelectedPhrase({
        verseNum: verse.v,
        text: raw,
        startOffset: idx,
        endOffset: idx + raw.length,
      });
    }
  };

  const fontSizePx =
    state.bibleFontSize === 'sm' ? 16 : state.bibleFontSize === 'lg' ? 21 : 18.5;

  const pickerFilteredBooks = BIBLE_BOOKS.filter((b) =>
    b.name.toLowerCase().includes(pickerBookFilter.trim().toLowerCase()),
  );
  const pickerSelectedBook = pickerBookSlug ? BOOK_BY_SLUG.get(pickerBookSlug) : null;

  const derivationRootCode = strongsEntry?.derivation?.match(/\b([GH]\d{1,5})\b/)?.[1];

  return (
    <div>
      {/* Bible Reader Toolbar */}
      <div className="card bb-tools">
        <div className="chip-row">
          <button
            type="button"
            className="icon-btn"
            aria-label="Previous chapter"
            onClick={goPrevChapter}
          >
            <ChevronLeft size={16} />
          </button>

          <button
            type="button"
            className="btn secondary sm"
            onClick={() => {
              setPickerBookSlug(bookMeta.slug);
              setPickerOpen(true);
            }}
          >
            <BookOpen size={14} />
            {bookMeta.name} {safeChapter}
          </button>

          <button
            type="button"
            className="icon-btn"
            aria-label="Next chapter"
            onClick={goNextChapter}
          >
            <ChevronRight size={16} />
          </button>

          <button
            type="button"
            className="btn secondary sm"
            aria-label="Search the Bible"
            onClick={() => setSearchOpen(true)}
          >
            <Search size={14} /> Search KJV
          </button>

          <button
            type="button"
            className="btn secondary sm"
            aria-label="Open Study Bible Resources (Maps, Diagrams, Illustrations, Charts, Profiles)"
            onClick={() => {
              setResourcesInitialCat(null);
              setResourcesDrawerOpen(true);
            }}
          >
            <Compass size={14} /> Resources
          </button>

          {audio && (
            <button
              type="button"
              className={`btn secondary sm bb-listen-btn ${isAudioPlayingHere ? 'is-playing' : ''}`}
              aria-label={
                isAudioPlayingHere
                  ? `Pause audio reading of ${bookMeta.name} ${safeChapter}`
                  : `Listen to ${bookMeta.name} ${safeChapter} read aloud with music`
              }
              data-testid="bible-listen-btn"
              onClick={() => {
                if (isAudioOnThisChapter) {
                  audio.togglePlayPause();
                } else {
                  void audio.playBibleChapter(bookMeta.slug, safeChapter, activeVerseNum || 1);
                }
              }}
            >
              {isAudioPlayingHere ? <Pause size={14} /> : <Headphones size={14} />}
              <span>{isAudioPlayingHere ? 'Listening' : 'Listen'}</span>
            </button>
          )}

          <span className="pill-badge mono">KJV</span>
        </div>

        <div className="chip-row">
          <button
            type="button"
            className={`chip ${state.showTeachings ? 'gold' : ''}`}
            aria-pressed={state.showTeachings}
            onClick={() => setBiblePreferences({ showTeachings: !state.showTeachings })}
          >
            Apostles&apos; Teachings
          </button>
          <button
            type="button"
            className={`chip ${state.showStudyVisuals ? 'active' : ''}`}
            aria-pressed={state.showStudyVisuals}
            onClick={() => setBiblePreferences({ showStudyVisuals: !state.showStudyVisuals })}
          >
            Study visuals
          </button>
          <button
            type="button"
            className={`chip ${state.showWordStudy ? 'active' : ''}`}
            aria-pressed={state.showWordStudy}
            onClick={() => setBiblePreferences({ showWordStudy: !state.showWordStudy })}
          >
            Word study
          </button>

          <div className="chip-row" aria-label="Reading comfort settings">
            {(['sm', 'md', 'lg'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                className={`chip ${state.bibleFontSize === sz ? 'active' : ''}`}
                style={{ padding: '4px 8px', fontSize: 11.5 }}
                aria-label={`Font size ${sz.toUpperCase()}`}
                onClick={() => setBiblePreferences({ bibleFontSize: sz })}
              >
                {sz === 'sm' ? 'A-' : sz === 'md' ? 'A' : 'A+'}
              </button>
            ))}
            <button
              type="button"
              className="chip"
              style={{ padding: '4px 9px', fontSize: 11.5 }}
              onClick={() =>
                setBiblePreferences({
                  bibleLayout: state.bibleLayout === 'verse' ? 'paragraph' : 'verse',
                })
              }
            >
              {state.bibleLayout === 'verse' ? 'Verse lines' : 'Paragraph'}
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-Column Reader & Sticky Study Sidebar */}
      <div className="bb-layout">
        <article>
          <div style={{ marginBottom: 18 }}>
            <span className="eyebrow">
              {bookMeta.testament === 'OT' ? 'Old Testament' : 'New Testament'} · Chapter{' '}
              {safeChapter} of {bookMeta.chapters}
            </span>
            <h1 style={{ fontSize: 'clamp(30px, 4vw, 40px)', marginTop: 4 }}>
              {bookMeta.name} {safeChapter}
            </h1>
            {chapterSummary && (
              <p style={{ color: 'var(--muted)', fontSize: 15, marginTop: 6 }}>
                {chapterSummary}
              </p>
            )}
          </div>

          {state.showTeachings && passagePills.length > 0 && (
            <div
              className="card"
              style={{
                padding: '12px 16px',
                marginBottom: 18,
                background: 'var(--gold-soft)',
                borderColor: 'var(--gold)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                  Taught in this chapter
                </span>
                <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  {chapterTeaching?.passages.length || compactChapter?.count || passagePills.length}{' '}
                  {(chapterTeaching?.passages.length || 0) === 1 ? 'teaching' : 'teachings'}
                </span>
              </div>
              <div className="chip-row" style={{ marginTop: 8 }}>
                {passagePills.map((pill) => {
                  const isActivePill = pill.isWholeChapter
                    ? activeVerseTeachings.some((p) => p.verseStart == null)
                    : pill.verseStart != null &&
                      activeVerseNum >= pill.verseStart &&
                      activeVerseNum <= (pill.verseEnd ?? pill.verseStart);
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      className={`chip ${isActivePill ? 'active' : ''}`}
                      onClick={() => {
                        const targetVerse = pill.verseStart ?? 1;
                        setActiveVerseNum(targetVerse);
                        setSidebarTab('teaching');
                        onNavigateBible(bookMeta.slug, safeChapter, targetVerse, selectedStrongs);
                      }}
                    >
                      <span>{pill.label}</span>
                      {pill.count > 1 && (
                        <span className="mono" style={{ opacity: 0.72, fontSize: 11 }}>
                          ·{pill.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {loadingBook ? (
            <p style={{ color: 'var(--muted)' }}>Loading {bookMeta.name} {safeChapter}...</p>
          ) : state.bibleLayout === 'paragraph' ? (
            <div
              className="card"
              style={{ padding: 24, fontFamily: 'var(--serif)', fontSize: fontSizePx, lineHeight: 1.78 }}
            >
              {verses.map((v) => {
                const isTaught = state.showTeachings && isVerseTaughtInMap(chapterId, v.v);
                const isSpeaking = speakingVerseNum === v.v;
                const hl = state.bibleHighlights[`${chapterId}:${v.v}`];
                const ph = state.phraseHighlights.filter((p) => p.verseKey === `${chapterId}:${v.v}`);
                return (
                  <span
                    key={v.v}
                    data-bible-verse={`${chapterId}:${v.v}`}
                    onClick={() => {
                      setActiveVerseNum(v.v);
                      setSidebarTab('teaching');
                      if (isAudioPlayingHere && audio) {
                        audio.jumpToVerse(v.v);
                      }
                    }}
                    onMouseUp={() => handleVerseMouseUp(v)}
                    style={{
                      background: hl ? `var(--hl-${hl}-bg)` : undefined,
                      cursor: 'pointer',
                      borderRadius: 4,
                      padding: '1px 2px',
                    }}
                    className={`${isTaught ? 'bb-taught-line' : ''} ${isSpeaking ? 'bb-verse--speaking-inline' : ''}`}
                  >
                    <sup className="bb-vnum">{v.v}</sup>
                    {renderVerseWithPhraseMarks(
                      v,
                      ph,
                      state.showWordStudy,
                      selectedStrongs,
                      (code, word, vn) => {
                        setSelectedSurfaceWord(word);
                        setActiveVerseNum(vn);
                        onNavigateBible(bookMeta.slug, safeChapter, vn, code);
                      },
                    )}{' '}
                  </span>
                );
              })}
            </div>
          ) : (
            <div>
              {verses.map((v) => {
                const isSelected = activeVerseNum === v.v;
                const isSpeaking = speakingVerseNum === v.v;
                const isTaught = state.showTeachings && isVerseTaughtInMap(chapterId, v.v);
                const hl = state.bibleHighlights[`${chapterId}:${v.v}`];
                const hasNote = Boolean(state.verseNotes[`${chapterId}:${v.v}`]);
                const ph = state.phraseHighlights.filter((p) => p.verseKey === `${chapterId}:${v.v}`);
                const vCurated = state.showStudyVisuals
                  ? getCuratedResourcesStartingAtVerse(chapterId, v.v, state.customStudyResources)
                  : [];
                const vPlaces = state.showStudyVisuals
                  ? getPlacesForVerse(chapterId, v.v, geoIndex)
                  : [];
                const primaryCurated = vCurated[0];
                const showGeoBadge =
                  state.showStudyVisuals && !primaryCurated && vPlaces.length > 0 && Boolean(dynamicChapterMap);

                return (
                  <div
                    key={v.v}
                    data-bible-verse={`${chapterId}:${v.v}`}
                    className={`bb-verse ${isSelected ? 'selected' : ''} ${isSpeaking ? 'bb-verse--speaking' : ''} ${hl ? `hl-${hl}` : ''}`}
                    style={{ fontFamily: 'var(--serif)', fontSize: fontSizePx, lineHeight: 1.66 }}
                    onClick={() => {
                      setActiveVerseNum(v.v);
                      if (isAudioPlayingHere && audio) {
                        audio.jumpToVerse(v.v);
                      }
                    }}
                    onMouseUp={() => handleVerseMouseUp(v)}
                  >
                    <span className="bb-vnum">{v.v}</span>
                    <span className={isTaught ? 'bb-taught-line' : ''}>
                      {renderVerseWithPhraseMarks(
                        v,
                        ph,
                        state.showWordStudy,
                        selectedStrongs,
                        (code, word, vn) => {
                          setSelectedSurfaceWord(word);
                          setActiveVerseNum(vn);
                          onNavigateBible(bookMeta.slug, safeChapter, vn, code);
                        },
                      )}
                    </span>
                    {isSpeaking && audio && (
                      <span
                        className="bb-speaking-badge"
                        data-testid="bible-speaking-badge"
                        title={`Currently reading aloud (${audio.session.activeSpeaker})`}
                      >
                        <Volume2 size={11} />
                        <span>{audio.session.activeSpeaker}</span>
                      </span>
                    )}
                    {primaryCurated && (
                      <button
                        type="button"
                        className="bb-visual-pill"
                        title={`Open ${getCategoryLabel(primaryCurated.category)}: ${primaryCurated.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveVerseNum(v.v);
                          openResourceItem({ kind: 'curated', resource: primaryCurated }, false);
                        }}
                      >
                        {primaryCurated.category === 'illustration' ? (
                          <Frame size={11} />
                        ) : primaryCurated.category === 'diagram' ? (
                          <Layers size={11} />
                        ) : primaryCurated.category === 'map' ? (
                          <Compass size={11} />
                        ) : (
                          <BarChart3 size={11} />
                        )}
                        <span>
                          {primaryCurated.category === 'illustration'
                            ? 'Illustration'
                            : primaryCurated.category === 'diagram'
                              ? 'Diagram'
                              : primaryCurated.category === 'map'
                                ? 'Map'
                                : 'Timeline'}
                        </span>
                      </button>
                    )}
                    {showGeoBadge && dynamicChapterMap && (
                      <button
                        type="button"
                        className="bb-visual-pill bb-visual-pill--map"
                        title={`Map sites in v.${v.v}: ${vPlaces.map((p) => p.name).join(', ')}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveVerseNum(v.v);
                          openResourceItem({ kind: 'curated', resource: dynamicChapterMap }, false);
                        }}
                      >
                        <MapPin size={11} />
                        <span>{vPlaces[0].name}</span>
                      </button>
                    )}
                    {hasNote && (
                      <span
                        className="pill-badge pill-badge--primary"
                        style={{ marginLeft: 8, verticalAlign: 'middle' }}
                      >
                        Note
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginTop: 28,
              paddingTop: 16,
              borderTop: '1px solid var(--line)',
            }}
          >
            <button type="button" className="btn secondary sm" onClick={goPrevChapter}>
              ‹ Previous chapter
            </button>
            <button type="button" className="btn secondary sm" onClick={goNextChapter}>
              Next chapter ›
            </button>
          </div>
        </article>

        {/* Right Sticky Study Sidebar */}
        <aside className="sticky-aside">
          <div className="card" style={{ padding: 18 }}>
            <div className="chip-row" role="tablist" style={{ marginBottom: 14, gap: 6 }}>
              <button
                type="button"
                role="tab"
                aria-selected={sidebarTab === 'teaching'}
                className={`chip ${sidebarTab === 'teaching' ? 'active' : ''}`}
                style={{ padding: '6px 10px', fontSize: 12.5 }}
                onClick={() => setSidebarTab('teaching')}
              >
                From the teaching
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sidebarTab === 'visuals'}
                className={`chip ${sidebarTab === 'visuals' ? 'active' : ''}`}
                style={{ padding: '6px 10px', fontSize: 12.5 }}
                onClick={() => setSidebarTab('visuals')}
              >
                Visuals{totalChapterVisualsCount > 0 ? ` (${totalChapterVisualsCount})` : ''}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sidebarTab === 'word'}
                className={`chip ${sidebarTab === 'word' ? 'active' : ''}`}
                style={{ padding: '6px 10px', fontSize: 12.5 }}
                onClick={() => {
                  setSidebarTab('word');
                  if (!state.showWordStudy) {
                    setBiblePreferences({ showWordStudy: true });
                  }
                }}
              >
                Word study
              </button>
            </div>

            {sidebarTab === 'teaching' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <span className="eyebrow">Selected Verse</span>
                      <h3 style={{ fontSize: 22, marginTop: 2 }}>
                        {bookMeta.name} {safeChapter}:{activeVerseNum}
                      </h3>
                    </div>
                    {audio && (
                      <button
                        type="button"
                        className="btn secondary sm"
                        aria-label={`Listen starting from ${bookMeta.name} ${safeChapter}:${activeVerseNum}`}
                        data-testid="bible-listen-from-verse-btn"
                        onClick={() => {
                          if (isAudioOnThisChapter) {
                            audio.jumpToVerse(activeVerseNum);
                            if (!isAudioPlayingHere) {
                              audio.togglePlayPause();
                            }
                          } else {
                            void audio.playBibleChapter(bookMeta.slug, safeChapter, activeVerseNum);
                          }
                        }}
                      >
                        <Headphones size={13} />
                        <span>Listen from v.{activeVerseNum}</span>
                      </button>
                    )}
                  </div>
                  {activeVerseObj && (
                    <p
                      style={{
                        fontFamily: 'var(--serif)',
                        fontSize: 15,
                        color: 'var(--muted)',
                        marginTop: 6,
                      }}
                    >
                      &ldquo;{activeVerseObj.text}&rdquo;
                    </p>
                  )}

                  {/* Instant Study Bible Visual Reference Cards Anchored to This Verse */}
                  {activeVerseVisualCards.length > 0 || versePeople.length > 0 ? (
                    <div className="sres-verse-strip">
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          marginBottom: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <span className="eyebrow" style={{ color: 'var(--primary)' }}>
                          Study Visuals on {bookMeta.name} {safeChapter}:{activeVerseNum}
                        </span>
                        <div className="chip-row" style={{ gap: 8 }}>
                          <button
                            type="button"
                            className="link-btn"
                            style={{ fontSize: 11.5 }}
                            onClick={() => {
                              setGeneratePlateFocus('');
                              setGeneratePlateOpen(true);
                            }}
                          >
                            <Sparkles size={11} /> Illustrate
                          </button>
                          <button
                            type="button"
                            className="link-btn"
                            style={{ fontSize: 11.5 }}
                            onClick={() => setSidebarTab('visuals')}
                          >
                            All atlas ›
                          </button>
                        </div>
                      </div>

                      {activeVerseVisualCards.length > 0 ? (
                        <div className="sres-mini-list">
                          {activeVerseVisualCards.slice(0, 3).map((res) => (
                            <button
                              key={res.id}
                              type="button"
                              className="sres-mini-card"
                              onClick={() => openResourceItem({ kind: 'curated', resource: res }, false)}
                            >
                              <StudyPlateThumb resource={res} variant="mini" />
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <span className="eyebrow" style={{ color: 'var(--gold)', fontSize: 10 }}>
                                  {getCategoryLabel(res.category)}
                                  {res.isCustom ? ' · AI Plate' : ''}
                                </span>
                                <div className="sres-mini-title">{res.title}</div>
                              </div>
                              <ChevronRight size={14} color="var(--muted)" />
                            </button>
                          ))}
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="btn secondary sm"
                          style={{ width: '100%' }}
                          onClick={() => {
                            setGeneratePlateFocus('');
                            setGeneratePlateOpen(true);
                          }}
                        >
                          <Sparkles size={13} /> Illustrate {bookMeta.name} {safeChapter}:
                          {activeVerseNum} (Plate / Diagram / Chart)
                        </button>
                      )}

                      {versePeople.length > 0 && (
                        <div className="chip-row" style={{ marginTop: 8, gap: 5 }}>
                          {versePeople.slice(0, 4).map((person) => (
                            <button
                              key={person.id}
                              type="button"
                              className="chip"
                              style={{ padding: '3px 9px', fontSize: 11.5 }}
                              onClick={() => openResourceItem({ kind: 'profile', person }, false)}
                            >
                              <Users size={11} /> {person.name}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="gen-plate-cta" data-testid="uncovered-verse-illustrate-cta">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <Sparkles size={13} color="var(--gold)" />
                        <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                          On-Demand Study Bible Visual
                        </span>
                      </div>
                      <p style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.45, marginBottom: 10 }}>
                        No pre-built illustration or diagram on {bookMeta.name} {safeChapter}:
                        {activeVerseNum} yet. Generate a museum artifact plate, annotated diagram,
                        historical scene, or study chart—saved &amp; shared on this verse.
                      </p>
                      <div className="chip-row" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => {
                            setGeneratePlateFocus('');
                            setGeneratePlateOpen(true);
                          }}
                        >
                          <Sparkles size={13} /> Illustrate {bookMeta.name} {safeChapter}:
                          {activeVerseNum}
                        </button>
                        {chapterVisualResources.length > 0 && (
                          <button
                            type="button"
                            className="btn secondary sm"
                            onClick={() => setSidebarTab('visuals')}
                          >
                            <Compass size={13} /> Chapter Atlas ({totalChapterVisualsCount})
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Phrase selection capture bar */}
                {selectedPhrase && selectedPhrase.verseNum === activeVerseNum && (
                  <div
                    className="card"
                    style={{
                      padding: 12,
                      background: 'var(--surface-elevated)',
                      borderColor: 'var(--primary)',
                    }}
                  >
                    <span className="eyebrow" style={{ color: 'var(--primary)' }}>
                      Highlight selected phrase
                    </span>
                    <p style={{ fontSize: 13, fontStyle: 'italic', margin: '4px 0 8px' }}>
                      &ldquo;{selectedPhrase.text}&rdquo;
                    </p>
                    <div className="chip-row">
                      {HL_META.map((hm) => (
                        <button
                          key={hm.id}
                          type="button"
                          className="chip"
                          style={{ padding: '4px 10px', fontSize: 12 }}
                          onClick={() => {
                            addPhraseHighlight({
                              verseKey: activeVerseKey,
                              chapterId,
                              verseNum: activeVerseNum,
                              ref: `${bookMeta.name} ${safeChapter}:${activeVerseNum}`,
                              text: selectedPhrase.text,
                              startOffset: selectedPhrase.startOffset,
                              endOffset: selectedPhrase.endOffset,
                              category: hm.id,
                            });
                            setSelectedPhrase(null);
                            showToast(`Phrase highlighted as ${hm.label}`);
                          }}
                        >
                          <span
                            className="stat-dot"
                            style={{ background: hm.color }}
                          />
                          {hm.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 4 Semantic Highlight Categories (Promises / Life / Warning / Study) */}
                <div>
                  <span className="eyebrow" style={{ display: 'block', marginBottom: 8 }}>
                    Highlight verse (or select words inside verse)
                  </span>
                  <div className="chip-row">
                    {HL_META.map((hm) => (
                      <button
                        key={hm.id}
                        type="button"
                        className={`chip ${activeVerseHighlight === hm.id ? 'active' : ''}`}
                        aria-label={`Highlight ${hm.label}`}
                        onClick={() =>
                          setVerseHighlight(
                            activeVerseKey,
                            activeVerseHighlight === hm.id ? null : hm.id,
                          )
                        }
                      >
                        <span className="stat-dot" style={{ background: hm.color }} />
                        {hm.label}
                      </button>
                    ))}
                    {activeVerseHighlight && (
                      <button
                        type="button"
                        className="btn ghost sm"
                        onClick={() => setVerseHighlight(activeVerseKey, null)}
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {activeVersePhrases.length > 0 && (
                    <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {activeVersePhrases.map((ph) => (
                        <div
                          key={ph.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            fontSize: 12.5,
                            padding: '5px 8px',
                            borderRadius: 6,
                            background: `var(--hl-${ph.category}-bg)`,
                          }}
                        >
                          <span>
                            <strong>{ph.category}:</strong> &ldquo;{ph.text}&rdquo;
                          </span>
                          <button
                            type="button"
                            aria-label="Remove phrase highlight"
                            onClick={() => removePhraseHighlight(ph.id)}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Inline Verse Note synced to Journal */}
                <div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 6,
                    }}
                  >
                    <span className="eyebrow">Verse Note (Saved to Journal)</span>
                    {state.verseNotes[activeVerseKey] && (
                      <button
                        type="button"
                        className="link-btn"
                        style={{ fontSize: 11.5, color: 'var(--bad)' }}
                        onClick={() => {
                          deleteVerseNote(activeVerseKey);
                          setNoteDraft('');
                          showToast('Verse note removed');
                        }}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                  <textarea
                    className="textarea"
                    style={{ minHeight: 74, fontSize: 13.5 }}
                    aria-label="Verse note"
                    placeholder={`Write a personal note on ${bookMeta.name} ${safeChapter}:${activeVerseNum}...`}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn secondary sm"
                    style={{ marginTop: 8 }}
                    onClick={() => {
                      saveVerseNote({
                        verseKey: activeVerseKey,
                        chapterId,
                        verseNum: activeVerseNum,
                        ref: `${bookMeta.name} ${safeChapter}:${activeVerseNum}`,
                        text: noteDraft,
                      });
                      showToast('Verse note saved to Journal');
                    }}
                  >
                    Save Verse Note
                  </button>
                </div>

                {/* Teaching Annotations for this Verse */}
                {activeVerseTeachings.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                        Teachings on this passage ({activeVerseTeachings.length})
                      </span>
                    </div>

                    {teachersForActiveVerse.length > 1 && (
                      <div className="chip-row" aria-label="Filter teachings by speaker">
                        <button
                          type="button"
                          className={`chip ${teacherFilter === 'All' ? 'active' : ''}`}
                          style={{ padding: '4px 10px', fontSize: 12 }}
                          onClick={() => {
                            setTeacherFilter('All');
                            setShowAllTeachings(false);
                          }}
                        >
                          All ({activeVerseTeachings.length})
                        </button>
                        {teachersForActiveVerse.map(([teacherName, count]) => (
                          <button
                            key={teacherName}
                            type="button"
                            className={`chip ${teacherFilter === teacherName ? 'active' : ''}`}
                            style={{ padding: '4px 10px', fontSize: 12 }}
                            onClick={() => {
                              setTeacherFilter(teacherName);
                              setShowAllTeachings(false);
                            }}
                          >
                            {teacherName} ({count})
                          </button>
                        ))}
                      </div>
                    )}

                    {visibleActiveTeachings.map((t) => {
                      const linkedLesson = t.lessonId ? getLessonById(t.lessonId) : undefined;
                      const isCoreTrack = t.sourceKind === 'core-lesson';
                      const companionExpanded = Boolean(openCompanionClips[t.id]);
                      const startSec = t.startSeconds ?? 0;
                      const endSec = t.clipEnd ?? startSec + 55;

                      return (
                        <div
                          key={t.id}
                          className="card bb-teaching-card"
                          style={{ padding: 14, background: 'var(--surface-elevated)' }}
                        >
                          <div className="chip-row" style={{ marginBottom: 6 }}>
                            <span className="pill-badge pill-badge--gold mono">{t.label}</span>
                            <span
                              className={`pill-badge ${isCoreTrack ? 'pill-badge--primary' : ''}`}
                            >
                              {t.sourceLabel}
                            </span>
                          </div>

                          <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                            {isCoreTrack
                              ? `Core Track · ${t.teacherFull}`
                              : `What ${t.teacherFull} teaches here`}
                          </span>
                          <h4 style={{ fontSize: 17, margin: '4px 0 6px', lineHeight: 1.3 }}>
                            {t.title}
                          </h4>
                          <p style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 10 }}>
                            {t.summary}
                          </p>

                          {t.quote && (
                            <blockquote className="bb-teaching-quote">
                              &ldquo;{t.quote}&rdquo;
                            </blockquote>
                          )}

                          {t.themes && t.themes.length > 0 && (
                            <div className="chip-row" style={{ marginBottom: 10 }}>
                              {t.themes.slice(0, 4).map((th) => (
                                <span key={th} className="pill-badge">
                                  {th}
                                </span>
                              ))}
                            </div>
                          )}

                          {isCoreTrack ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                              <div className="chip-row">
                                {linkedLesson && (
                                  <button
                                    type="button"
                                    className="btn secondary sm"
                                    onClick={() =>
                                      onOpenLesson(linkedLesson.pathId, linkedLesson.id)
                                    }
                                  >
                                    <BookOpen size={13} /> Open Core Lesson ›
                                  </button>
                                )}
                                {t.videoId && (
                                  <button
                                    type="button"
                                    className="link-btn"
                                    style={{ fontSize: 12.5 }}
                                    aria-expanded={companionExpanded}
                                    onClick={() =>
                                      setOpenCompanionClips((prev) => ({
                                        ...prev,
                                        [t.id]: !prev[t.id],
                                      }))
                                    }
                                  >
                                    <Play size={12} />
                                    {companionExpanded
                                      ? 'Hide companion clip'
                                      : `Watch companion clip${t.companionTeacher ? ` (${t.companionTeacher})` : ''}`}
                                  </button>
                                )}
                              </div>

                              {companionExpanded && t.videoId && (
                                <div style={{ marginTop: 4 }}>
                                  {t.companionTitle && (
                                    <p
                                      style={{
                                        fontSize: 12,
                                        color: 'var(--muted)',
                                        marginBottom: 6,
                                      }}
                                    >
                                      Companion faculty message: <strong>{t.companionTitle}</strong>
                                      {t.companionTeacher ? ` · ${t.companionTeacher}` : ''}
                                    </p>
                                  )}
                                  <VideoPlayer
                                    videoId={t.videoId}
                                    startSeconds={startSec}
                                    clipEnd={endSec}
                                    title={t.companionTitle || t.title}
                                    posterLabel={`Play companion clip ${formatSeconds(startSec)}`}
                                    onDockToTop={() =>
                                      onDockVideo({
                                        videoId: t.videoId!,
                                        startSeconds: startSec,
                                        clipEnd: endSec,
                                        title: t.companionTitle || t.title,
                                        teacher: t.companionTeacher || t.teacherFull,
                                        lessonId: t.lessonId,
                                      })
                                    }
                                    onOpenWatch={() => onOpenWatch(t.videoId!, startSec)}
                                  />
                                  <div className="chip-row" style={{ marginTop: 6 }}>
                                    <a
                                      href={buildYoutubeWatchUrl(t.videoId, startSec)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="link-btn"
                                      style={{ fontSize: 12.5 }}
                                    >
                                      Full companion message ›
                                    </a>
                                  </div>
                                </div>
                              )}
                            </div>
                          ) : (
                            <>
                              {t.videoId && (
                                <VideoPlayer
                                  videoId={t.videoId}
                                  startSeconds={startSec}
                                  clipEnd={endSec}
                                  title={t.title}
                                  posterLabel={`Play clip ${formatSeconds(startSec)}`}
                                  onDockToTop={() =>
                                    onDockVideo({
                                      videoId: t.videoId!,
                                      startSeconds: startSec,
                                      clipEnd: endSec,
                                      title: t.title,
                                      teacher: t.teacherFull,
                                      lessonId: t.lessonId,
                                    })
                                  }
                                  onOpenWatch={() => onOpenWatch(t.videoId!, startSec)}
                                />
                              )}
                              <div className="chip-row" style={{ marginTop: 8 }}>
                                {t.videoId && (
                                  <a
                                    href={buildYoutubeWatchUrl(t.videoId, startSec)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="link-btn"
                                    style={{ fontSize: 12.5 }}
                                  >
                                    Full message ›
                                  </a>
                                )}
                                {linkedLesson && (
                                  <button
                                    type="button"
                                    className="link-btn"
                                    style={{ fontSize: 12.5 }}
                                    onClick={() =>
                                      onOpenLesson(linkedLesson.pathId, linkedLesson.id)
                                    }
                                  >
                                    Open lesson ›
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}

                    {filteredActiveTeachings.length > 3 && (
                      <button
                        type="button"
                        className="btn secondary sm"
                        onClick={() => setShowAllTeachings((prev) => !prev)}
                      >
                        {showAllTeachings ? (
                          <>
                            <ChevronUp size={14} /> Show fewer teachings
                          </>
                        ) : (
                          <>
                            <ChevronDown size={14} /> Show {filteredActiveTeachings.length - 3} more{' '}
                            {filteredActiveTeachings.length - 3 === 1 ? 'teaching' : 'teachings'}
                          </>
                        )}
                      </button>
                    )}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <p style={{ fontSize: 13.5, color: 'var(--muted)' }}>
                      No teaching is indexed on this exact verse yet. Turn on{' '}
                      <strong>Word study</strong> above to inspect any Greek or Hebrew word, or ask
                      our teachers below.
                    </p>
                    {passagePills.length > 0 && (
                      <button
                        type="button"
                        className="link-btn"
                        style={{ fontSize: 13, alignSelf: 'flex-start' }}
                        onClick={() => {
                          const first = passagePills[0];
                          const target = first.verseStart ?? 1;
                          setActiveVerseNum(target);
                          onNavigateBible(bookMeta.slug, safeChapter, target, selectedStrongs);
                        }}
                      >
                        Jump to {bookMeta.name} {passagePills[0].label} (taught in this chapter) ›
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  className="btn secondary"
                  onClick={() =>
                    onAskPrompt(
                      `What do the RCN teachers emphasize about ${bookMeta.name} ${safeChapter}:${activeVerseNum}?`,
                    )
                  }
                >
                  <MessageSquare size={15} /> Ask Teachers about {bookMeta.name} {safeChapter}:
                  {activeVerseNum} ›
                </button>
              </div>
            ) : sidebarTab === 'visuals' ? (
              /* STUDY BIBLE VISUALS & ATLAS (MAPS, DIAGRAMS, ILLUSTRATIONS, TIMELINES & PROFILES) */
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                    Study Bible Visuals &amp; Atlas
                  </span>
                  <h3 style={{ fontSize: 21, marginTop: 2 }}>
                    {bookMeta.name} {safeChapter}
                  </h3>
                  <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
                    Maps, diagrams, museum artifact illustrations, timelines, and people profiles
                    anchored to this passage.
                  </p>
                </div>

                {chapterVisualResources.length > 0 ? (
                  <div className="sres-mini-list">
                    {chapterVisualResources.map((res) => (
                      <button
                        key={res.id}
                        type="button"
                        className="sres-mini-card"
                        onClick={() => openResourceItem({ kind: 'curated', resource: res }, false)}
                      >
                        <StudyPlateThumb resource={res} variant="mini" />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <span className="eyebrow" style={{ color: 'var(--gold)', fontSize: 10 }}>
                            {getCategoryLabel(res.category)} · {res.anchor.label}
                            {res.isCustom ? ' · AI Plate' : ''}
                          </span>
                          <div className="sres-mini-title">{res.title}</div>
                        </div>
                        <ChevronRight size={14} color="var(--muted)" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <p style={{ fontSize: 13.5, color: 'var(--muted)' }}>
                    No pre-built plates are indexed on {bookMeta.name} {safeChapter} yet. Generate
                    an on-demand Study Bible plate below—or browse the full Resources atlas.
                  </p>
                )}

                <button
                  type="button"
                  className="btn sm"
                  onClick={() => {
                    setGeneratePlateFocus('');
                    setGeneratePlateOpen(true);
                  }}
                >
                  <Sparkles size={14} /> Illustrate {bookMeta.name} {safeChapter}:{activeVerseNum}{' '}
                  with AI
                </button>

                {chapterPlaces.length > 0 && dynamicChapterMap && (
                  <div>
                    <span className="eyebrow" style={{ display: 'block', marginBottom: 7 }}>
                      Biblical Places in {bookMeta.name} {safeChapter} ({chapterPlaces.length})
                    </span>
                    <div className="chip-row" style={{ gap: 6 }}>
                      {chapterPlaces.slice(0, 12).map((pl) => {
                        const inVerse = versePlaceIdSet.has(pl.id);
                        return (
                          <button
                            key={pl.id}
                            type="button"
                            className={`chip ${inVerse ? 'gold' : ''}`}
                            style={{ padding: '4px 9px', fontSize: 12 }}
                            onClick={() =>
                              openResourceItem({ kind: 'curated', resource: dynamicChapterMap }, false)
                            }
                          >
                            <MapPin size={11} /> {pl.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {chapterPeople.length > 0 && (
                  <div>
                    <span className="eyebrow" style={{ display: 'block', marginBottom: 7 }}>
                      People Profiles in {bookMeta.name} {safeChapter} ({chapterPeople.length})
                    </span>
                    <div className="chip-row" style={{ gap: 6 }}>
                      {chapterPeople.slice(0, 12).map((person) => (
                        <button
                          key={person.id}
                          type="button"
                          className="chip"
                          style={{ padding: '4px 9px', fontSize: 12 }}
                          onClick={() => openResourceItem({ kind: 'profile', person }, false)}
                        >
                          <Users size={11} /> {person.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  className="btn secondary sm"
                  onClick={() => {
                    setResourcesInitialCat(null);
                    setResourcesDrawerOpen(true);
                  }}
                >
                  <Compass size={14} /> Open Full Study Resources Atlas ›
                </button>

                <p style={{ fontSize: 11, color: 'var(--faint)', lineHeight: 1.45 }}>
                  Atlas data: OpenBible.info Geocoding (CC BY 4.0) · Theographic Bible Metadata (CC
                  BY-SA 4.0) · Easton’s Bible Dictionary (PD).
                </p>
              </div>
            ) : (
              /* WORD STUDY (STRONG'S LEXICON) */
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {loadingStrongs ? (
                  <p style={{ color: 'var(--muted)' }}>Loading Strong&apos;s {selectedStrongs}…</p>
                ) : !strongsEntry ? (
                  <div style={{ color: 'var(--muted)', fontSize: 14 }}>
                    <p>
                      Click any dotted-underlined word in the KJV chapter text to inspect its
                      original Greek or Hebrew root, pronunciation, and KJV translation frequency.
                    </p>
                  </div>
                ) : (
                  <>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                        <span className="pill-badge mono">Strong&apos;s {strongsEntry.code}</span>
                        <span className="pill-badge">{strongsEntry.language}</span>
                      </div>

                      <div
                        className={
                          strongsEntry.language === 'Hebrew' ? 'hebrew-text' : 'greek-text'
                        }
                        style={{ fontSize: 32, marginTop: 10, color: 'var(--ink)' }}
                      >
                        {strongsEntry.original}
                      </div>
                      <div style={{ fontWeight: 600, fontSize: 16 }}>
                        {strongsEntry.transliteration}{' '}
                        <span className="mono" style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                          ({strongsEntry.pronunciation})
                        </span>
                      </div>
                      {selectedSurfaceWord && (
                        <div className="mono" style={{ fontSize: 12, color: 'var(--primary)' }}>
                          English word clicked: &ldquo;{selectedSurfaceWord}&rdquo;
                        </div>
                      )}
                    </div>

                    <div className="card" style={{ padding: 12, background: 'var(--surface-elevated)' }}>
                      <span className="eyebrow">In simple words</span>
                      <p style={{ fontWeight: 600, margin: '4px 0 8px' }}>{strongsEntry.gloss}</p>
                      <span className="eyebrow">Strong&apos;s definition</span>
                      <p style={{ fontSize: 13.5, marginTop: 4 }}>{strongsEntry.definition}</p>
                      {strongsEntry.derivation && (
                        <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 8 }}>
                          Origin: {strongsEntry.derivation}{' '}
                          {derivationRootCode && derivationRootCode !== strongsEntry.code && (
                            <button
                              type="button"
                              className="link-btn"
                              style={{ fontSize: 12.5 }}
                              onClick={() =>
                                onNavigateBible(
                                  bookMeta.slug,
                                  safeChapter,
                                  activeVerseNum,
                                  derivationRootCode,
                                )
                              }
                            >
                              Inspect {derivationRootCode} ›
                            </button>
                          )}
                        </p>
                      )}
                    </div>

                    {strongsEntry.kjvRenderings && strongsEntry.kjvRenderings.length > 0 && (
                      <div>
                        <span className="eyebrow">
                          How KJV translates it · {strongsEntry.totalCount} times in{' '}
                          {strongsEntry.verseCount} verses
                        </span>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                          {strongsEntry.kjvRenderings.slice(0, 6).map(([word, count]) => {
                            const pct = Math.max(
                              8,
                              Math.round((count / Math.max(1, strongsEntry.totalCount)) * 100),
                            );
                            return (
                              <div key={word}>
                                <div
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    fontSize: 12.5,
                                  }}
                                >
                                  <span>{word}</span>
                                  <span className="mono">{count}</span>
                                </div>
                                <div className="progress-bar-track" style={{ margin: '3px 0 0', height: 5 }}>
                                  <div className="progress-bar-fill" style={{ width: `${pct}%` }} />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {strongsEntry.refs && strongsEntry.refs.length > 0 && (
                      <div>
                        <span className="eyebrow">Concordance occurrences</span>
                        <div className="chip-row" style={{ marginTop: 8 }}>
                          {strongsEntry.refs.slice(0, 10).map((r) => (
                            <button
                              key={r}
                              type="button"
                              className="chip"
                              onClick={() => {
                                const p = parseScriptureRef(r);
                                if (p) {
                                  onNavigateBible(
                                    p.bookSlug,
                                    p.chapter,
                                    p.verseStart ?? undefined,
                                    strongsEntry.code,
                                  );
                                }
                              }}
                            >
                              {r}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      className="btn secondary sm"
                      onClick={() =>
                        onAskPrompt(
                          `How does the ${strongsEntry.language} word ${strongsEntry.original} (${strongsEntry.code}: "${strongsEntry.gloss}") connect to RCN Academy teachings?`,
                        )
                      }
                    >
                      <Sparkles size={14} /> Ask Teachers about &ldquo;{strongsEntry.gloss}&rdquo; ›
                    </button>

                    <p style={{ fontSize: 11, color: 'var(--faint)' }}>
                      Strong&apos;s numbers from KJV2006 (eBible.org, public domain). Dictionary:
                      Open Scriptures (CC BY-SA).
                    </p>
                  </>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Book & Chapter Picker Dialog */}
      {pickerOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickerOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Choose book and chapter"
            className="rcn-dialog-panel"
          >
            <div className="dialog-head">
              <div>
                <span className="eyebrow">
                  66 Books · {BIBLE_TEACHINGS_MAP.stats.books} books &amp;{' '}
                  {BIBLE_TEACHINGS_MAP.stats.chapters} chapters taught (
                  {BIBLE_TEACHINGS_MAP.stats.distinctVerses}+ verses)
                </span>
                <h3 style={{ fontSize: 22 }}>
                  {pickerSelectedBook ? pickerSelectedBook.name : 'Choose a book'}
                </h3>
              </div>
              <div className="chip-row">
                {pickerSelectedBook && (
                  <button
                    type="button"
                    className="btn secondary sm"
                    onClick={() => setPickerBookSlug(null)}
                  >
                    ‹ All Books
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Close book picker"
                  onClick={() => setPickerOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="dialog-body">
              {pickerSelectedBook ? (
                <div>
                  <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>
                    Gold chapters contain indexed Apostle teachings.
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {Array.from({ length: pickerSelectedBook.chapters }, (_, i) => i + 1).map(
                      (ch) => {
                        const taughtChs = taughtMap.get(pickerSelectedBook.slug) || [];
                        const isTaught = taughtChs.includes(ch);
                        return (
                          <button
                            key={ch}
                            type="button"
                            className={`chip ${isTaught ? 'gold' : ''} ${
                              pickerSelectedBook.slug === bookMeta.slug && ch === safeChapter
                                ? 'active'
                                : ''
                            }`}
                            style={{ minWidth: 46, justifyContent: 'center' }}
                            onClick={() => {
                              setPickerOpen(false);
                              onNavigateBible(pickerSelectedBook.slug, ch);
                            }}
                          >
                            {ch}
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  <input
                    className="input"
                    style={{ marginBottom: 16 }}
                    placeholder="Filter all 66 books (e.g. Genesis, Psalms, Obadiah, Romans)..."
                    value={pickerBookFilter}
                    onChange={(e) => setPickerBookFilter(e.target.value)}
                  />
                  {(['OT', 'NT'] as const).map((testament) => {
                    const group = pickerFilteredBooks.filter((b) => b.testament === testament);
                    if (group.length === 0) return null;
                    return (
                      <div key={testament} style={{ marginBottom: 18 }}>
                        <span className="eyebrow" style={{ display: 'block', marginBottom: 8 }}>
                          {testament === 'OT' ? 'Old Testament (39)' : 'New Testament (27)'}
                        </span>
                        <div className="bb-books-grid">
                          {group.map((b) => {
                            const taughtCount = (taughtMap.get(b.slug) || []).length;
                            return (
                              <button
                                key={b.slug}
                                type="button"
                                className={`chip ${taughtCount > 0 ? 'gold' : ''}`}
                                style={{ justifyContent: 'space-between' }}
                                onClick={() => setPickerBookSlug(b.slug)}
                              >
                                <span>{b.name}</span>
                                {taughtCount > 0 && <span className="mono">{taughtCount}</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KJV Concordance Search Dialog */}
      {searchOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSearchOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Search the KJV Bible"
            className="rcn-dialog-panel"
          >
            <div className="dialog-head">
              <div>
                <span className="eyebrow">31,102-Verse KJV Concordance</span>
                <h3 style={{ fontSize: 22 }}>Search the Bible</h3>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close Bible search"
                onClick={() => setSearchOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="dialog-body">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleRunBibleSearch();
                }}
                style={{ display: 'flex', gap: 8, marginBottom: 12 }}
              >
                <input
                  className="input"
                  placeholder='Search words, "exact phrase", or jump to John 3:16 / Obad 1:17'
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <button type="submit" className="btn">
                  Search
                </button>
              </form>

              <div className="chip-row" style={{ marginBottom: 14 }}>
                {(
                  [
                    ['whole', 'Whole Bible'],
                    ['OT', 'Old Testament'],
                    ['NT', 'New Testament'],
                    [bookMeta.slug, bookMeta.name],
                  ] as [string, string][]
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={`chip ${searchScope === val ? 'active' : ''}`}
                    onClick={() => setSearchScope(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {searchHits.length === 0 && !searching && (
                <div>
                  <span className="eyebrow" style={{ display: 'block', marginBottom: 8 }}>
                    Well-known passages
                  </span>
                  <div className="chip-row">
                    {WELL_KNOWN_PASSAGES.slice(0, 12).map((wp) => (
                      <button
                        key={wp.ref}
                        type="button"
                        className="chip"
                        onClick={() => {
                          setSearchOpen(false);
                          onNavigateBible(wp.bookSlug, wp.chapter, wp.verseStart);
                        }}
                      >
                        {wp.label} ({wp.ref})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searching && <p style={{ color: 'var(--muted)' }}>Searching 31,102 KJV verses...</p>}

              {!searching && searchHits.length > 0 && (
                <div>
                  <p className="mono" style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>
                    {searchTotal} match{searchTotal === 1 ? '' : 'es'} found
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {searchHits.map((hit) => {
                      const hasTeaching = isVerseTaughtInMap(
                        `${hit.bookSlug}-${hit.chapter}`,
                        hit.verse,
                      );
                      return (
                        <button
                          key={`${hit.bookSlug}-${hit.chapter}-${hit.verse}`}
                          type="button"
                          className="card"
                          style={{ padding: 12, textAlign: 'left' }}
                          onClick={() => {
                            setSearchOpen(false);
                            onNavigateBible(hit.bookSlug, hit.chapter, hit.verse);
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <strong style={{ fontSize: 14 }}>
                              {hit.bookName} {hit.chapter}:{hit.verse}
                            </strong>
                            {hasTeaching && (
                              <span className="pill-badge pill-badge--gold">
                                Taught in Academy
                              </span>
                            )}
                          </div>
                          <p style={{ fontSize: 13.5, color: 'var(--muted)', marginTop: 4 }}>
                            {hit.text}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Study Bible Searchable Resources Drawer (Maps, Diagrams, Illustrations, Charts & Profiles) */}
      <StudyResourcesDrawer
        open={resourcesDrawerOpen}
        initialCategory={resourcesInitialCat}
        currentBookSlug={bookMeta.slug}
        currentBookName={bookMeta.name}
        currentChapter={safeChapter}
        currentVerse={activeVerseNum}
        chapterPlaces={chapterPlaces}
        versePlaces={versePlaces}
        chapterPeople={chapterPeople}
        bookEvents={bookEvents}
        customResources={state.customStudyResources}
        geoIndex={geoIndex}
        peopleIndex={peopleIndex}
        timelineIndex={timelineIndex}
        onSelectResource={(item, fromDrawer) => openResourceItem(item, fromDrawer)}
        onRequestIllustrate={(hint) => {
          setGeneratePlateFocus(hint || '');
          setGeneratePlateOpen(true);
        }}
        onClose={() => setResourcesDrawerOpen(false)}
      />

      {/* Unified Study Bible Resource Viewer Modal (Illustration, Map, Diagram, Chart, Profile) */}
      <StudyResourceModal
        item={activeResource}
        chapterPlaces={chapterPlaces}
        versePlaceIds={versePlaceIdSet}
        peopleIndex={peopleIndex}
        canGoBack={resourceOpenedFromDrawer}
        onBack={() => {
          setActiveResource(null);
          setResourcesDrawerOpen(true);
        }}
        onClose={() => setActiveResource(null)}
        onSelectPerson={(person) => setActiveResource({ kind: 'profile', person })}
        onUpdateResource={(updated) => setActiveResource({ kind: 'curated', resource: updated })}
        onOpenScripture={handleOpenRefFromResource}
        onNavigateBible={(slug, ch, v) => onNavigateBible(slug, ch, v)}
      />

      {/* On-Demand Study Bible Plate Composer (Any of 31,102 KJV Verses) */}
      <GenerateStudyPlateModal
        open={generatePlateOpen}
        bookSlug={bookMeta.slug}
        bookName={bookMeta.name}
        chapter={safeChapter}
        verses={verses}
        initialVerse={activeVerseNum}
        initialFocus={generatePlateFocus}
        chapterSummary={chapterSummary}
        teachings={activeVerseTeachings}
        places={versePlaces.length > 0 ? versePlaces : chapterPlaces}
        people={versePeople.length > 0 ? versePeople : chapterPeople}
        onClose={() => setGeneratePlateOpen(false)}
        onPlateGenerated={(res) => {
          saveCustomStudyResource(res.record);
          showToast(
            res.fromSharedCache
              ? `Loaded shared Study Bible plate for ${res.record.anchor.label}`
              : res.syncedToCloud
                ? `Study Bible plate generated & published to Shared Library`
                : `Study Bible plate generated & saved offline`,
          );
          openResourceItem({ kind: 'curated', resource: res.record }, false);
        }}
      />
    </div>
  );
};
