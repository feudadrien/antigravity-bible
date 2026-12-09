import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  MessageSquare,
  Play,
  Search,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  ALL_SERMONS,
  ALL_TEACHERS,
  CURATED_THEMES,
  LEARNING_PATHS,
  MOST_TAUGHT_PASSAGES,
  formatSeconds,
  getThemeSynonyms,
} from '../data';
import {
  getCachedBibleTeachingsIndex,
  loadBibleTeachingsIndex,
  parseScriptureRef,
} from '../data/bibleLoader';
import type { BibleTeachingsIndexFile } from '../data/types';
import { searchExploreCorpus } from '../services/searchClient';
import { useStore } from '../state/store';

interface ExploreViewProps {
  initialQuery?: string;
  initialTeacher?: string;
  initialFormat?: string;
  initialKind?: string;
  initialTab?: 'search' | 'saved';
  onUpdateExploreUrl: (params: {
    q?: string;
    teacher?: string;
    format?: string;
    kind?: string;
    tab?: 'search' | 'saved';
  }) => void;
  onOpenWatch: (videoId: string, seconds?: number) => void;
  onOpenPath: (pathId: string) => void;
  onOpenLesson: (pathId: string, lessonId: string) => void;
  onOpenBible: (bookSlug: string, chapter: number, verse?: number) => void;
  onAskPrompt: (prompt: string) => void;
}

const STARTER_CHIPS = [
  'Hear God clearly',
  'Obadiah 1:17',
  'Hermeneutics',
  'Quarry Site',
  'Idle words',
  'Feeling spiritually tired',
];

const FORMAT_OPTIONS = [
  'All',
  '3-Step Lessons Only',
  'Path Supplement',
  'SOM 2026 Stream',
  'Faculty Module',
];

export const ExploreView: React.FC<ExploreViewProps> = ({
  initialQuery = '',
  initialTeacher = 'All Teachers',
  initialFormat = 'All',
  initialKind = 'everything',
  initialTab = 'search',
  onUpdateExploreUrl,
  onOpenWatch,
  onOpenPath,
  onOpenLesson,
  onOpenBible,
  onAskPrompt,
}) => {
  const { state, toggleSavedItem, isItemSaved, showToast } = useStore();
  const [queryInput, setQueryInput] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const [teacher, setTeacher] = useState(initialTeacher || 'All Teachers');
  const [formatFilter, setFormatFilter] = useState(initialFormat || 'All');
  const [kindFilter, setKindFilter] = useState(initialKind || 'everything');
  const [tab, setTab] = useState<'search' | 'saved'>(initialTab || 'search');
  const [showAllThemes, setShowAllThemes] = useState(false);
  const [teachingsIndex, setTeachingsIndex] = useState<BibleTeachingsIndexFile | null>(() =>
    getCachedBibleTeachingsIndex(),
  );

  useEffect(() => {
    let active = true;
    if (!teachingsIndex) {
      loadBibleTeachingsIndex()
        .then((idx) => {
          if (active) setTeachingsIndex(idx);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [teachingsIndex]);

  const searchResult = useMemo(
    () => searchExploreCorpus(activeQuery, teacher, teachingsIndex),
    [activeQuery, teacher, teachingsIndex],
  );

  const submitSearch = (q: string) => {
    setQueryInput(q);
    setActiveQuery(q);
    setTab('search');
    onUpdateExploreUrl({
      q: q || undefined,
      teacher,
      format: formatFilter,
      kind: kindFilter,
      tab: 'search',
    });
  };

  const handleTeacherChange = (t: string) => {
    setTeacher(t);
    onUpdateExploreUrl({
      q: activeQuery || undefined,
      teacher: t,
      format: formatFilter,
      kind: kindFilter,
      tab,
    });
  };

  const filteredSermons = ALL_SERMONS.filter((s) => {
    const teacherOk =
      teacher === 'All Teachers' || s.teacher.toLowerCase().includes(teacher.toLowerCase());
    if (!teacherOk) return false;
    if (formatFilter === '3-Step Lessons Only') return Boolean(s.lessonId);
    if (formatFilter === 'Path Supplement') return s.kind === 'Path Supplement';
    if (formatFilter === 'SOM 2026 Stream') return s.kind === 'SOM 2026 Stream';
    if (formatFilter === 'Faculty Module') return s.kind === 'Faculty Module';
    return true;
  });

  const visibleThemes = showAllThemes ? CURATED_THEMES : CURATED_THEMES.slice(0, 48);

  return (
    <div>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 14,
          marginBottom: 20,
        }}
      >
        <div>
          <span className="eyebrow">Explore Knowledge Graph</span>
          <h1 style={{ fontSize: 'clamp(30px, 4vw, 40px)', marginTop: 4 }}>
            Find the moment that answers you.
          </h1>
          <p style={{ color: 'var(--muted)', marginTop: 6 }}>
            Search across {ALL_SERMONS.length} sermons &amp; streams, 10 learning paths (49 core +
            10 expanded lessons), {CURATED_THEMES.length} curated themes, and annotated KJV
            Scriptures.
          </p>
        </div>

        <div className="chip-row" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'search'}
            className={`chip ${tab === 'search' ? 'active' : ''}`}
            onClick={() => {
              setTab('search');
              onUpdateExploreUrl({ q: activeQuery, teacher, format: formatFilter, kind: kindFilter, tab: 'search' });
            }}
          >
            Search
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'saved'}
            className={`chip ${tab === 'saved' ? 'active' : ''}`}
            onClick={() => {
              setTab('saved');
              onUpdateExploreUrl({ q: activeQuery, teacher, format: formatFilter, kind: kindFilter, tab: 'saved' });
            }}
          >
            Saved ({state.savedItems.length})
          </button>
        </div>
      </div>

      {tab === 'saved' ? (
        <div>
          {state.savedItems.length === 0 ? (
            <div className="card" style={{ padding: 28, textAlign: 'center' }}>
              <h2 style={{ fontSize: 22, marginBottom: 6 }}>Nothing saved yet</h2>
              <p style={{ color: 'var(--muted)', marginBottom: 16 }}>
                Tap the star on any moment, sermon, theme, or lesson. It will wait for you here.
              </p>
              <button type="button" className="btn" onClick={() => setTab('search')}>
                Start exploring
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {state.savedItems.map((item) => (
                <div
                  key={item.id}
                  className="card"
                  style={{
                    padding: '14px 18px',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <div>
                    <span className="pill-badge">{item.kind}</span>
                    <div style={{ fontWeight: 600, fontSize: 15.5, marginTop: 4 }}>
                      {item.title}
                    </div>
                    {item.subtitle && (
                      <div style={{ fontSize: 13, color: 'var(--muted)' }}>{item.subtitle}</div>
                    )}
                  </div>
                  <div className="chip-row">
                    {item.videoId && (
                      <button
                        type="button"
                        className="btn secondary sm"
                        onClick={() => onOpenWatch(item.videoId!, item.seconds)}
                      >
                        <Play size={13} /> Open message
                      </button>
                    )}
                    {item.theme && (
                      <button
                        type="button"
                        className="btn secondary sm"
                        onClick={() => submitSearch(item.theme!)}
                      >
                        Explore theme
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => toggleSavedItem(item)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div>
          {/* Search Input & Quick Suggestions */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitSearch(queryInput);
            }}
            style={{ display: 'flex', gap: 10, marginBottom: 12 }}
          >
            <div style={{ position: 'relative', flex: 1 }}>
              <Search
                size={16}
                style={{
                  position: 'absolute',
                  left: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--muted)',
                }}
              />
              <input
                className="input"
                style={{ paddingLeft: 38 }}
                aria-label="Ask a question, say what you're facing, or type a verse"
                placeholder="Ask a question, say what you're facing, or type a verse"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
              />
            </div>
            <button type="submit" className="btn">
              Search
            </button>
            {activeQuery && (
              <button
                type="button"
                className="btn secondary"
                onClick={() => submitSearch('')}
              >
                Clear
              </button>
            )}
          </form>

          <div className="chip-row" style={{ marginBottom: 16 }}>
            <span className="eyebrow">Try:</span>
            {STARTER_CHIPS.map((s) => (
              <button
                key={s}
                type="button"
                className="chip"
                onClick={() => submitSearch(s)}
              >
                {s}
              </button>
            ))}
          </div>

          {/* All 6 Speakers Filter (including Apostle Arome Osayi) */}
          <div className="chip-row" style={{ marginBottom: 24 }}>
            <span className="eyebrow">Teacher:</span>
            {(['All Teachers', ...ALL_TEACHERS] as string[]).map((t) => (
              <button
                key={t}
                type="button"
                className={`chip ${teacher === t ? 'active' : ''}`}
                onClick={() => handleTeacherChange(t)}
              >
                {t}
              </button>
            ))}
          </div>

          {/* Active Search Results View */}
          {activeQuery.trim() ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
              {searchResult.expandedTerms.length > 0 && (
                <div className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
                  also searching · {searchResult.expandedTerms.join(' · ')}
                </div>
              )}

              {searchResult.bestMatchSummary && (
                <div
                  className="card"
                  style={{
                    padding: 18,
                    background: 'var(--gold-soft)',
                    borderColor: 'var(--gold)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--gold)' }}>
                    <Sparkles size={15} />
                    <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                      Best Match For Your Question
                    </span>
                  </div>
                  <p style={{ fontSize: 15, marginTop: 8 }}>{searchResult.bestMatchSummary}</p>
                </div>
              )}

              {/* Facet Counts */}
              <div className="chip-row">
                {(
                  [
                    [
                      'everything',
                      `Everything (${
                        searchResult.moments.length +
                        searchResult.bibleMatches.length +
                        searchResult.lessons.length +
                        searchResult.themes.length
                      })`,
                    ],
                    ['moments', `Video moments (${searchResult.moments.length})`],
                    ['bible', `Bible (${searchResult.bibleMatches.length})`],
                    ['lessons', `Lessons (${searchResult.lessons.length})`],
                    ['themes', `Themes (${searchResult.themes.length})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`chip ${kindFilter === id ? 'active' : ''}`}
                    onClick={() => setKindFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {(kindFilter === 'everything' || kindFilter === 'bible') &&
                searchResult.bibleMatches.length > 0 && (
                  <section>
                    <h2 style={{ fontSize: 22, marginBottom: 10 }}>Passages taught</h2>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {searchResult.bibleMatches
                        .slice(0, kindFilter === 'bible' ? 18 : 6)
                        .map((bm) => (
                          <div key={bm.entry.id} className="card" style={{ padding: 16 }}>
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                gap: 8,
                              }}
                            >
                              <strong style={{ fontSize: 15 }}>{bm.ref}</strong>
                              <div className="chip-row">
                                <span
                                  className={`pill-badge ${
                                    bm.entry.sourceKind === 'core-lesson'
                                      ? 'pill-badge--primary'
                                      : 'pill-badge--gold'
                                  }`}
                                >
                                  {bm.entry.sourceLabel}
                                </span>
                                <span className="pill-badge">{bm.entry.teacherFull}</span>
                              </div>
                            </div>
                            <p style={{ fontSize: 13.5, color: 'var(--muted)', margin: '6px 0 10px' }}>
                              {bm.entry.summary}
                            </p>
                            <button
                              type="button"
                              className="link-btn"
                              onClick={() =>
                                onOpenBible(bm.bookSlug, bm.chapter, bm.verseNum ?? undefined)
                              }
                            >
                              Read the passage →
                            </button>
                          </div>
                        ))}
                    </div>
                  </section>
                )}

              {(kindFilter === 'everything' || kindFilter === 'moments') &&
                searchResult.moments.length > 0 && (
                  <section>
                    <h2 style={{ fontSize: 22, marginBottom: 10 }}>Moments in the teaching</h2>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {searchResult.moments.slice(0, 20).map((m) => {
                        const saved = isItemSaved(m.id);
                        return (
                          <div key={m.id} className="card" style={{ padding: 16 }}>
                            <div
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                justifyContent: 'space-between',
                                gap: 8,
                                marginBottom: 6,
                              }}
                            >
                              <div className="chip-row">
                                <span className="pill-badge mono">{formatSeconds(m.seconds)}</span>
                                <span className="pill-badge pill-badge--gold">{m.kind}</span>
                                <span className="pill-badge">{m.teacherFull}</span>
                              </div>
                              <button
                                type="button"
                                className={`chip ${saved ? 'gold' : ''}`}
                                onClick={() => {
                                  toggleSavedItem({
                                    id: m.id,
                                    kind: 'moment',
                                    title: m.title,
                                    subtitle: `${m.videoTitle} · ${formatSeconds(m.seconds)}`,
                                    videoId: m.videoId,
                                    seconds: m.seconds,
                                  });
                                  showToast(saved ? 'Removed from Saved' : 'Moment saved');
                                }}
                              >
                                <Star size={13} fill={saved ? 'currentColor' : 'none'} />
                                {saved ? 'Saved' : 'Save'}
                              </button>
                            </div>
                            <h3 style={{ fontSize: 19, marginBottom: 4 }}>{m.title}</h3>
                            <p style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 10 }}>
                              {m.summary}
                            </p>
                            <div className="chip-row">
                              <button
                                type="button"
                                className="btn secondary sm"
                                onClick={() => onOpenWatch(m.videoId, m.seconds)}
                              >
                                <Play size={13} /> Watch with outline →
                              </button>
                              <button
                                type="button"
                                className="link-btn"
                                onClick={() =>
                                  onAskPrompt(`Explain "${m.title}" from ${m.videoTitle}.`)
                                }
                              >
                                <MessageSquare size={13} /> Ask Teachers ›
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

              {(kindFilter === 'everything' || kindFilter === 'lessons') &&
                searchResult.lessons.length > 0 && (
                  <section>
                    <h2 style={{ fontSize: 22, marginBottom: 10 }}>Lessons on this</h2>
                    <div className="paths-grid">
                      {searchResult.lessons.slice(0, 8).map((l) => (
                        <div key={l.id} className="card" style={{ padding: 16 }}>
                          <span className="eyebrow">{l.parentLabel}</span>
                          <h3 style={{ fontSize: 19, margin: '4px 0 6px' }}>{l.title}</h3>
                          <p style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 10 }}>
                            {l.keyIdea}
                          </p>
                          <button
                            type="button"
                            className="btn secondary sm"
                            onClick={() => onOpenLesson(l.pathId, l.id)}
                          >
                            Open lesson →
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

              {(kindFilter === 'everything' || kindFilter === 'themes') &&
                searchResult.themes.length > 0 && (
                  <section>
                    <h2 style={{ fontSize: 22, marginBottom: 10 }}>Themes</h2>
                    <div className="chip-row">
                      {searchResult.themes.map((t) => (
                        <button
                          key={t.theme}
                          type="button"
                          className="chip"
                          onClick={() => submitSearch(t.theme)}
                        >
                          {t.theme}
                          {t.synonyms.length > 0 && (
                            <span style={{ color: 'var(--muted)', fontSize: 11.5 }}>
                              ({t.synonyms.slice(0, 2).join(', ')})
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

              <div className="card" style={{ padding: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 600 }}>Want a synthesized explanation?</span>
                <button type="button" className="btn sm" onClick={() => onAskPrompt(activeQuery)}>
                  Ask Teachers this →
                </button>
              </div>
            </div>
          ) : (
            /* Browse Mode */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
              <section>
                <h2 style={{ fontSize: 24, marginBottom: 12 }}>10 Learning Paths (49 Core Lessons)</h2>
                <div className="paths-grid">
                  {LEARNING_PATHS.map((p) => {
                    const doneCount = p.coreLessons.filter((cl) =>
                      state.completedLessons.includes(cl.id),
                    ).length;
                    return (
                      <div key={p.id} className="card" style={{ padding: 18 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                          <button type="button" className="link-btn" onClick={() => onOpenPath(p.id)}>
                            Path {p.number} · {p.title} →
                          </button>
                          <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
                            {doneCount}/{p.coreLessonsCount}
                          </span>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                          {p.coreLessons.map((cl) => {
                            const done = state.completedLessons.includes(cl.id);
                            return (
                              <button
                                key={cl.id}
                                type="button"
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 8,
                                  textAlign: 'left',
                                  fontSize: 13.5,
                                  color: done ? 'var(--good)' : 'var(--ink-2)',
                                }}
                                onClick={() => onOpenLesson(p.id, cl.id)}
                              >
                                {done ? <CheckCircle2 size={13} /> : <span className="mono">{cl.num}</span>}
                                <span>{cl.title}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <h2 style={{ fontSize: 24 }}>Curated Themes ({CURATED_THEMES.length})</h2>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setShowAllThemes((v) => !v)}
                  >
                    {showAllThemes ? 'Show fewer themes' : `Show all ${CURATED_THEMES.length} themes`}
                  </button>
                </div>
                <div className="chip-row">
                  {visibleThemes.map((th) => {
                    const syns = getThemeSynonyms(th);
                    const id = `theme-${th}`;
                    const saved = isItemSaved(id);
                    return (
                      <span key={th} className="chip" style={{ gap: 6 }}>
                        <button type="button" onClick={() => submitSearch(th)}>
                          {th}
                          {syns.length > 0 && (
                            <span style={{ color: 'var(--muted)', fontSize: 11, marginLeft: 5 }}>
                              · {syns[0]}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label={`Save theme ${th}`}
                          onClick={() =>
                            toggleSavedItem({
                              id,
                              kind: 'theme',
                              title: th,
                              theme: th,
                              subtitle: syns.length > 0 ? `Also called: ${syns.join(', ')}` : undefined,
                            })
                          }
                        >
                          <Star size={12} fill={saved ? 'var(--gold)' : 'none'} color={saved ? 'var(--gold)' : 'var(--muted)'} />
                        </button>
                      </span>
                    );
                  })}
                </div>
              </section>

              <section>
                <h2 style={{ fontSize: 24, marginBottom: 10 }}>
                  Most-Taught Passages ({MOST_TAUGHT_PASSAGES.length})
                </h2>
                <div className="chip-row">
                  {MOST_TAUGHT_PASSAGES.map((p) => (
                    <button
                      key={p.ref}
                      type="button"
                      className="chip gold"
                      onClick={() => {
                        const parsed = parseScriptureRef(p.ref);
                        if (parsed) {
                          onOpenBible(parsed.bookSlug, parsed.chapter, parsed.verseStart ?? undefined);
                        }
                      }}
                    >
                      {p.ref}
                    </button>
                  ))}
                </div>
              </section>

              <section>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
                  <h2 style={{ fontSize: 24 }}>All {filteredSermons.length} Sermons &amp; Streams</h2>
                  <div className="chip-row">
                    {FORMAT_OPTIONS.map((f) => (
                      <button
                        key={f}
                        type="button"
                        className={`chip ${formatFilter === f ? 'active' : ''}`}
                        onClick={() => setFormatFilter(f)}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredSermons.length === 0 ? (
                  <div className="card" style={{ padding: 20 }}>
                    <h3 style={{ fontSize: 20, marginBottom: 6 }}>
                      {teacher === 'Arome Osayi'
                        ? 'Apostle Arome Osayi leads all 49 Core Track lessons above'
                        : 'No video streams match these filters'}
                    </h3>
                    <p style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 12 }}>
                      {teacher === 'Arome Osayi'
                        ? 'Open any of the 10 Learning Paths above to study his 49 ordered lessons, or search his teachings across lessons and moments.'
                        : 'Try clearing the active teacher or format filter to see all 69 messages.'}
                    </p>
                    <button
                      type="button"
                      className="btn secondary sm"
                      onClick={() =>
                        teacher === 'Arome Osayi'
                          ? submitSearch('consecration')
                          : setFormatFilter('All')
                      }
                    >
                      {teacher === 'Arome Osayi'
                        ? 'Search Arome Osayi teachings'
                        : 'Reset format filter'}
                    </button>
                  </div>
                ) : (
                  <div className="paths-grid">
                    {filteredSermons.map((s) => {
                      const saved = isItemSaved(`sermon-${s.videoId}`);
                      return (
                        <div key={s.videoId} className="card" style={{ padding: 18 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <span className="eyebrow" style={{ color: 'var(--primary)' }}>
                              {s.teacherFull} · {s.duration}
                            </span>
                            <div className="chip-row">
                              <span className="pill-badge">{s.kind}</span>
                              <button
                                type="button"
                                aria-label={`Star sermon ${s.title}`}
                                onClick={() => {
                                  toggleSavedItem({
                                    id: `sermon-${s.videoId}`,
                                    kind: 'sermon',
                                    title: s.title,
                                    subtitle: `${s.teacherFull} · ${s.duration}`,
                                    videoId: s.videoId,
                                    seconds: s.startSeconds,
                                  });
                                  showToast(saved ? 'Removed sermon from Saved' : 'Sermon saved');
                                }}
                              >
                                <Star size={14} fill={saved ? 'var(--gold)' : 'none'} color={saved ? 'var(--gold)' : 'var(--muted)'} />
                              </button>
                            </div>
                          </div>

                          <h3 style={{ fontSize: 20, margin: '8px 0 6px' }}>{s.title}</h3>
                          <p style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 12 }}>
                            {s.summary}
                          </p>

                          <div className="chip-row">
                            <button
                              type="button"
                              className="btn secondary sm"
                              onClick={() => onOpenWatch(s.videoId, s.startSeconds)}
                            >
                              <Play size={13} /> Watch with outline →
                            </button>
                            <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                              {s.momentsCount} moments
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
