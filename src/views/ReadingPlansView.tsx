import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  BookOpen,
  Brain,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Compass,
  Headphones,
  Heart,
  Layers,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { GuidedPrayerStudio } from '../components/GuidedPrayerStudio';
import { ScriptureMemoryDrill } from '../components/ScriptureMemoryDrill';
import { BIBLE_TEACHINGS_MAP } from '../data';
import { BIBLE_BOOKS } from '../data/bibleLoader';
import {
  CURATED_READING_PLANS,
  buildCustomReadingPlan,
  getNextIncompletePlanDay,
  getReadingPlanById,
} from '../data/readingPlans';
import { BIBLE_RESOURCES_MAP, getCuratedResourcesForChapter } from '../data/resourcesLoader';
import type { ReadingPlanDay } from '../data/types';
import { useOptionalAudioReader } from '../state/AudioReaderContext';
import { useStore } from '../state/store';

export type DailyPracticeTab = 'plans' | 'memory' | 'prayer';

export interface ReadingPlansViewProps {
  initialTab?: DailyPracticeTab;
  onOpenBible: (bookSlug: string, chapter: number, verse?: number) => void;
  onBackHome: () => void;
}

const CUSTOM_DURATIONS = [7, 14, 30, 60, 90] as const;

function getChapterStudyCounts(day: ReadingPlanDay): {
  teachingsCount: number;
  visualsCount: number;
} {
  let teachingsCount = 0;
  let visualsCount = 0;

  for (const ch of day.chapters) {
    const chapterId = `${ch.bookSlug}-${ch.chapter}`;
    teachingsCount += BIBLE_TEACHINGS_MAP.chapters?.[chapterId]?.count ?? 0;

    const curated = getCuratedResourcesForChapter(chapterId).length;
    const geo = BIBLE_RESOURCES_MAP.geoChapters?.[chapterId] ?? 0;
    const people = BIBLE_RESOURCES_MAP.peopleChapters?.[chapterId] ?? 0;
    const timeline = BIBLE_RESOURCES_MAP.timelineChapters?.[chapterId] ?? 0;
    visualsCount += curated + (geo > 0 ? 1 : 0) + (people > 0 ? 1 : 0) + (timeline > 0 ? 1 : 0);
  }

  return { teachingsCount, visualsCount };
}

export const ReadingPlansView: React.FC<ReadingPlansViewProps> = ({
  initialTab = 'plans',
  onOpenBible,
  onBackHome,
}) => {
  const {
    state,
    startReadingPlan,
    togglePlanDayComplete,
    showToast,
  } = useStore();
  const audio = useOptionalAudioReader();
  const customTitleId = useId();
  const bookSearchId = useId();

  const [activeTab, setActiveTab] = useState<DailyPracticeTab>(initialTab);
  const [customOpen, setCustomOpen] = useState(false);
  const [customBookSlugs, setCustomBookSlugs] = useState<string[]>(['john', 'romans']);
  const [customDuration, setCustomDuration] = useState<number>(14);
  const [customTitle, setCustomTitle] = useState<string>('');
  const [bookSearch, setBookSearch] = useState<string>('');
  const [announcement, setAnnouncement] = useState<string>('');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const activePlan = useMemo(() => {
    if (!state.activeReadingPlan) return null;
    return getReadingPlanById(
      state.activeReadingPlan.planId,
      state.activeReadingPlan.customPlan,
    );
  }, [state.activeReadingPlan]);

  const completedDays = useMemo(() => {
    if (!activePlan) return [];
    return state.completedPlanDays[activePlan.id] ?? [];
  }, [activePlan, state.completedPlanDays]);

  const completedSet = useMemo(() => new Set(completedDays), [completedDays]);

  const defaultDay = useMemo(() => {
    if (!activePlan) return null;
    return getNextIncompletePlanDay(activePlan, completedDays);
  }, [activePlan, completedDays]);

  const [viewingDayNum, setViewingDayNum] = useState<number>(defaultDay?.day ?? 1);

  // Sync viewing day when active plan changes
  useEffect(() => {
    if (!activePlan) return;
    const next = getNextIncompletePlanDay(activePlan, state.completedPlanDays[activePlan.id] ?? []);
    setViewingDayNum(next.day);
    // Only reset when the active plan ID itself changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePlan?.id]);

  const currentDay: ReadingPlanDay | null = useMemo(() => {
    if (!activePlan || activePlan.days.length === 0) return null;
    return (
      activePlan.days.find((d) => d.day === viewingDayNum) ??
      activePlan.days[0]
    );
  }, [activePlan, viewingDayNum]);

  const progressPct = useMemo(() => {
    if (!activePlan || activePlan.durationDays <= 0) return 0;
    return Math.min(
      100,
      Math.round((completedDays.length / activePlan.durationDays) * 100),
    );
  }, [activePlan, completedDays.length]);

  const dayStudyCounts = useMemo(
    () => (currentDay ? getChapterStudyCounts(currentDay) : { teachingsCount: 0, visualsCount: 0 }),
    [currentDay],
  );

  const filteredBooks = useMemo(() => {
    const q = bookSearch.trim().toLowerCase();
    if (!q) return BIBLE_BOOKS;
    return BIBLE_BOOKS.filter(
      (b) => b.name.toLowerCase().includes(q) || b.slug.includes(q),
    );
  }, [bookSearch]);

  const handleStartCuratedPlan = (planId: string, title: string) => {
    startReadingPlan(planId);
    showToast(`Started reading plan: ${title}`);
    setAnnouncement(`Started reading plan ${title}.`);
  };

  const handleToggleDayComplete = () => {
    if (!activePlan || !currentDay) return;
    const wasDone = completedSet.has(currentDay.day);
    togglePlanDayComplete(activePlan.id, currentDay.day);
    showToast(
      wasDone
        ? `Marked Day ${currentDay.day} incomplete`
        : `Completed Day ${currentDay.day} of ${activePlan.title}!`,
    );
    setAnnouncement(
      wasDone
        ? `Day ${currentDay.day} marked incomplete.`
        : `Day ${currentDay.day} marked complete.`,
    );
  };

  const handleListenTodaysReading = () => {
    if (!activePlan || !currentDay || !audio) return;
    const planId = activePlan.id;
    const dayNum = currentDay.day;
    const alreadyDone = completedSet.has(dayNum);
    void audio.playChapterQueue(currentDay.chapters, () => {
      if (!alreadyDone) {
        togglePlanDayComplete(planId, dayNum);
        showToast(`Finished listening! Day ${dayNum} marked complete.`);
      }
    });
  };

  const handleToggleCustomBook = (slug: string) => {
    setCustomBookSlugs((prev) => {
      if (prev.includes(slug)) {
        return prev.filter((s) => s !== slug);
      }
      if (prev.length >= 5) {
        showToast('Select up to 5 books for a custom reading plan');
        return prev;
      }
      return [...prev, slug];
    });
  };

  const handleCreateCustomPlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (customBookSlugs.length === 0) {
      showToast('Please select at least 1 Bible book');
      return;
    }
    const plan = buildCustomReadingPlan(
      customBookSlugs,
      customDuration,
      customTitle.trim() || undefined,
    );
    startReadingPlan(plan.id, plan);
    setCustomOpen(false);
    setCustomTitle('');
    showToast(`Created & started custom plan: ${plan.title}`);
    setAnnouncement(`Created and started custom plan ${plan.title}.`);
  };

  const isCurrentDayDone = currentDay ? completedSet.has(currentDay.day) : false;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Header & Breadcrumb */}
      <header>
        <nav aria-label="Breadcrumb" style={{ marginBottom: 10 }}>
          <ol
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              listStyle: 'none',
              padding: 0,
              margin: 0,
              fontSize: 13,
              color: 'var(--muted)',
            }}
          >
            <li>
              <button
                type="button"
                className="link-btn"
                style={{ fontSize: 13 }}
                onClick={onBackHome}
              >
                Home
              </button>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" style={{ color: 'var(--ink)', fontWeight: 500 }}>
              Daily Practice
            </li>
          </ol>
        </nav>

        <span className="eyebrow" style={{ color: 'var(--gold)' }}>
          DAILY PRACTICE STUDIO · KJV STUDY COMPANION
        </span>
        <h1 style={{ fontSize: 'clamp(28px, 4vw, 38px)', marginTop: 6, marginBottom: 8 }}>
          Daily Bible Reading, Memory &amp; Prayer
        </h1>
        <p style={{ color: 'var(--muted)', fontSize: 15, maxWidth: 680, marginBottom: 18 }}>
          Stay anchored in Scripture every day with structured KJV reading plans, active-recall
          memorization drills, and a distraction-free guided prayer timer.
        </p>

        {/* Accessible Tabs */}
        <div
          role="tablist"
          aria-label="Daily Practice sections"
          className="chip-row"
          style={{ gap: 8 }}
        >
          <button
            type="button"
            role="tab"
            id="daily-tab-plans"
            aria-selected={activeTab === 'plans'}
            aria-controls="daily-panel-plans"
            className={`btn ${activeTab === 'plans' ? '' : 'secondary'}`}
            style={{ minHeight: 44 }}
            data-testid="tab-reading-plans"
            onClick={() => setActiveTab('plans')}
          >
            <Calendar size={16} aria-hidden="true" />
            <span>Reading Plans</span>
          </button>
          <button
            type="button"
            role="tab"
            id="daily-tab-memory"
            aria-selected={activeTab === 'memory'}
            aria-controls="daily-panel-memory"
            className={`btn ${activeTab === 'memory' ? '' : 'secondary'}`}
            style={{ minHeight: 44 }}
            data-testid="tab-scripture-memory"
            onClick={() => setActiveTab('memory')}
          >
            <Brain size={16} aria-hidden="true" />
            <span>
              Scripture Memory
              {state.memoryVerses.length > 0 ? ` (${state.memoryVerses.length})` : ''}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            id="daily-tab-prayer"
            aria-selected={activeTab === 'prayer'}
            aria-controls="daily-panel-prayer"
            className={`btn ${activeTab === 'prayer' ? '' : 'secondary'}`}
            style={{ minHeight: 44 }}
            data-testid="tab-guided-prayer"
            onClick={() => setActiveTab('prayer')}
          >
            <Heart size={16} aria-hidden="true" />
            <span>Guided Prayer</span>
          </button>
        </div>
      </header>

      {/* TAB 1: READING PLANS */}
      {activeTab === 'plans' && (
        <div
          id="daily-panel-plans"
          role="tabpanel"
          aria-labelledby="daily-tab-plans"
          style={{ display: 'flex', flexDirection: 'column', gap: 28 }}
        >
          {/* Active Plan Hero Card */}
          {activePlan && currentDay && (
            <section
              className="card plans-hero-card"
              aria-label="My Active Reading Plan"
              data-testid="active-plan-hero"
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 12,
                  marginBottom: 14,
                }}
              >
                <div>
                  <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                    MY ACTIVE PLAN · DAY {currentDay.day} OF {activePlan.durationDays}
                  </span>
                  <h2 style={{ fontSize: 26, marginTop: 4, marginBottom: 4 }}>
                    {activePlan.title}
                  </h2>
                  <p style={{ color: 'var(--muted)', fontSize: 14, margin: 0 }}>
                    {activePlan.subtitle}
                  </p>
                </div>

                <div className="chip-row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn secondary sm"
                    style={{ minHeight: 44 }}
                    disabled={currentDay.day <= 1}
                    aria-label="Previous plan day"
                    onClick={() => setViewingDayNum((d) => Math.max(1, d - 1))}
                  >
                    <ChevronLeft size={15} aria-hidden="true" />
                    <span>Prev Day</span>
                  </button>
                  <button
                    type="button"
                    className="btn secondary sm"
                    style={{ minHeight: 44 }}
                    disabled={currentDay.day >= activePlan.durationDays}
                    aria-label="Next plan day"
                    onClick={() =>
                      setViewingDayNum((d) => Math.min(activePlan.durationDays, d + 1))
                    }
                  >
                    <span>Next Day</span>
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Progress Bar */}
              <div style={{ marginBottom: 18 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: 13,
                    marginBottom: 6,
                  }}
                >
                  <span
                    className="mono"
                    style={{ fontWeight: 600, color: 'var(--primary)' }}
                    data-testid="active-plan-progress-text"
                  >
                    {progressPct}% complete · {completedDays.length} of {activePlan.durationDays}{' '}
                    days
                  </span>
                  <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
                    ~{activePlan.estMinutesPerDay} min/day
                  </span>
                </div>
                <div
                  className="plan-progress-track"
                  role="progressbar"
                  aria-valuenow={progressPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${activePlan.title} completion progress`}
                >
                  <div
                    className="plan-progress-fill"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* Today's Reading Card */}
              <div
                style={{
                  padding: 18,
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--surface-elevated)',
                  border: '1px solid var(--line)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    marginBottom: 10,
                  }}
                >
                  <div>
                    <span className="eyebrow" style={{ color: 'var(--primary)' }}>
                      DAY {currentDay.day} READING
                    </span>
                    <h3 style={{ fontSize: 19, marginTop: 2, marginBottom: 0 }}>
                      {currentDay.title}
                    </h3>
                  </div>

                  {/* Compiled Study Visuals & Apostle Teachings badges */}
                  <div className="chip-row" style={{ gap: 6 }}>
                    {dayStudyCounts.teachingsCount > 0 && (
                      <span className="pill-badge" title="Apostle Teachings linked to today's chapters">
                        <Sparkles size={12} aria-hidden="true" />
                        <span>
                          {dayStudyCounts.teachingsCount}{' '}
                          {dayStudyCounts.teachingsCount === 1
                            ? 'Apostle Teaching'
                            : 'Apostle Teachings'}
                        </span>
                      </span>
                    )}
                    {dayStudyCounts.visualsCount > 0 && (
                      <span className="pill-badge" title="Study Bible visuals & maps for today's chapters">
                        <Compass size={12} aria-hidden="true" />
                        <span>
                          {dayStudyCounts.visualsCount}{' '}
                          {dayStudyCounts.visualsCount === 1 ? 'Study Visual' : 'Study Visuals'}
                        </span>
                      </span>
                    )}
                  </div>
                </div>

                {currentDay.focusPrompt && (
                  <p style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 12 }}>
                    {currentDay.focusPrompt}
                  </p>
                )}

                {/* Chapter Pills */}
                <div
                  className="plan-day-chapters"
                  role="group"
                  aria-label={`Chapters for Day ${currentDay.day}`}
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}
                >
                  {currentDay.chapters.map((ch) => (
                    <button
                      key={`${ch.bookSlug}-${ch.chapter}`}
                      type="button"
                      className="btn secondary sm"
                      style={{ minHeight: 40 }}
                      onClick={() => onOpenBible(ch.bookSlug, ch.chapter, 1)}
                    >
                      <BookOpen size={13} aria-hidden="true" />
                      <span>
                        {ch.bookName} {ch.chapter}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Action Buttons */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {audio && currentDay.chapters.length > 0 && (
                    <button
                      type="button"
                      className="btn"
                      style={{ minHeight: 44 }}
                      data-testid="listen-todays-reading-btn"
                      onClick={handleListenTodaysReading}
                    >
                      <Headphones size={15} aria-hidden="true" />
                      <span>Listen Today&apos;s Reading</span>
                    </button>
                  )}

                  {currentDay.chapters[0] && (
                    <button
                      type="button"
                      className="btn secondary"
                      style={{ minHeight: 44 }}
                      onClick={() =>
                        onOpenBible(
                          currentDay.chapters[0].bookSlug,
                          currentDay.chapters[0].chapter,
                          1,
                        )
                      }
                    >
                      <BookOpen size={15} aria-hidden="true" />
                      <span>Read in Study Bible</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className={`btn ${isCurrentDayDone ? 'secondary' : ''}`}
                    style={{
                      minHeight: 44,
                      borderColor: isCurrentDayDone ? 'var(--good)' : undefined,
                      color: isCurrentDayDone ? 'var(--good)' : undefined,
                    }}
                    aria-pressed={isCurrentDayDone}
                    data-testid="toggle-day-complete-btn"
                    onClick={handleToggleDayComplete}
                  >
                    <CheckCircle2 size={15} aria-hidden="true" />
                    <span>
                      {isCurrentDayDone
                        ? `Day ${currentDay.day} Complete`
                        : `Mark Day ${currentDay.day} Complete`}
                    </span>
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Curated Reading Plans Grid */}
          <section aria-label="Curated Reading Plans">
            <div style={{ marginBottom: 14 }}>
              <span className="eyebrow" style={{ color: 'var(--primary)' }}>
                CURATED KJV PLANS
              </span>
              <h2 style={{ fontSize: 22, marginTop: 4 }}>Choose a Bible Reading Plan</h2>
            </div>

            <div className="plans-grid">
              {CURATED_READING_PLANS.map((plan) => {
                const isActive = activePlan?.id === plan.id;
                const planCompleted = (state.completedPlanDays[plan.id] ?? []).length;
                return (
                  <article key={plan.id} className="card plan-card">
                    <div>
                      <div
                        className="chip-row"
                        style={{ justifyContent: 'space-between', gap: 6, marginBottom: 10 }}
                      >
                        <span className="pill-badge">{plan.category}</span>
                        <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
                          <Clock
                            size={12}
                            aria-hidden="true"
                            style={{ verticalAlign: '-1px', marginRight: 4 }}
                          />
                          {plan.durationDays} days · ~{plan.estMinutesPerDay}m/day
                        </span>
                      </div>

                      <h3 style={{ fontSize: 19, marginBottom: 6 }}>{plan.title}</h3>
                      <p style={{ fontSize: 14, color: 'var(--muted)', lineHeight: 1.55 }}>
                        {plan.subtitle}
                      </p>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        marginTop: 14,
                      }}
                    >
                      <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
                        {planCompleted > 0
                          ? `${planCompleted}/${plan.durationDays} days done`
                          : `${plan.days.reduce((s, d) => s + d.chapters.length, 0)} chapters`}
                      </span>

                      <button
                        type="button"
                        className={`btn sm ${isActive ? 'secondary' : ''}`}
                        style={{ minHeight: 44 }}
                        aria-pressed={isActive}
                        data-testid={`start-plan-${plan.id}`}
                        onClick={() => handleStartCuratedPlan(plan.id, plan.title)}
                      >
                        {isActive ? 'Active Plan' : 'Start Plan'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Collapsible Custom Plan Builder */}
          <section className="card" aria-label="Custom Reading Plan Builder" style={{ padding: 20 }}>
            <button
              type="button"
              className="btn secondary"
              style={{
                width: '100%',
                minHeight: 44,
                justifyContent: 'space-between',
              }}
              aria-expanded={customOpen}
              data-testid="toggle-custom-plan-builder"
              onClick={() => setCustomOpen((o) => !o)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Wrench size={16} aria-hidden="true" />
                <span>Build a Custom Reading Plan (Pick 1–5 Bible Books)</span>
              </span>
              {customOpen ? (
                <ChevronUp size={16} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} aria-hidden="true" />
              )}
            </button>

            {customOpen && (
              <form
                onSubmit={handleCreateCustomPlan}
                style={{
                  marginTop: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 16,
                }}
              >
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: 14,
                  }}
                >
                  <div>
                    <label
                      htmlFor={customTitleId}
                      style={{ display: 'block', fontSize: 13.5, fontWeight: 600, marginBottom: 6 }}
                    >
                      Custom Plan Title (Optional)
                    </label>
                    <input
                      id={customTitleId}
                      type="text"
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder="e.g. John & Romans Deep Study"
                      style={{
                        width: '100%',
                        minHeight: 44,
                        padding: '8px 12px',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--line-control)',
                        background: 'var(--surface)',
                        color: 'var(--ink)',
                      }}
                    />
                  </div>

                  <div>
                    <span
                      style={{ display: 'block', fontSize: 13.5, fontWeight: 600, marginBottom: 6 }}
                    >
                      Duration (Days)
                    </span>
                    <div
                      className="chip-row"
                      role="group"
                      aria-label="Custom plan duration"
                      style={{ gap: 6 }}
                    >
                      {CUSTOM_DURATIONS.map((d) => (
                        <button
                          key={d}
                          type="button"
                          className={`btn sm ${customDuration === d ? '' : 'secondary'}`}
                          style={{ minHeight: 44 }}
                          aria-pressed={customDuration === d}
                          onClick={() => setCustomDuration(d)}
                        >
                          {d}d
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginBottom: 8,
                    }}
                  >
                    <label
                      htmlFor={bookSearchId}
                      style={{ fontSize: 13.5, fontWeight: 600 }}
                    >
                      Select 1–5 Bible Books ({customBookSlugs.length}/5 selected)
                    </label>
                    <input
                      id={bookSearchId}
                      type="search"
                      value={bookSearch}
                      onChange={(e) => setBookSearch(e.target.value)}
                      placeholder="Filter books..."
                      style={{
                        minHeight: 38,
                        padding: '6px 10px',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--line-control)',
                        background: 'var(--surface)',
                        color: 'var(--ink)',
                        fontSize: 13,
                      }}
                    />
                  </div>

                  <div
                    role="group"
                    aria-label="Bible books for custom plan"
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 6,
                      maxHeight: 200,
                      overflowY: 'auto',
                      padding: 10,
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--surface-elevated)',
                      border: '1px solid var(--line)',
                    }}
                  >
                    {filteredBooks.map((book) => {
                      const selected = customBookSlugs.includes(book.slug);
                      return (
                        <button
                          key={book.slug}
                          type="button"
                          className={`btn sm ${selected ? '' : 'secondary'}`}
                          style={{ minHeight: 38, fontSize: 12.5 }}
                          aria-pressed={selected}
                          onClick={() => handleToggleCustomBook(book.slug)}
                        >
                          {book.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <button
                    type="submit"
                    className="btn"
                    style={{ minHeight: 44 }}
                    disabled={customBookSlugs.length === 0}
                    data-testid="create-custom-plan-btn"
                  >
                    <Layers size={15} aria-hidden="true" />
                    <span>Create &amp; Start Custom Plan</span>
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: SCRIPTURE MEMORY */}
      {activeTab === 'memory' && (
        <div
          id="daily-panel-memory"
          role="tabpanel"
          aria-labelledby="daily-tab-memory"
        >
          <ScriptureMemoryDrill onOpenBible={onOpenBible} />
        </div>
      )}

      {/* TAB 3: GUIDED PRAYER */}
      {activeTab === 'prayer' && (
        <div
          id="daily-panel-prayer"
          role="tabpanel"
          aria-labelledby="daily-tab-prayer"
        >
          <GuidedPrayerStudio />
        </div>
      )}
    </div>
  );
};
