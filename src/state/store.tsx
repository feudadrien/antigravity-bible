import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { LEARNING_PATHS, SOM_DAYS, SOM_MODULES, getLessonById } from '../data';
import { mediaKeyForPlate } from '../data/mediaKeys';
import type {
  ActiveReadingPlanState,
  AudioPlaybackBookmark,
  AudioReaderPreferences,
  BibleFontSize,
  BibleLayoutMode,
  CertificateRecord,
  ChatMessage,
  ChatSession,
  CustomStudyResourceRecord,
  HighlightCategory,
  JournalEntry,
  MemoryVerseCard,
  MissedQuestionRecord,
  PhraseHighlight,
  PlayerMode,
  ReadingPlanDefinition,
  SavedBibleVisual,
  SavedItem,
  StudyDiagramHotspot,
  ThemeMode,
  VerseNote,
} from '../data/types';
import {
  clearAllAudioBlobs,
  clearAllVisualBlobs,
  deleteVisualBlob,
  deleteVisualBlobs,
} from './mediaStore';

export const STORAGE_KEY = 'rcn_academy_expanded_v1';

export interface QuizProgressMap {
  [lessonId: string]: {
    answeredCorrect: number[];
    wrongAttempts: Record<number, number[]>;
  };
}

export interface DevotionCompletion {
  completedAt: string;
  reflection: string;
  title?: string;
  completed?: boolean;
}

export interface PersistedState {
  version: number;
  themeMode: ThemeMode;
  playerMode: PlayerMode;
  guidedLocksEnabled: boolean;
  showTeachings: boolean;
  showWordStudy: boolean;
  showStudyVisuals: boolean;
  bibleFontSize: BibleFontSize;
  bibleLayout: BibleLayoutMode;
  liveAiEnabled: boolean;
  telemetryEnabled: boolean;
  learnerName: string;
  points: number;
  studyDates: string[];
  completedLessons: string[];
  completedDevotions: Record<string, DevotionCompletion>;
  quizProgress: QuizProgressMap;
  quizStats: {
    firstTryCorrect: number;
    firstTryTotal: number;
  };
  missedQuestions: MissedQuestionRecord[];
  studyMinutes: number;
  bibleHighlights: Record<string, HighlightCategory>;
  phraseHighlights: PhraseHighlight[];
  verseNotes: Record<string, VerseNote>;
  savedItems: SavedItem[];
  unlockedPaths: string[];
  journalEntries: JournalEntry[];
  savedVisuals: SavedBibleVisual[];
  customStudyResources: CustomStudyResourceRecord[];
  certificates: CertificateRecord[];
  chatSessions: ChatSession[];
  activeChatId: string | null;
  audioPreferences: AudioReaderPreferences;
  audioPlaybackBookmark?: AudioPlaybackBookmark | null;
  activeReadingPlan: ActiveReadingPlanState | null;
  completedPlanDays: Record<string, number[]>;
  memoryVerses: MemoryVerseCard[];
  prayerSessionsCount: number;
  somChecklistProgress: Record<string, number[]>;
}

export const DEFAULT_AUDIO_PREFERENCES: AudioReaderPreferences = {
  engine: 'ai-dramatized',
  narratorPreset: 'classic-deep',
  musicMood: 'auto',
  voiceVolume: 1,
  musicVolume: 0.32,
  playbackRate: 1,
  autoAdvanceChapter: true,
  autoScrollVerse: true,
  autoDuckMusic: true,
  classicDramatized: false,
  bibleBrainApiKey: '',
};

export const DEFAULT_STATE: PersistedState = {
  version: 2,
  themeMode: 'system',
  playerMode: 'inline',
  guidedLocksEnabled: true,
  showTeachings: true,
  showWordStudy: false,
  showStudyVisuals: true,
  bibleFontSize: 'md',
  bibleLayout: 'verse',
  liveAiEnabled: true,
  telemetryEnabled: true,
  learnerName: 'Student of the Word',
  points: 0,
  studyDates: [],
  completedLessons: [],
  completedDevotions: {},
  quizProgress: {},
  quizStats: { firstTryCorrect: 0, firstTryTotal: 0 },
  missedQuestions: [],
  studyMinutes: 0,
  bibleHighlights: {},
  phraseHighlights: [],
  verseNotes: {},
  savedItems: [],
  unlockedPaths: [],
  journalEntries: [],
  savedVisuals: [],
  customStudyResources: [],
  certificates: [],
  chatSessions: [],
  activeChatId: null,
  audioPreferences: DEFAULT_AUDIO_PREFERENCES,
  audioPlaybackBookmark: null,
  activeReadingPlan: null,
  completedPlanDays: {},
  memoryVerses: [],
  prayerSessionsCount: 0,
  somChecklistProgress: {},
};

export function todayIsoDate(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function yesterdayIsoDate(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return todayIsoDate(d);
}

export function computeStreak(studyDates: string[]): number {
  if (!Array.isArray(studyDates) || studyDates.length === 0) return 0;
  const set = new Set(studyDates);
  const today = todayIsoDate();
  const yest = yesterdayIsoDate();
  const cursor = set.has(today)
    ? new Date()
    : set.has(yest)
      ? (() => {
          const d = new Date();
          d.setDate(d.getDate() - 1);
          return d;
        })()
      : null;
  if (!cursor) return 0;
  let streak = 0;
  while (set.has(todayIsoDate(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

const LEGACY_HL_MAP: Record<string, HighlightCategory> = {
  gold: 'promises',
  sage: 'life',
  clay: 'warning',
  slate: 'study',
  promises: 'promises',
  life: 'life',
  warning: 'warning',
  study: 'study',
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function migrateState(raw: unknown): PersistedState {
  if (!isPlainObject(raw)) return DEFAULT_STATE;
  const obj = raw;
  const themeMode: ThemeMode =
    obj.themeMode === 'light' || obj.themeMode === 'dark' || obj.themeMode === 'system'
      ? obj.themeMode
      : 'system';
  const playerMode: PlayerMode =
    obj.playerMode === 'top' || obj.playerMode === 'inline' ? obj.playerMode : 'inline';
  const bibleFontSize: BibleFontSize =
    obj.bibleFontSize === 'sm' || obj.bibleFontSize === 'md' || obj.bibleFontSize === 'lg'
      ? obj.bibleFontSize
      : DEFAULT_STATE.bibleFontSize;
  const bibleLayout: BibleLayoutMode =
    obj.bibleLayout === 'verse' || obj.bibleLayout === 'paragraph'
      ? obj.bibleLayout
      : DEFAULT_STATE.bibleLayout;

  const rawHl = isPlainObject(obj.bibleHighlights) ? obj.bibleHighlights : {};
  const bibleHighlights: Record<string, HighlightCategory> = {};
  for (const [k, v] of Object.entries(rawHl)) {
    if (typeof v === 'string') {
      bibleHighlights[k] = LEGACY_HL_MAP[v] ?? 'promises';
    }
  }

  const rawDevotions = isPlainObject(obj.completedDevotions) ? obj.completedDevotions : {};
  const completedDevotions: Record<string, DevotionCompletion> = {};
  for (const [iso, entry] of Object.entries(rawDevotions)) {
    if (!isPlainObject(entry)) continue;
    completedDevotions[iso] = {
      completedAt: typeof entry.completedAt === 'string' ? entry.completedAt : '',
      reflection: typeof entry.reflection === 'string' ? entry.reflection : '',
      title: typeof entry.title === 'string' ? entry.title : undefined,
      // Legacy entries persisted before the `completed` flag existed represent completed devotions.
      completed: typeof entry.completed === 'boolean' ? entry.completed : true,
    };
  }

  const rawQuizStats = isPlainObject(obj.quizStats) ? obj.quizStats : {};
  const firstTryCorrect =
    typeof rawQuizStats.firstTryCorrect === 'number' &&
    Number.isFinite(rawQuizStats.firstTryCorrect) &&
    rawQuizStats.firstTryCorrect >= 0
      ? Math.floor(rawQuizStats.firstTryCorrect)
      : 0;
  const firstTryTotal =
    typeof rawQuizStats.firstTryTotal === 'number' &&
    Number.isFinite(rawQuizStats.firstTryTotal) &&
    rawQuizStats.firstTryTotal >= 0
      ? Math.floor(rawQuizStats.firstTryTotal)
      : 0;

  const rawVerseNotes = isPlainObject(obj.verseNotes) ? obj.verseNotes : {};
  const verseNotes: Record<string, VerseNote> = {};
  for (const [k, v] of Object.entries(rawVerseNotes)) {
    if (isPlainObject(v) && typeof v.text === 'string') {
      verseNotes[k] = v as unknown as VerseNote;
    }
  }

  const rawQuizProgress = isPlainObject(obj.quizProgress) ? obj.quizProgress : {};
  const quizProgress: QuizProgressMap = {};
  for (const [lessonId, qp] of Object.entries(rawQuizProgress)) {
    if (!isPlainObject(qp)) continue;
    quizProgress[lessonId] = {
      answeredCorrect: Array.isArray(qp.answeredCorrect)
        ? qp.answeredCorrect.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
        : [],
      wrongAttempts: isPlainObject(qp.wrongAttempts)
        ? (qp.wrongAttempts as Record<number, number[]>)
        : {},
    };
  }

  const points =
    typeof obj.points === 'number' && Number.isFinite(obj.points) && obj.points >= 0
      ? Math.floor(obj.points)
      : DEFAULT_STATE.points;
  const studyMinutes =
    typeof obj.studyMinutes === 'number' &&
    Number.isFinite(obj.studyMinutes) &&
    obj.studyMinutes >= 0
      ? Math.floor(obj.studyMinutes)
      : DEFAULT_STATE.studyMinutes;

  return {
    ...DEFAULT_STATE,
    version: 2,
    themeMode,
    playerMode,
    guidedLocksEnabled:
      typeof obj.guidedLocksEnabled === 'boolean'
        ? obj.guidedLocksEnabled
        : DEFAULT_STATE.guidedLocksEnabled,
    showTeachings:
      typeof obj.showTeachings === 'boolean' ? obj.showTeachings : DEFAULT_STATE.showTeachings,
    showWordStudy:
      typeof obj.showWordStudy === 'boolean' ? obj.showWordStudy : DEFAULT_STATE.showWordStudy,
    showStudyVisuals:
      typeof obj.showStudyVisuals === 'boolean'
        ? obj.showStudyVisuals
        : DEFAULT_STATE.showStudyVisuals,
    bibleFontSize,
    bibleLayout,
    liveAiEnabled:
      typeof obj.liveAiEnabled === 'boolean' ? obj.liveAiEnabled : DEFAULT_STATE.liveAiEnabled,
    telemetryEnabled:
      typeof obj.telemetryEnabled === 'boolean'
        ? obj.telemetryEnabled
        : DEFAULT_STATE.telemetryEnabled,
    learnerName:
      typeof obj.learnerName === 'string' && obj.learnerName.trim()
        ? obj.learnerName
        : DEFAULT_STATE.learnerName,
    points,
    studyMinutes,
    bibleHighlights,
    completedDevotions,
    quizProgress,
    quizStats: { firstTryCorrect, firstTryTotal },
    phraseHighlights: Array.isArray(obj.phraseHighlights)
      ? (obj.phraseHighlights as PhraseHighlight[])
      : [],
    verseNotes,
    missedQuestions: Array.isArray(obj.missedQuestions)
      ? (obj.missedQuestions as MissedQuestionRecord[])
      : [],
    certificates: Array.isArray(obj.certificates)
      ? (obj.certificates as CertificateRecord[])
      : [],
    completedLessons: Array.isArray(obj.completedLessons)
      ? obj.completedLessons.filter((x): x is string => typeof x === 'string')
      : [],
    studyDates: Array.isArray(obj.studyDates)
      ? obj.studyDates.filter((x): x is string => typeof x === 'string')
      : [],
    savedItems: Array.isArray(obj.savedItems) ? (obj.savedItems as SavedItem[]) : [],
    unlockedPaths: Array.isArray(obj.unlockedPaths)
      ? obj.unlockedPaths.filter((x): x is string => typeof x === 'string')
      : [],
    journalEntries: Array.isArray(obj.journalEntries) ? (obj.journalEntries as JournalEntry[]) : [],
    savedVisuals: Array.isArray(obj.savedVisuals) ? (obj.savedVisuals as SavedBibleVisual[]) : [],
    customStudyResources: Array.isArray(obj.customStudyResources)
      ? (obj.customStudyResources as CustomStudyResourceRecord[])
      : [],
    chatSessions: Array.isArray(obj.chatSessions) ? (obj.chatSessions as ChatSession[]) : [],
    activeChatId: typeof obj.activeChatId === 'string' ? obj.activeChatId : null,
    audioPreferences: {
      ...DEFAULT_AUDIO_PREFERENCES,
      ...(isPlainObject(obj.audioPreferences)
        ? (obj.audioPreferences as Partial<AudioReaderPreferences>)
        : {}),
    },
    audioPlaybackBookmark: isPlainObject(obj.audioPlaybackBookmark)
      ? (obj.audioPlaybackBookmark as unknown as AudioPlaybackBookmark)
      : null,
    activeReadingPlan:
      isPlainObject(obj.activeReadingPlan) &&
      typeof obj.activeReadingPlan.planId === 'string' &&
      typeof obj.activeReadingPlan.startedIso === 'string'
        ? (obj.activeReadingPlan as unknown as ActiveReadingPlanState)
        : null,
    completedPlanDays: (() => {
      const rawMap = isPlainObject(obj.completedPlanDays) ? obj.completedPlanDays : {};
      const out: Record<string, number[]> = {};
      for (const [planId, days] of Object.entries(rawMap)) {
        if (!Array.isArray(days)) continue;
        const valid = Array.from(
          new Set(
            days
              .filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 1)
              .map((n) => Math.floor(n)),
          ),
        ).sort((a, b) => a - b);
        out[planId] = valid;
      }
      return out;
    })(),
    memoryVerses: Array.isArray(obj.memoryVerses)
      ? (obj.memoryVerses as unknown[])
          .filter(
            (v): v is MemoryVerseCard =>
              isPlainObject(v) &&
              typeof v.id === 'string' &&
              typeof v.ref === 'string' &&
              typeof v.text === 'string' &&
              typeof v.bookSlug === 'string' &&
              typeof v.chapter === 'number' &&
              typeof v.verseStart === 'number',
          )
          .map((v) => ({
            ...v,
            stage: v.stage === 1 || v.stage === 2 || v.stage === 3 || v.stage === 4 ? v.stage : 1,
            masteredCount:
              typeof v.masteredCount === 'number' && Number.isFinite(v.masteredCount) && v.masteredCount >= 0
                ? Math.floor(v.masteredCount)
                : 0,
            nextReviewIso: typeof v.nextReviewIso === 'string' ? v.nextReviewIso : todayIsoDate(),
            addedAt: typeof v.addedAt === 'string' ? v.addedAt : new Date().toISOString(),
          }))
      : [],
    prayerSessionsCount:
      typeof obj.prayerSessionsCount === 'number' &&
      Number.isFinite(obj.prayerSessionsCount) &&
      obj.prayerSessionsCount >= 0
        ? Math.floor(obj.prayerSessionsCount)
        : 0,
    somChecklistProgress: (() => {
      if (!isPlainObject(obj.somChecklistProgress)) return {};
      const out: Record<string, number[]> = {};
      for (const [lessonId, list] of Object.entries(obj.somChecklistProgress)) {
        if (!Array.isArray(list)) continue;
        const valid = Array.from(
          new Set(
            list
              .filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0)
              .map((n) => Math.floor(n)),
          ),
        ).sort((a, b) => a - b);
        if (valid.length > 0) out[lessonId] = valid;
      }
      return out;
    })(),
  };
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    return migrateState(JSON.parse(raw));
  } catch {
    return DEFAULT_STATE;
  }
}

function resolveSystemDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export const SOM_CORE_DAY_IDS = SOM_DAYS.map((d) => d.lessonId).filter((x): x is string =>
  Boolean(x),
);

export const SOM_ALL_IDS = [
  ...SOM_CORE_DAY_IDS,
  ...SOM_MODULES.map((m) => m.lessonId).filter((x): x is string => Boolean(x)),
].filter((v, idx, arr) => arr.indexOf(v) === idx);

function syncCertificates(state: PersistedState): {
  certificates: CertificateRecord[];
  newlyEarned: CertificateRecord[];
} {
  const existing = [...state.certificates];
  const existingTargets = new Set(existing.map((c) => c.targetId));
  const newlyEarned: CertificateRecord[] = [];
  const now = new Date().toISOString();

  for (const path of LEARNING_PATHS) {
    const allDone = path.coreLessons.every((cl) => state.completedLessons.includes(cl.id));
    if (allDone && !existingTargets.has(path.id)) {
      const cert: CertificateRecord = {
        id: `cert-${path.id}`,
        targetId: path.id,
        kind: 'path',
        title: path.title,
        subtitle: `Path ${path.number} · ${path.tier}`,
        lessonsCount: path.coreLessons.length,
        learnerName: state.learnerName || 'Student of the Word',
        earnedAt: now,
      };
      existing.push(cert);
      newlyEarned.push(cert);
    }
  }

  const allSomDaysDone =
    SOM_CORE_DAY_IDS.length > 0 &&
    SOM_CORE_DAY_IDS.every((id) => state.completedLessons.includes(id));
  const allSomGuidesDone =
    SOM_ALL_IDS.length > 0 && SOM_ALL_IDS.every((id) => state.completedLessons.includes(id));

  if (allSomDaysDone || allSomGuidesDone) {
    const targetSubtitle = allSomGuidesDone
      ? `12-Day Seminary Track · Full Faculty Honors (${SOM_ALL_IDS.length}/${SOM_ALL_IDS.length})`
      : `12-Day Seminary Track (${SOM_CORE_DAY_IDS.length} Convocation Days)`;
    const targetCount = allSomGuidesDone ? SOM_ALL_IDS.length : SOM_CORE_DAY_IDS.length;
    const existingIdx = existing.findIndex((c) => c.targetId === 'som-2026');

    if (existingIdx < 0) {
      const cert: CertificateRecord = {
        id: 'cert-som-2026',
        targetId: 'som-2026',
        kind: 'som',
        title: 'RCN School of Ministry 2026',
        subtitle: targetSubtitle,
        lessonsCount: targetCount,
        learnerName: state.learnerName || 'Student of the Word',
        earnedAt: now,
      };
      existing.push(cert);
      newlyEarned.push(cert);
    } else if (allSomGuidesDone && existing[existingIdx].lessonsCount < SOM_ALL_IDS.length) {
      existing[existingIdx] = {
        ...existing[existingIdx],
        subtitle: targetSubtitle,
        lessonsCount: targetCount,
      };
    }
  }

  return { certificates: existing, newlyEarned };
}

export function buildMarkdownExport(state: PersistedState): string {
  const lines: string[] = [
    '# RCN Academy — Study Journal Export',
    `Exported: ${new Date().toISOString().slice(0, 10)}`,
    `Points: ${state.points} | Completed Lessons: ${state.completedLessons.length} | Streak: ${computeStreak(state.studyDates)} day(s)`,
    '',
  ];

  const entries = [...state.journalEntries].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
  if (entries.length > 0) {
    lines.push('## Reflections & Study Notes', '');
    for (const e of entries) {
      lines.push(`### ${e.title}`);
      if (e.subtitle) lines.push(`*${e.subtitle} · ${e.updatedAt.slice(0, 10)}*`);
      lines.push('', e.body || '(Completed)', '', '---', '');
    }
  }

  const notes = Object.values(state.verseNotes);
  if (notes.length > 0) {
    lines.push('## Bible Verse Notes', '');
    for (const n of notes) {
      lines.push(`- **${n.ref}**: ${n.text}`);
    }
    lines.push('');
  }

  const hlEntries = Object.entries(state.bibleHighlights);
  if (hlEntries.length > 0 || state.phraseHighlights.length > 0) {
    lines.push('## Bible Highlights', '');
    for (const [k, cat] of hlEntries) {
      lines.push(`- \`${k}\` (${cat})`);
    }
    for (const ph of state.phraseHighlights) {
      lines.push(`- **${ph.ref}** (${ph.category}): "${ph.text}"`);
    }
    lines.push('');
  }

  if (state.savedVisuals.length > 0) {
    lines.push('## Study Bible Visual Plates', '');
    for (const v of state.savedVisuals) {
      lines.push(
        `- **${v.ref}** — ${v.title} (${v.mode}, ${v.style}, ${v.aspectRatio}, ${v.panels.length} plate${v.panels.length === 1 ? '' : 's'}) · saved ${v.createdAt.slice(0, 10)}`,
      );
    }
    lines.push('');
  }

  if (state.certificates.length > 0) {
    lines.push('## Certificates Earned', '');
    for (const c of state.certificates) {
      lines.push(`- **${c.title}** (${c.subtitle}) — awarded ${c.earnedAt.slice(0, 10)}`);
    }
    lines.push('');
  }

  const checklistEntries = Object.entries(state.somChecklistProgress || {}).filter(
    ([, indices]) => indices.length > 0,
  );
  if (checklistEntries.length > 0) {
    lines.push('## SOM Ministerial Field Checklist Progress', '');
    for (const [lessonId, indices] of checklistEntries) {
      const lessonObj = getLessonById(lessonId);
      const title = lessonObj?.title || lessonId;
      const total = lessonObj?.takeaways?.length || indices.length;
      lines.push(`- **${title}** (${indices.length}/${total} checked)`);
      indices.forEach((idx) => {
        const text = lessonObj?.takeaways?.[idx];
        if (text) lines.push(`  - [x] ${text}`);
      });
    }
    lines.push('');
  }

  return lines.join('\n');
}

interface StoreContextValue {
  state: PersistedState;
  resolvedTheme: 'light' | 'dark';
  streakDays: number;
  toast: string | null;
  showToast: (msg: string) => void;
  setThemeMode: (mode: ThemeMode) => void;
  setPlayerMode: (mode: PlayerMode) => void;
  toggleGuidedLocks: () => void;
  unlockPathPreview: (pathId: string) => void;
  setBiblePreferences: (
    patch: Partial<
      Pick<
      PersistedState,
      'showTeachings' | 'showWordStudy' | 'showStudyVisuals' | 'bibleFontSize' | 'bibleLayout'
    >
    >,
  ) => void;
  setLiveAiEnabled: (enabled: boolean) => void;
  setTelemetryEnabled: (enabled: boolean) => void;
  setAudioPreferences: (patch: Partial<AudioReaderPreferences>) => void;
  setAudioPlaybackBookmark: (bookmark: AudioPlaybackBookmark | null) => void;
  setLearnerName: (name: string) => void;
  recordQuizAttempt: (lessonId: string, qIndex: number, optIndex: number, correctIndex: number) => void;
  dismissMissedQuestion: (lessonId: string, qIndex: number) => void;
  completeLesson: (lessonId: string, reflectionText: string) => CertificateRecord[];
  toggleLessonTakeaway: (lessonId: string, itemIndex: number) => void;
  saveDevotionReflection: (isoDate: string, title: string, reflection: string, markComplete?: boolean) => void;
  setVerseHighlight: (verseKey: string, category: HighlightCategory | null) => void;
  addPhraseHighlight: (highlight: Omit<PhraseHighlight, 'id' | 'createdAt'>) => void;
  removePhraseHighlight: (id: string) => void;
  saveVerseNote: (note: Omit<VerseNote, 'updatedAt'>) => void;
  deleteVerseNote: (verseKey: string) => void;
  saveBibleVisual: (
    visual: Omit<SavedBibleVisual, 'id' | 'createdAt'> & { id?: string },
  ) => SavedBibleVisual;
  deleteBibleVisual: (id: string) => void;
  saveCustomStudyResource: (record: CustomStudyResourceRecord) => void;
  mergeSharedStudyResources: (records: CustomStudyResourceRecord[]) => void;
  updateCustomStudyResourceHotspots: (id: string, hotspots: StudyDiagramHotspot[]) => void;
  deleteCustomStudyResource: (id: string) => void;
  addJournalNote: (entry: {
    type: JournalEntry['type'];
    title: string;
    subtitle?: string;
    body: string;
    videoId?: string;
    seconds?: number;
  }) => void;
  updateJournalEntry: (id: string, body: string, title?: string) => void;
  deleteJournalEntry: (id: string) => void;
  toggleSavedItem: (item: Omit<SavedItem, 'savedAt'>) => void;
  savedItemIds: Set<string>;
  isItemSaved: (id: string) => boolean;
  createChatSession: (teacherScope?: string, title?: string) => string;
  selectChatSession: (id: string) => void;
  renameChatSession: (id: string, title: string) => void;
  deleteChatSession: (id: string) => void;
  clearAllChats: () => void;
  appendChatMessages: (sessionId: string, messages: ChatMessage[], titleIfEmpty?: string, teacherScope?: string) => void;
  updateLastAssistantMessage: (sessionId: string, patch: Partial<ChatMessage>) => void;
  exportJsonBackup: () => string;
  importJsonBackup: (jsonText: string) => boolean;
  exportMarkdown: () => string;
  resetProgress: () => void;
  startReadingPlan: (planId: string, customPlan?: ReadingPlanDefinition) => void;
  togglePlanDayComplete: (planId: string, day: number) => void;
  addMemoryVerse: (
    verse: Omit<MemoryVerseCard, 'stage' | 'masteredCount' | 'nextReviewIso' | 'addedAt'>,
  ) => void;
  advanceMemoryVerseStage: (id: string, nextStage: 1 | 2 | 3 | 4, mastered?: boolean) => void;
  removeMemoryVerse: (id: string) => void;
  completePrayerSession: (minutes: number, refTitle: string, reflection?: string) => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const stateRef = useRef<PersistedState>(state);
  stateRef.current = state;

  const [systemDark, setSystemDark] = useState<boolean>(resolveSystemDark);
  const [toast, setToast] = useState<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef(false);
  const skipNextSaveRef = useRef(true);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  const persistStateNow = useCallback(
    (snapshot: PersistedState) => {
      pendingSaveRef.current = false;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
      } catch (err) {
        const isQuota =
          err instanceof DOMException &&
          (err.name === 'QuotaExceededError' ||
            err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
            err.code === 22 ||
            err.code === 1014);
        showToast(
          isQuota
            ? 'Local storage is full — export a backup or remove old visuals to save changes.'
            : 'Could not save study progress to local storage.',
        );
      }
    },
    [showToast],
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    state.themeMode === 'system' ? (systemDark ? 'dark' : 'light') : state.themeMode;

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
  }, [resolvedTheme]);

  // Debounced localStorage persistence (600ms) with flush on pagehide / visibilitychange
  useEffect(() => {
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    pendingSaveRef.current = true;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      persistStateNow(stateRef.current);
    }, 600);
  }, [state, persistStateNow]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const flush = () => {
      if (!pendingSaveRef.current) return;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      persistStateNow(stateRef.current);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flush();
      }
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (pendingSaveRef.current) {
        persistStateNow(stateRef.current);
      }
    };
  }, [persistStateNow]);

  // Cross-tab localStorage synchronization
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      pendingSaveRef.current = false;
      if (e.newValue === null) {
        skipNextSaveRef.current = true;
        stateRef.current = DEFAULT_STATE;
        setState(DEFAULT_STATE);
        return;
      }
      try {
        const parsed = JSON.parse(e.newValue);
        if (!isPlainObject(parsed)) return;
        const migrated = migrateState(parsed);
        skipNextSaveRef.current = true;
        stateRef.current = migrated;
        setState(migrated);
      } catch {
        // ignore malformed cross-tab payload
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const streakDays = useMemo(() => computeStreak(state.studyDates), [state.studyDates]);

  const setThemeMode = useCallback((themeMode: ThemeMode) => {
    setState((prev) => ({ ...prev, themeMode }));
  }, []);

  const setPlayerMode = useCallback((playerMode: PlayerMode) => {
    setState((prev) => ({ ...prev, playerMode }));
  }, []);

  const toggleGuidedLocks = useCallback(() => {
    setState((prev) => {
      const next = !prev.guidedLocksEnabled;
      return { ...prev, guidedLocksEnabled: next };
    });
  }, []);

  const unlockPathPreview = useCallback((pathId: string) => {
    setState((prev) => ({
      ...prev,
      unlockedPaths: prev.unlockedPaths.includes(pathId)
        ? prev.unlockedPaths
        : [...prev.unlockedPaths, pathId],
    }));
  }, []);

  const setBiblePreferences = useCallback(
    (
      patch: Partial<
        Pick<
      PersistedState,
      'showTeachings' | 'showWordStudy' | 'showStudyVisuals' | 'bibleFontSize' | 'bibleLayout'
    >
      >,
    ) => {
      setState((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  const setLiveAiEnabled = useCallback((liveAiEnabled: boolean) => {
    setState((prev) => ({ ...prev, liveAiEnabled }));
  }, []);

  const setTelemetryEnabled = useCallback((telemetryEnabled: boolean) => {
    setState((prev) => ({ ...prev, telemetryEnabled }));
  }, []);

  const setLearnerName = useCallback((learnerName: string) => {
    setState((prev) => ({
      ...prev,
      learnerName,
      certificates: prev.certificates.map((c) => ({ ...c, learnerName })),
    }));
  }, []);

  const recordQuizAttempt = useCallback(
    (lessonId: string, qIndex: number, optIndex: number, correctIndex: number) => {
      setState((prev) => {
        const current = prev.quizProgress[lessonId] ?? {
          answeredCorrect: [],
          wrongAttempts: {},
        };
        if (current.answeredCorrect.includes(qIndex)) return prev;

        const existingWrong = current.wrongAttempts[qIndex] ?? [];
        const isFirstTry = existingWrong.length === 0;
        const isCorrect = optIndex === correctIndex;
        const today = todayIsoDate();
        const studyDates = prev.studyDates.includes(today)
          ? prev.studyDates
          : [...prev.studyDates, today];

        const nextStats = isFirstTry
          ? {
              firstTryTotal: prev.quizStats.firstTryTotal + 1,
              firstTryCorrect: prev.quizStats.firstTryCorrect + (isCorrect ? 1 : 0),
            }
          : prev.quizStats;

        let missedQuestions = prev.missedQuestions;
        if (isFirstTry && !isCorrect) {
          const lesson = getLessonById(lessonId);
          const q = lesson?.quiz[qIndex];
          if (lesson && q) {
            const already = missedQuestions.some(
              (m) => m.lessonId === lessonId && m.questionIndex === qIndex,
            );
            if (!already) {
              missedQuestions = [
                {
                  lessonId,
                  lessonTitle: lesson.shortTitle || lesson.title,
                  pathId: lesson.pathId,
                  questionIndex: qIndex,
                  question: q.question,
                  options: q.options,
                  correctIndex: q.correctIndex,
                  explanation: q.explanation,
                  missedAt: new Date().toISOString(),
                },
                ...missedQuestions,
              ];
            }
          }
        }

        if (isCorrect) {
          return {
            ...prev,
            studyDates,
            quizStats: nextStats,
            missedQuestions,
            quizProgress: {
              ...prev.quizProgress,
              [lessonId]: {
                ...current,
                answeredCorrect: [...current.answeredCorrect, qIndex],
              },
            },
          };
        }

        if (existingWrong.includes(optIndex)) return prev;
        return {
          ...prev,
          studyDates,
          quizStats: nextStats,
          missedQuestions,
          quizProgress: {
            ...prev.quizProgress,
            [lessonId]: {
              ...current,
              wrongAttempts: {
                ...current.wrongAttempts,
                [qIndex]: [...existingWrong, optIndex],
              },
            },
          },
        };
      });
    },
    [],
  );

  const dismissMissedQuestion = useCallback((lessonId: string, qIndex: number) => {
    setState((prev) => ({
      ...prev,
      missedQuestions: prev.missedQuestions.filter(
        (m) => !(m.lessonId === lessonId && m.questionIndex === qIndex),
      ),
    }));
  }, []);

  const toggleLessonTakeaway = useCallback((lessonId: string, itemIndex: number) => {
    if (!Number.isFinite(itemIndex) || itemIndex < 0) return;
    const safeIdx = Math.floor(itemIndex);
    setState((prev) => {
      const current = prev.somChecklistProgress[lessonId] || [];
      const exists = current.includes(safeIdx);
      const next = exists
        ? current.filter((n) => n !== safeIdx)
        : [...current, safeIdx].sort((a, b) => a - b);
      const nextMap = { ...prev.somChecklistProgress };
      if (next.length > 0) {
        nextMap[lessonId] = next;
      } else {
        delete nextMap[lessonId];
      }
      return {
        ...prev,
        somChecklistProgress: nextMap,
      };
    });
  }, []);

  const completeLesson = useCallback(
    (lessonId: string, reflectionText: string): CertificateRecord[] => {
      const prev = stateRef.current;
      const lesson = getLessonById(lessonId);
      const alreadyDone = prev.completedLessons.includes(lessonId);
      const today = todayIsoDate();
      const studyDates = prev.studyDates.includes(today)
        ? prev.studyDates
        : [...prev.studyDates, today];
      const completedLessons = alreadyDone
        ? prev.completedLessons
        : [...prev.completedLessons, lessonId];
      const points = alreadyDone ? prev.points : prev.points + 50;
      const studyMinutes = alreadyDone
        ? prev.studyMinutes
        : prev.studyMinutes + (lesson?.minutes || 10);

      const trimmed = reflectionText.trim();
      const now = new Date().toISOString();
      const entryId = `lesson-${lessonId}`;
      const existingIdx = prev.journalEntries.findIndex((j) => j.id === entryId);
      const bodyText =
        trimmed ||
        (lesson ? `Completed "${lesson.apply.chargeTitle}" — affirmed and applied.` : 'Lesson completed.');

      const nextEntry: JournalEntry = {
        id: entryId,
        type: 'lesson',
        title: lesson ? `${lesson.shortTitle || lesson.title} · ${lesson.apply.chargeTitle}` : lessonId,
        subtitle: lesson?.teacherFull || 'RCN Academy',
        body: bodyText,
        lessonId,
        pathId: lesson?.pathId,
        createdAt: existingIdx >= 0 ? prev.journalEntries[existingIdx].createdAt : now,
        updatedAt: now,
      };

      const journalEntries =
        existingIdx >= 0
          ? prev.journalEntries.map((j, idx) => (idx === existingIdx ? nextEntry : j))
          : [nextEntry, ...prev.journalEntries];

      const draft: PersistedState = {
        ...prev,
        studyDates,
        completedLessons,
        points,
        studyMinutes,
        journalEntries,
      };
      const synced = syncCertificates(draft);
      const nextState: PersistedState = {
        ...draft,
        certificates: synced.certificates,
      };

      stateRef.current = nextState;
      setState(nextState);
      return synced.newlyEarned;
    },
    [],
  );

  const saveDevotionReflection = useCallback(
    (isoDate: string, title: string, reflection: string, markComplete = false) => {
      setState((prev) => {
        const prevDev = prev.completedDevotions[isoDate];
        const wasCompleted = Boolean(prevDev?.completed);
        const isNowCompleted = markComplete || wasCompleted;
        const firstComplete = markComplete && !wasCompleted;
        const today = todayIsoDate();
        const studyDates =
          firstComplete && !prev.studyDates.includes(today)
            ? [...prev.studyDates, today]
            : prev.studyDates;
        const points = firstComplete ? prev.points + 15 : prev.points;
        const studyMinutes = firstComplete ? prev.studyMinutes + 3 : prev.studyMinutes;
        const now = new Date().toISOString();

        const completedDevotions = {
          ...prev.completedDevotions,
          [isoDate]: {
            completedAt: firstComplete
              ? now
              : prevDev?.completedAt || (markComplete ? now : ''),
            reflection,
            title,
            completed: isNowCompleted,
          },
        };

        // Record in Journal whenever text is written OR devotion is marked complete
        let journalEntries = prev.journalEntries;
        const cleanText = reflection.trim();
        if (cleanText || markComplete) {
          const entryId = `devotion-${isoDate}`;
          const idx = journalEntries.findIndex((j) => j.id === entryId);
          const entry: JournalEntry = {
            id: entryId,
            type: 'devotion',
            title: `Today's Word · ${title}`,
            subtitle: isoDate,
            body: cleanText || 'Devotion read, prayed, and completed.',
            isoDate,
            createdAt: idx >= 0 ? journalEntries[idx].createdAt : now,
            updatedAt: now,
          };
          journalEntries =
            idx >= 0
              ? journalEntries.map((j, i) => (i === idx ? entry : j))
              : [entry, ...journalEntries];
        }

        return {
          ...prev,
          studyDates,
          points,
          studyMinutes,
          completedDevotions,
          journalEntries,
        };
      });
    },
    [],
  );

  const setVerseHighlight = useCallback((verseKey: string, category: HighlightCategory | null) => {
    setState((prev) => {
      const next = { ...prev.bibleHighlights };
      if (!category) delete next[verseKey];
      else next[verseKey] = category;
      return { ...prev, bibleHighlights: next };
    });
  }, []);

  const addPhraseHighlight = useCallback((hl: Omit<PhraseHighlight, 'id' | 'createdAt'>) => {
    setState((prev) => ({
      ...prev,
      phraseHighlights: [
        {
          ...hl,
          id: `ph-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: new Date().toISOString(),
        },
        ...prev.phraseHighlights,
      ],
    }));
  }, []);

  const removePhraseHighlight = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      phraseHighlights: prev.phraseHighlights.filter((p) => p.id !== id),
    }));
  }, []);

  const saveVerseNote = useCallback((note: Omit<VerseNote, 'updatedAt'>) => {
    setState((prev) => {
      const nextNotes = { ...prev.verseNotes };
      const trimmed = note.text.trim();
      if (!trimmed) {
        delete nextNotes[note.verseKey];
      } else {
        nextNotes[note.verseKey] = {
          ...note,
          text: trimmed,
          updatedAt: new Date().toISOString(),
        };
      }
      return { ...prev, verseNotes: nextNotes };
    });
  }, []);

  const deleteVerseNote = useCallback((verseKey: string) => {
    setState((prev) => {
      const nextNotes = { ...prev.verseNotes };
      delete nextNotes[verseKey];
      return { ...prev, verseNotes: nextNotes };
    });
  }, []);

  const saveBibleVisual = useCallback(
    (visual: Omit<SavedBibleVisual, 'id' | 'createdAt'> & { id?: string }): SavedBibleVisual => {
      const record: SavedBibleVisual = {
        ...visual,
        id: visual.id || `vis-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => {
        const filtered = prev.savedVisuals.filter((v) => v.id !== record.id);
        return {
          ...prev,
          savedVisuals: [record, ...filtered].slice(0, 60),
        };
      });
      return record;
    },
    [],
  );

  const deleteBibleVisual = useCallback((id: string) => {
    setState((prev) => {
      const target = prev.savedVisuals.find((v) => v.id === id);
      if (target) {
        void deleteVisualBlobs(target.panels.map((p) => p.mediaKey));
      }
      return {
        ...prev,
        savedVisuals: prev.savedVisuals.filter((v) => v.id !== id),
      };
    });
  }, []);

  const saveCustomStudyResource = useCallback((record: CustomStudyResourceRecord) => {
    setState((prev) => {
      const rest = prev.customStudyResources.filter((r) => r.id !== record.id);
      return {
        ...prev,
        customStudyResources: [record, ...rest].slice(0, 150),
      };
    });
  }, []);

  const mergeSharedStudyResources = useCallback((records: CustomStudyResourceRecord[]) => {
    if (!records || records.length === 0) return;
    setState((prev) => {
      const byId = new Map<string, CustomStudyResourceRecord>();
      for (const existing of prev.customStudyResources) {
        byId.set(existing.id, existing);
      }
      let changed = false;
      for (const incoming of records) {
        const cur = byId.get(incoming.id);
        if (!cur || (incoming.updatedAt && incoming.updatedAt > (cur.updatedAt || ''))) {
          if (cur && incoming.updatedAt && incoming.updatedAt > (cur.updatedAt || '')) {
            void deleteVisualBlob(cur.mediaKey || mediaKeyForPlate(incoming.id));
          }
          byId.set(incoming.id, incoming);
          changed = true;
        }
      }
      if (!changed) return prev;
      const merged = [...byId.values()]
        .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt))
        .slice(0, 150);
      return { ...prev, customStudyResources: merged };
    });
  }, []);

  const updateCustomStudyResourceHotspots = useCallback(
    (id: string, hotspots: StudyDiagramHotspot[]) => {
      setState((prev) => ({
        ...prev,
        customStudyResources: prev.customStudyResources.map((r) =>
          r.id === id
            ? { ...r, hotspots, updatedAt: new Date().toISOString() }
            : r,
        ),
      }));
    },
    [],
  );

  const deleteCustomStudyResource = useCallback((id: string) => {
    setState((prev) => {
      const target = prev.customStudyResources.find((r) => r.id === id);
      if (target?.mediaKey) {
        void deleteVisualBlob(target.mediaKey);
      }
      return {
        ...prev,
        customStudyResources: prev.customStudyResources.filter((r) => r.id !== id),
      };
    });
  }, []);

  const addJournalNote = useCallback(
    (entry: {
      type: JournalEntry['type'];
      title: string;
      subtitle?: string;
      body: string;
      videoId?: string;
      seconds?: number;
    }) => {
      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        journalEntries: [
          {
            id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            type: entry.type,
            title: entry.title.trim() || 'Study Note',
            subtitle: entry.subtitle,
            body: entry.body.trim(),
            videoId: entry.videoId,
            seconds: entry.seconds,
            createdAt: now,
            updatedAt: now,
          },
          ...prev.journalEntries,
        ],
      }));
    },
    [],
  );

  const updateJournalEntry = useCallback((id: string, body: string, title?: string) => {
    setState((prev) => ({
      ...prev,
      journalEntries: prev.journalEntries.map((j) =>
        j.id === id
          ? {
              ...j,
              title: title !== undefined ? title : j.title,
              body,
              updatedAt: new Date().toISOString(),
            }
          : j,
      ),
    }));
  }, []);

  const deleteJournalEntry = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      journalEntries: prev.journalEntries.filter((j) => j.id !== id),
    }));
  }, []);

  const toggleSavedItem = useCallback((item: Omit<SavedItem, 'savedAt'>) => {
    setState((prev) => {
      const exists = prev.savedItems.some((s) => s.id === item.id);
      return {
        ...prev,
        savedItems: exists
          ? prev.savedItems.filter((s) => s.id !== item.id)
          : [{ ...item, savedAt: new Date().toISOString() }, ...prev.savedItems],
      };
    });
  }, []);

  const savedItemIds = useMemo(
    () => new Set(state.savedItems.map((s) => s.id)),
    [state.savedItems],
  );

  const isItemSaved = useCallback(
    (id: string) => savedItemIds.has(id),
    [savedItemIds],
  );

  const createChatSession = useCallback((teacherScope = 'All Teachers', title = 'New study chat') => {
    const id = `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();
    const session: ChatSession = {
      id,
      title,
      teacherScope,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    setState((prev) => ({
      ...prev,
      chatSessions: [session, ...prev.chatSessions],
      activeChatId: id,
    }));
    return id;
  }, []);

  const selectChatSession = useCallback((id: string) => {
    setState((prev) => ({ ...prev, activeChatId: id }));
  }, []);

  const renameChatSession = useCallback((id: string, title: string) => {
    const clean = title.trim();
    if (!clean) return;
    setState((prev) => ({
      ...prev,
      chatSessions: prev.chatSessions.map((c) => (c.id === id ? { ...c, title: clean } : c)),
    }));
  }, []);

  const deleteChatSession = useCallback((id: string) => {
    setState((prev) => {
      const remaining = prev.chatSessions.filter((c) => c.id !== id);
      const activeChatId =
        prev.activeChatId === id ? (remaining[0]?.id ?? null) : prev.activeChatId;
      return { ...prev, chatSessions: remaining, activeChatId };
    });
  }, []);

  const clearAllChats = useCallback(() => {
    setState((prev) => ({ ...prev, chatSessions: [], activeChatId: null }));
  }, []);

  const appendChatMessages = useCallback(
    (sessionId: string, messages: ChatMessage[], titleIfEmpty?: string, teacherScope?: string) => {
      setState((prev) => {
        const now = new Date().toISOString();
        const exists = prev.chatSessions.some((c) => c.id === sessionId);
        const list = exists
          ? prev.chatSessions
          : [
              {
                id: sessionId,
                title: titleIfEmpty || 'Study conversation',
                teacherScope: teacherScope || 'All Teachers',
                createdAt: now,
                updatedAt: now,
                messages: [],
              },
              ...prev.chatSessions,
            ];

        return {
          ...prev,
          activeChatId: sessionId,
          chatSessions: list.map((c) => {
            if (c.id !== sessionId) return c;
            const nextMsgs = [...c.messages, ...messages];
            const title =
              c.messages.length === 0 && titleIfEmpty ? titleIfEmpty.slice(0, 56) : c.title;
            return {
              ...c,
              title,
              teacherScope: teacherScope || c.teacherScope,
              updatedAt: now,
              messages: nextMsgs,
            };
          }),
        };
      });
    },
    [],
  );

  const updateLastAssistantMessage = useCallback(
    (sessionId: string, patch: Partial<ChatMessage>) => {
      setState((prev) => ({
        ...prev,
        chatSessions: prev.chatSessions.map((c) => {
          if (c.id !== sessionId) return c;
          const msgs = [...c.messages];
          for (let i = msgs.length - 1; i >= 0; i--) {
            if (msgs[i].role === 'assistant') {
              msgs[i] = { ...msgs[i], ...patch };
              break;
            }
          }
          return { ...c, updatedAt: new Date().toISOString(), messages: msgs };
        }),
      }));
    },
    [],
  );

  const exportJsonBackup = useCallback(() => {
    const current = stateRef.current;
    const sanitized: PersistedState = {
      ...current,
      audioPreferences: {
        ...current.audioPreferences,
        bibleBrainApiKey: '',
      },
    };
    return JSON.stringify(sanitized, null, 2);
  }, []);

  const importJsonBackup = useCallback((jsonText: string): boolean => {
    try {
      const parsed = JSON.parse(jsonText);
      if (!isPlainObject(parsed)) return false;
      const migrated = migrateState(parsed);
      stateRef.current = migrated;
      setState(migrated);
      return true;
    } catch {
      return false;
    }
  }, []);

  const exportMarkdown = useCallback(() => buildMarkdownExport(stateRef.current), []);

  const setAudioPreferences = useCallback((patch: Partial<AudioReaderPreferences>) => {
    setState((prev) => ({
      ...prev,
      audioPreferences: {
        ...DEFAULT_AUDIO_PREFERENCES,
        ...prev.audioPreferences,
        ...patch,
      },
    }));
  }, []);

  const setAudioPlaybackBookmark = useCallback((bookmark: AudioPlaybackBookmark | null) => {
    setState((prev) => ({
      ...prev,
      audioPlaybackBookmark: bookmark,
    }));
  }, []);

  const startReadingPlan = useCallback((planId: string, customPlan?: ReadingPlanDefinition) => {
    setState((prev) => ({
      ...prev,
      activeReadingPlan: {
        planId,
        startedIso: todayIsoDate(),
        ...(customPlan ? { customPlan } : {}),
      },
    }));
  }, []);

  const togglePlanDayComplete = useCallback((planId: string, day: number) => {
    const safeDay = Math.max(1, Math.floor(day));
    setState((prev) => {
      const existing = prev.completedPlanDays[planId] ?? [];
      const alreadyDone = existing.includes(safeDay);
      const nextDays = alreadyDone
        ? existing.filter((d) => d !== safeDay)
        : [...existing, safeDay].sort((a, b) => a - b);

      const today = todayIsoDate();
      const studyDates =
        !alreadyDone && !prev.studyDates.includes(today)
          ? [...prev.studyDates, today]
          : prev.studyDates;

      return {
        ...prev,
        studyDates,
        points: alreadyDone ? prev.points : prev.points + 15,
        studyMinutes: alreadyDone ? prev.studyMinutes : prev.studyMinutes + 8,
        completedPlanDays: {
          ...prev.completedPlanDays,
          [planId]: nextDays,
        },
      };
    });
  }, []);

  const addMemoryVerse = useCallback(
    (verse: Omit<MemoryVerseCard, 'stage' | 'masteredCount' | 'nextReviewIso' | 'addedAt'>) => {
      setState((prev) => {
        if (prev.memoryVerses.some((m) => m.id === verse.id)) return prev;
        const card: MemoryVerseCard = {
          ...verse,
          stage: 1,
          masteredCount: 0,
          nextReviewIso: todayIsoDate(),
          addedAt: new Date().toISOString(),
        };
        return {
          ...prev,
          memoryVerses: [card, ...prev.memoryVerses],
        };
      });
    },
    [],
  );

  const advanceMemoryVerseStage = useCallback(
    (id: string, nextStage: 1 | 2 | 3 | 4, mastered = false) => {
      setState((prev) => {
        const exists = prev.memoryVerses.some((m) => m.id === id);
        if (!exists) return prev;
        const today = todayIsoDate();
        const studyDates =
          mastered && !prev.studyDates.includes(today)
            ? [...prev.studyDates, today]
            : prev.studyDates;

        const memoryVerses = prev.memoryVerses.map((card) => {
          if (card.id !== id) return card;
          if (!mastered) {
            return { ...card, stage: nextStage };
          }
          const nextMastered = card.masteredCount + 1;
          const intervalDays = nextMastered <= 1 ? 3 : nextMastered === 2 ? 7 : 14;
          const nextReview = new Date();
          nextReview.setDate(nextReview.getDate() + intervalDays);
          return {
            ...card,
            stage: nextStage,
            masteredCount: nextMastered,
            nextReviewIso: todayIsoDate(nextReview),
          };
        });

        return {
          ...prev,
          studyDates,
          points: mastered ? prev.points + 10 : prev.points,
          memoryVerses,
        };
      });
    },
    [],
  );

  const removeMemoryVerse = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      memoryVerses: prev.memoryVerses.filter((m) => m.id !== id),
    }));
  }, []);

  const completePrayerSession = useCallback(
    (minutes: number, refTitle: string, reflection?: string) => {
      const safeMinutes = Math.max(1, Math.round(Number.isFinite(minutes) ? minutes : 5));
      const cleanReflection = reflection?.trim() || '';
      const today = todayIsoDate();
      const now = new Date().toISOString();

      setState((prev) => {
        const studyDates = prev.studyDates.includes(today)
          ? prev.studyDates
          : [...prev.studyDates, today];

        const journalEntries = cleanReflection
          ? [
              {
                id: `prayer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                type: 'note' as const,
                title: `Prayer Reflection · ${refTitle.trim() || 'Scripture Prayer'}`,
                subtitle: `${safeMinutes} min · ${today}`,
                body: cleanReflection,
                isoDate: today,
                createdAt: now,
                updatedAt: now,
              },
              ...prev.journalEntries,
            ]
          : prev.journalEntries;

        return {
          ...prev,
          studyDates,
          points: prev.points + 10,
          studyMinutes: prev.studyMinutes + safeMinutes,
          prayerSessionsCount: prev.prayerSessionsCount + 1,
          journalEntries,
        };
      });
    },
    [],
  );

  const resetProgress = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingSaveRef.current = false;
    skipNextSaveRef.current = true;
    stateRef.current = DEFAULT_STATE;
    setState(DEFAULT_STATE);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    void clearAllVisualBlobs();
    void clearAllAudioBlobs();
  }, []);

  const value: StoreContextValue = useMemo(
    () => ({
      state,
      resolvedTheme,
      streakDays,
      toast,
      showToast,
      setThemeMode,
      setPlayerMode,
      toggleGuidedLocks,
      unlockPathPreview,
      setBiblePreferences,
      setLiveAiEnabled,
      setTelemetryEnabled,
      setAudioPreferences,
      setAudioPlaybackBookmark,
      setLearnerName,
      recordQuizAttempt,
      dismissMissedQuestion,
      completeLesson,
      toggleLessonTakeaway,
      saveDevotionReflection,
      setVerseHighlight,
      addPhraseHighlight,
      removePhraseHighlight,
      saveVerseNote,
      deleteVerseNote,
      saveBibleVisual,
      deleteBibleVisual,
      saveCustomStudyResource,
      mergeSharedStudyResources,
      updateCustomStudyResourceHotspots,
      deleteCustomStudyResource,
      addJournalNote,
      updateJournalEntry,
      deleteJournalEntry,
      toggleSavedItem,
      savedItemIds,
      isItemSaved,
      createChatSession,
      selectChatSession,
      renameChatSession,
      deleteChatSession,
      clearAllChats,
      appendChatMessages,
      updateLastAssistantMessage,
      exportJsonBackup,
      importJsonBackup,
      exportMarkdown,
      resetProgress,
      startReadingPlan,
      togglePlanDayComplete,
      addMemoryVerse,
      advanceMemoryVerseStage,
      removeMemoryVerse,
      completePrayerSession,
    }),
    [
      state,
      resolvedTheme,
      streakDays,
      toast,
      showToast,
      setThemeMode,
      setPlayerMode,
      toggleGuidedLocks,
      unlockPathPreview,
      setBiblePreferences,
      setLiveAiEnabled,
      setTelemetryEnabled,
      setAudioPreferences,
      setAudioPlaybackBookmark,
      setLearnerName,
      recordQuizAttempt,
      dismissMissedQuestion,
      completeLesson,
      toggleLessonTakeaway,
      saveDevotionReflection,
      setVerseHighlight,
      addPhraseHighlight,
      removePhraseHighlight,
      saveVerseNote,
      deleteVerseNote,
      saveBibleVisual,
      deleteBibleVisual,
      saveCustomStudyResource,
      mergeSharedStudyResources,
      updateCustomStudyResourceHotspots,
      deleteCustomStudyResource,
      addJournalNote,
      updateJournalEntry,
      deleteJournalEntry,
      toggleSavedItem,
      savedItemIds,
      isItemSaved,
      createChatSession,
      selectChatSession,
      renameChatSession,
      deleteChatSession,
      clearAllChats,
      appendChatMessages,
      updateLastAssistantMessage,
      exportJsonBackup,
      importJsonBackup,
      exportMarkdown,
      resetProgress,
      startReadingPlan,
      togglePlanDayComplete,
      addMemoryVerse,
      advanceMemoryVerseStage,
      removeMemoryVerse,
      completePrayerSession,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
};

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside <StoreProvider>');
  return ctx;
}
