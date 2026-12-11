import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  ChevronRight,
  Compass,
  Frame,
  Layers,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  BIBLE_RESOURCES_MAP,
  buildDynamicBookTimelineResource,
  buildDynamicChapterMapResource,
  getAllAnchors,
  getCategoryLabel,
  mergeStudyResources,
} from '../data/resourcesLoader';
import type {
  BibleGeoIndexFile,
  BiblePeopleIndexFile,
  BibleTimelineIndexFile,
  BiblicalPersonProfile,
  BiblicalPlaceRecord,
  BiblicalTimelineEvent,
  CuratedStudyResource,
  CustomStudyResourceRecord,
  StudyResourceCategory,
} from '../data/types';
import { useModalDialog } from '../hooks/useModalDialog';
import { StudyPlateThumb } from './StudyPlateThumb';
import type { ActiveStudyResourceItem } from './StudyResourceModal';

interface StudyResourcesDrawerProps {
  open: boolean;
  initialCategory?: StudyResourceCategory | null;
  currentBookSlug: string;
  currentBookName: string;
  currentChapter: number;
  currentVerse?: number;
  chapterPlaces: BiblicalPlaceRecord[];
  versePlaces: BiblicalPlaceRecord[];
  chapterPeople: BiblicalPersonProfile[];
  bookEvents: BiblicalTimelineEvent[];
  customResources?: CustomStudyResourceRecord[];
  geoIndex: BibleGeoIndexFile | null;
  peopleIndex: BiblePeopleIndexFile | null;
  timelineIndex: BibleTimelineIndexFile | null;
  onSelectResource: (item: ActiveStudyResourceItem, fromDrawer: boolean) => void;
  onRequestIllustrate?: (focusHint?: string) => void;
  onClose: () => void;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const PROFILES_PAGE_SIZE = 60;

const CATEGORY_META: {
  id: StudyResourceCategory;
  label: string;
  subtitle: string;
  color: string;
  bg: string;
  icon: React.FC<{ size?: number; color?: string }>;
}[] = [
  {
    id: 'illustration',
    label: 'Illustrations',
    subtitle: 'Isolated museum plates of Tabernacle furnishings, garments, armor & biblical artifacts',
    color: 'var(--tint-plum)',
    bg: 'var(--tint-plum-soft)',
    icon: Frame,
  },
  {
    id: 'map',
    label: 'Maps',
    subtitle: 'Interactive biblical geography atlas across 1,277 OpenBible.info places & 10 flagship maps',
    color: 'var(--tint-teal)',
    bg: 'var(--tint-teal-soft)',
    icon: Compass,
  },
  {
    id: 'diagram',
    label: 'Diagrams',
    subtitle: 'Interactive zoomable architectural floor plans, temple layouts & labeled study schematics',
    color: 'var(--tint-gold)',
    bg: 'var(--tint-gold-soft)',
    icon: Layers,
  },
  {
    id: 'chart',
    label: 'Charts & Timelines',
    subtitle: 'Chronologies, harmonies, covenants, feasts & book timelines across Scripture',
    color: 'var(--tint-clay)',
    bg: 'var(--tint-clay-soft)',
    icon: BarChart3,
  },
  {
    id: 'profile',
    label: 'Profiles',
    subtitle: 'A–Z directory of 3,067 biblical people with biographies, lineage & anchor verses',
    color: 'var(--tint-rose)',
    bg: 'var(--tint-rose-soft)',
    icon: Users,
  },
];

const StudyResourcesDrawerInner: React.FC<StudyResourcesDrawerProps> = ({
  initialCategory = null,
  currentBookSlug,
  currentBookName,
  currentChapter,
  currentVerse = 1,
  chapterPlaces,
  versePlaces,
  chapterPeople,
  bookEvents,
  customResources = [],
  peopleIndex,
  onSelectResource,
  onRequestIllustrate,
  onClose,
}) => {
  const titleId = useId();
  const dialogRef = useModalDialog(true, onClose);
  const [activeCategory, setActiveCategory] = useState<StudyResourceCategory | null>(
    initialCategory,
  );
  const [queryInput, setQueryInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [profileLetter, setProfileLetter] = useState<string>('ALL');
  const [profileLimit, setProfileLimit] = useState<number>(PROFILES_PAGE_SIZE);

  const chapterId = `${currentBookSlug}-${currentChapter}`;

  useEffect(() => {
    setActiveCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(queryInput);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  useEffect(() => {
    setProfileLimit(PROFILES_PAGE_SIZE);
  }, [profileLetter, debouncedQuery]);

  const dynamicChapterMap = useMemo(
    () =>
      buildDynamicChapterMapResource(
        chapterId,
        currentBookName,
        currentChapter,
        chapterPlaces,
        versePlaces,
      ),
    [chapterId, currentBookName, currentChapter, chapterPlaces, versePlaces],
  );

  const dynamicBookTimeline = useMemo(
    () => buildDynamicBookTimelineResource(currentBookSlug, currentBookName, chapterId, bookEvents),
    [currentBookSlug, currentBookName, chapterId, bookEvents],
  );

  const mergedStaticAndCustom = useMemo(
    () => mergeStudyResources(customResources),
    [customResources],
  );

  const allCuratedWithDynamic = useMemo(() => {
    const list: CuratedStudyResource[] = [...mergedStaticAndCustom];
    if (dynamicChapterMap) list.unshift(dynamicChapterMap);
    if (dynamicBookTimeline) list.push(dynamicBookTimeline);
    return list;
  }, [mergedStaticAndCustom, dynamicChapterMap, dynamicBookTimeline]);

  const getRelevanceScore = (res: CuratedStudyResource): number => {
    const anchors = getAllAnchors(res);
    if (anchors.some((a) => a.chapterId === chapterId)) return 2;
    if (anchors.some((a) => a.chapterId.startsWith(`${currentBookSlug}-`))) return 1;
    return 0;
  };

  const isRelevantToCurrentBook = (res: CuratedStudyResource): boolean =>
    getRelevanceScore(res) > 0;

  const qLower = debouncedQuery.trim().toLowerCase();

  // Cross-category search results when user types in Search resources
  const globalSearchResults = useMemo(() => {
    if (!qLower) return null;
    const curatedHits = allCuratedWithDynamic.filter((res) =>
      `${res.title} ${res.subtitle || ''} ${res.anchor.label} ${res.tags.join(' ')} ${res.summary}`
        .toLowerCase()
        .includes(qLower),
    );
    const peopleHits: BiblicalPersonProfile[] = [];
    if (peopleIndex) {
      for (const id of peopleIndex.order) {
        const p = peopleIndex.people[id];
        if (!p) continue;
        if (
          p.name.toLowerCase().includes(qLower) ||
          p.anchorRef.toLowerCase().includes(qLower) ||
          (p.era && p.era.toLowerCase().includes(qLower))
        ) {
          peopleHits.push(p);
          if (peopleHits.length >= 30) break;
        }
      }
    }
    return { curatedHits, peopleHits };
  }, [qLower, allCuratedWithDynamic, peopleIndex]);

  // Filtered People Profiles A–Z list with full count + pagination slice
  const filteredProfiles = useMemo(() => {
    if (!peopleIndex) return [];
    const out: BiblicalPersonProfile[] = [];
    for (const id of peopleIndex.order) {
      const p = peopleIndex.people[id];
      if (!p) continue;
      if (profileLetter !== 'ALL' && !p.name.toUpperCase().startsWith(profileLetter)) continue;
      if (qLower && !`${p.name} ${p.anchorRef} ${p.era || ''}`.toLowerCase().includes(qLower)) {
        continue;
      }
      out.push(p);
    }
    return out;
  }, [peopleIndex, profileLetter, qLower]);

  const visibleProfiles = useMemo(
    () => filteredProfiles.slice(0, profileLimit),
    [filteredProfiles, profileLimit],
  );

  const getCountForCategory = (cat: StudyResourceCategory): string => {
    if (cat === 'profile') {
      return `${(peopleIndex?.stats.people || BIBLE_RESOURCES_MAP.stats.people).toLocaleString()}`;
    }
    const curatedCount = mergedStaticAndCustom.filter((r) => r.category === cat).length;
    if (cat === 'map') {
      return `${curatedCount} + ${BIBLE_RESOURCES_MAP.stats.geoChapters} ch`;
    }
    if (cat === 'chart') {
      return `${curatedCount} + ${BIBLE_RESOURCES_MAP.stats.events} events`;
    }
    return String(curatedCount);
  };

  const categoryResources =
    activeCategory && activeCategory !== 'profile'
      ? allCuratedWithDynamic
          .filter((r) => r.category === activeCategory)
          .sort((a, b) => getRelevanceScore(b) - getRelevanceScore(a))
      : [];

  return (
    <div
      className="modal-backdrop sres-drawer-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="sres-drawer-panel"
        data-testid="study-resources-drawer"
      >
        <div className="dialog-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {activeCategory && !qLower && (
              <button
                type="button"
                className="icon-btn"
                aria-label="All Resource Categories"
                onClick={() => setActiveCategory(null)}
              >
                <ArrowLeft size={16} />
              </button>
            )}
            <div>
              <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                Study Bible Atlas &amp; Reference
              </span>
              <h2 id={titleId} style={{ fontSize: 21 }}>
                {activeCategory && !qLower ? getCategoryLabel(activeCategory) : 'Study Resources'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close Resources drawer"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        {/* Search Input */}
        <div className="sres-drawer-search">
          <div style={{ position: 'relative' }}>
            <Search
              size={15}
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--muted)',
              }}
            />
            <input
              className="input"
              style={{ paddingLeft: 36 }}
              aria-label="Search study resources"
              placeholder="Search maps, diagrams, or profiles..."
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
            />
          </div>
          {globalSearchResults && (
            <div
              aria-live="polite"
              className="mono"
              style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 6 }}
            >
              {globalSearchResults.curatedHits.length + globalSearchResults.peopleHits.length}{' '}
              {globalSearchResults.curatedHits.length + globalSearchResults.peopleHits.length === 1
                ? 'result'
                : 'results'}{' '}
              for &ldquo;{debouncedQuery.trim()}&rdquo;
            </div>
          )}
        </div>

        <div className="sres-drawer-body">
          {/* Mode 1: Global Instant Search */}
          {globalSearchResults ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {globalSearchResults.curatedHits.length === 0 &&
              globalSearchResults.peopleHits.length === 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '8px 4px' }}>
                  <p style={{ color: 'var(--muted)', fontSize: 14 }}>
                    No pre-built Study Bible resource matched &ldquo;{debouncedQuery.trim()}&rdquo; yet.
                  </p>
                  {onRequestIllustrate && (
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => {
                        const hint = debouncedQuery.trim();
                        onClose();
                        onRequestIllustrate(hint);
                      }}
                    >
                      <Sparkles size={14} /> Illustrate &ldquo;{debouncedQuery.trim()}&rdquo; for{' '}
                      {currentBookName} {currentChapter}:{currentVerse}
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {globalSearchResults.curatedHits.length > 0 && (
                    <div>
                      <span className="eyebrow" style={{ display: 'block', marginBottom: 8 }}>
                        Visual Plates, Maps &amp; Charts ({globalSearchResults.curatedHits.length})
                      </span>
                      <div className="sres-list">
                        {globalSearchResults.curatedHits.map((res) => (
                          <button
                            key={res.id}
                            type="button"
                            className="sres-row"
                            onClick={() => onSelectResource({ kind: 'curated', resource: res }, true)}
                          >
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div className="chip-row" style={{ gap: 5, marginBottom: 4 }}>
                                <span className="pill-badge pill-badge--gold">
                                  {getCategoryLabel(res.category)}
                                </span>
                                {res.isCustom && (
                                  <span className="pill-badge pill-badge--primary">AI Plate</span>
                                )}
                              </div>
                              <div className="sres-row-title">{res.title}</div>
                              <div className="sres-row-sub mono">{res.anchor.label}</div>
                            </div>
                            <ChevronRight size={15} color="var(--muted)" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {globalSearchResults.peopleHits.length > 0 && (
                    <div>
                      <span className="eyebrow" style={{ display: 'block', marginBottom: 8 }}>
                        Biblical Profiles ({globalSearchResults.peopleHits.length})
                      </span>
                      <div className="sres-list">
                        {globalSearchResults.peopleHits.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            className="sres-row"
                            onClick={() => onSelectResource({ kind: 'profile', person: p }, true)}
                          >
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div className="sres-row-title">{p.name}</div>
                              <div className="sres-row-sub mono">
                                {p.anchorRef}
                                {p.era ? ` · ${p.era}` : ''}
                              </div>
                            </div>
                            <ChevronRight size={15} color="var(--muted)" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : !activeCategory ? (
            /* Mode 2: Main Category Index (Matching ESVS Resources Drawer) */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Current Chapter Quick Context */}
              {(() => {
                const curatedExactCats = new Set(
                  mergedStaticAndCustom
                    .filter((r) => getRelevanceScore(r) === 2)
                    .map((r) => r.category),
                );
                const relevantPlates = allCuratedWithDynamic
                  .filter((r) => {
                    if (!isRelevantToCurrentBook(r)) return false;
                    if (r.id.startsWith('dyn-') && curatedExactCats.has(r.category)) return false;
                    return true;
                  })
                  .sort((a, b) => {
                    const diff = getRelevanceScore(b) - getRelevanceScore(a);
                    if (diff !== 0) return diff;
                    return Number(a.id.startsWith('dyn-')) - Number(b.id.startsWith('dyn-'));
                  })
                  .slice(0, 3);
                if (relevantPlates.length === 0) return null;
                return (
                  <div className="card" style={{ padding: 12, background: 'var(--gold-soft)', borderColor: 'var(--gold)' }}>
                    <span className="eyebrow" style={{ color: 'var(--gold)', display: 'block', marginBottom: 8 }}>
                      Relevant to {currentBookName} {currentChapter}
                    </span>
                    <div className="sres-list">
                      {relevantPlates.map((res) => (
                        <button
                          key={res.id}
                          type="button"
                          className="sres-row sres-row--compact"
                          onClick={() => onSelectResource({ kind: 'curated', resource: res }, true)}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div className="sres-row-title">{res.title}</div>
                            <div className="sres-row-sub mono">
                              {getCategoryLabel(res.category)} · {res.anchor.label}
                              {res.isCustom ? ' · AI Plate' : ''}
                            </div>
                          </div>
                          <ChevronRight size={14} color="var(--gold)" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* 5 Visual Reference Categories */}
              <div className="sres-cat-list">
                {CATEGORY_META.map((cat) => {
                  const Icon = cat.icon;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className="sres-cat-row"
                      onClick={() => setActiveCategory(cat.id)}
                    >
                      <span
                        className="sres-cat-icon"
                        style={{ background: cat.bg, color: cat.color }}
                        aria-hidden="true"
                      >
                        <Icon size={18} />
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6,
                          }}
                        >
                          <strong style={{ fontSize: 15.5, color: 'var(--ink)' }}>{cat.label}</strong>
                          <span className="pill-badge mono" style={{ flexShrink: 0 }}>
                            {getCountForCategory(cat.id)}
                          </span>
                        </div>
                        <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 3, lineHeight: 1.4 }}>
                          {cat.subtitle}
                        </p>
                      </div>
                      <ChevronRight size={16} color="var(--muted)" aria-hidden="true" style={{ flexShrink: 0 }} />
                    </button>
                  );
                })}
              </div>

              {onRequestIllustrate && (
                <button
                  type="button"
                  className="btn secondary sm"
                  style={{ width: '100%' }}
                  onClick={() => {
                    onClose();
                    onRequestIllustrate();
                  }}
                >
                  <Sparkles size={14} /> Illustrate {currentBookName} {currentChapter}:{currentVerse} on Demand
                </button>
              )}
            </div>
          ) : activeCategory === 'profile' ? (
            /* Mode 3: A–Z Biblical People Profiles */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {chapterPeople.length > 0 && profileLetter === 'ALL' && (
                <div>
                  <span className="eyebrow" style={{ color: 'var(--gold)', display: 'block', marginBottom: 6 }}>
                    People in {currentBookName} {currentChapter} ({chapterPeople.length})
                  </span>
                  <div className="chip-row" style={{ gap: 6 }}>
                    {chapterPeople.slice(0, 10).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className="chip gold"
                        style={{ padding: '4px 10px', fontSize: 12 }}
                        onClick={() => onSelectResource({ kind: 'profile', person: p }, true)}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* A–Z Filter Bar */}
              <div className="sres-alpha-bar" role="group" aria-label="Filter profiles by initial letter">
                <button
                  type="button"
                  className={`sres-alpha-btn ${profileLetter === 'ALL' ? 'active' : ''}`}
                  aria-pressed={profileLetter === 'ALL'}
                  onClick={() => setProfileLetter('ALL')}
                >
                  All
                </button>
                {ALPHABET.map((ltr) => (
                  <button
                    key={ltr}
                    type="button"
                    className={`sres-alpha-btn ${profileLetter === ltr ? 'active' : ''}`}
                    aria-pressed={profileLetter === ltr}
                    onClick={() => setProfileLetter(ltr)}
                  >
                    {ltr}
                  </button>
                ))}
              </div>

              {!peopleIndex ? (
                <p style={{ color: 'var(--muted)', fontSize: 13.5 }}>
                  Loading 3,067 Biblical Profiles…
                </p>
              ) : filteredProfiles.length === 0 ? (
                <div className="card" style={{ padding: 16, textAlign: 'center' }}>
                  <p style={{ color: 'var(--muted)', fontSize: 13.5, marginBottom: 10 }}>
                    No biblical profiles start with &ldquo;{profileLetter}&rdquo;.
                  </p>
                  <button
                    type="button"
                    className="btn secondary sm"
                    onClick={() => setProfileLetter('ALL')}
                  >
                    Show all profiles
                  </button>
                </div>
              ) : (
                <>
                  <div
                    aria-live="polite"
                    className="mono"
                    style={{ fontSize: 11.5, color: 'var(--muted)' }}
                  >
                    Showing {visibleProfiles.length.toLocaleString()} of{' '}
                    {filteredProfiles.length.toLocaleString()} profiles
                    {profileLetter !== 'ALL' ? ` starting with ${profileLetter}` : ''}
                  </div>
                  <div className="sres-list">
                    {visibleProfiles.map((person) => (
                      <button
                        key={person.id}
                        type="button"
                        className="sres-row"
                        onClick={() => onSelectResource({ kind: 'profile', person }, true)}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="sres-row-title">{person.name}</div>
                          <div className="sres-row-sub mono">
                            {person.anchorRef}
                            {person.verseCount > 1 ? ` · ${person.verseCount} refs` : ''}
                          </div>
                        </div>
                        <ChevronRight size={15} color="var(--muted)" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                  {visibleProfiles.length < filteredProfiles.length && (
                    <button
                      type="button"
                      className="btn secondary sm"
                      style={{ width: '100%' }}
                      onClick={() => setProfileLimit((n) => n + PROFILES_PAGE_SIZE)}
                    >
                      Showing {visibleProfiles.length.toLocaleString()} of{' '}
                      {filteredProfiles.length.toLocaleString()} — Load more
                    </button>
                  )}
                </>
              )}
            </div>
          ) : (
            /* Mode 4: Category Listing (Maps, Diagrams, Illustrations, Charts & Timelines) */
            <div className="sres-list">
              {categoryResources.map((res) => {
                const relevant = isRelevantToCurrentBook(res);
                const hasThumb = Boolean(res.imageSrc || res.hasImage || res.mediaKey);
                return (
                  <button
                    key={res.id}
                    type="button"
                    className={`sres-row ${hasThumb ? 'sres-row--with-thumb' : ''}`}
                    onClick={() => onSelectResource({ kind: 'curated', resource: res }, true)}
                  >
                    {hasThumb && <StudyPlateThumb resource={res} variant="row" />}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {(relevant || res.isCustom) && (
                        <div className="chip-row" style={{ gap: 5, marginBottom: 4 }}>
                          {relevant && (
                            <span className="pill-badge pill-badge--gold">
                              In {currentBookName}
                            </span>
                          )}
                          {res.isCustom && (
                            <span className="pill-badge pill-badge--primary">AI Plate</span>
                          )}
                        </div>
                      )}
                      <div className="sres-row-title">{res.title}</div>
                      <div className="sres-row-sub mono">
                        {res.anchor.label}
                        {res.subtitle ? ` · ${res.subtitle}` : ''}
                      </div>
                    </div>
                    <ChevronRight size={15} color="var(--muted)" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="sres-drawer-foot">
          <p style={{ fontSize: 11, color: 'var(--faint)', lineHeight: 1.45 }}>
            Open Study Atlas Data: <strong>OpenBible.info Geocoding</strong> (CC BY 4.0) ·{' '}
            <strong>Theographic Bible Metadata</strong> (CC BY-SA 4.0) ·{' '}
            <strong>Easton’s Bible Dictionary</strong> (Public Domain).
          </p>
        </div>
      </div>
    </div>
  );
};

export const StudyResourcesDrawer: React.FC<StudyResourcesDrawerProps> = (props) => {
  if (!props.open) return null;
  return <StudyResourcesDrawerInner {...props} />;
};
