export type PathTier = 'Foundation' | 'Intermediate' | 'Advanced' | 'Mastery';

export type NavTab = 'home' | 'som' | 'bible' | 'explore' | 'ask' | 'journal';

export type ThemeMode = 'light' | 'dark' | 'system';

export type PlayerMode = 'inline' | 'top';

export type HighlightCategory = 'promises' | 'life' | 'warning' | 'study';

export type BibleFontSize = 'sm' | 'md' | 'lg';

export type BibleLayoutMode = 'verse' | 'paragraph';

export type LessonStep = 'learn' | 'check' | 'apply';

export interface CoreLessonRef {
  id: string;
  num: string;
  title: string;
  duration: string;
  minutes: number;
  ref: string;
}

export interface PathSupplement {
  id: string;
  teacher: string;
  teacherFull: string;
  title: string;
  videoId: string;
  duration: string;
  scripture: string;
  lessonId?: string;
  summary: string;
}

export interface LearningPath {
  id: string;
  number: number;
  title: string;
  tier: PathTier;
  coreSummary: string;
  coreLessonsCount: number;
  coreMinutes: number;
  tint: string;
  softTint: string;
  sigil: string;
  prerequisites: string[];
  outcomes: string[];
  description: string;
  coreTrackAuthor: string;
  coreLessons: CoreLessonRef[];
  supplements: PathSupplement[];
}

export interface ScriptureRefItem {
  ref: string;
  chapterId: string | null;
}

export interface LessonLearnSection {
  heading: string;
  body: string;
  seconds: number;
  clipStart?: number;
  clipEnd: number;
  companionTitle?: string;
  companionTeacher?: string;
  momentTitle?: string;
}

export interface LessonQuoteCard {
  quote: string;
  source: string;
  seconds: number;
  clipStart?: number;
  clipEnd?: number;
}

export interface LessonQuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface LessonApply {
  chargeTitle: string;
  chargeBody: string;
  reflectionPrompt: string;
}

export interface Lesson {
  id: string;
  category: string;
  parentLabel: string;
  pathId: string;
  lessonNum?: string;
  title: string;
  shortTitle?: string;
  teacher: string;
  teacherFull: string;
  videoId: string;
  duration: string;
  minutes: number;
  defaultStart: number;
  clipStart?: number;
  clipEnd?: number;
  keyIdea: string;
  scriptures: ScriptureRefItem[];
  timestamps: { seconds: number; clipEnd?: number; topic: string }[];
  learnSections: LessonLearnSection[];
  quoteCards: LessonQuoteCard[];
  takeaways?: string[];
  somPhase?: 'I' | 'II' | 'III' | 'elective';
  somDayNum?: number;
  companionVideo?: PathSupplement;
  quiz: LessonQuizQuestion[];
  apply: LessonApply;
  nextLessonId: string | null;
  prevLessonId: string | null;
}

export interface SomPhase {
  id: 'I' | 'II' | 'III';
  label: string;
  title: string;
  daysRange: string;
  description: string;
}

export interface SomStream {
  label: string;
  videoId: string;
  duration: string;
  teacher: string;
  startSeconds?: number;
  jumpNote?: string;
}

export interface SomDay {
  day: number;
  date: string;
  phase: 'I' | 'II' | 'III';
  title: string;
  isSplit: boolean;
  lessonId: string;
  readMinutes: number;
  keyScriptures: string[];
  teachers: string[];
  summary: string;
  streams: SomStream[];
}

export interface SomFaculty {
  id: string;
  name: string;
  shortName: string;
  role: string;
  highlight: string;
}

export interface SomModule {
  id: string;
  teacher: string;
  teacherFull: string;
  title: string;
  videoId: string;
  duration: string;
  startSeconds?: number;
  readMinutes: number;
  scripture: string;
  lessonId: string;
  sharedWithDay?: number;
  summary: string;
}

export interface Devotion {
  dayIndex: number;
  shortDay: string;
  dayLabel: string;
  title: string;
  hook: string;
  scriptureRef: string;
  chapterId: string;
  verseNum: number;
  verseText: string;
  paragraphs: string[];
  clip: {
    videoId: string;
    startSeconds: number;
    teacher: string;
    label: string;
    quote: string;
  };
  thinkPrompt: string;
  prayer: string;
  deepLessonId: string;
  askPrompt: string;
}

export interface SermonMoment {
  id: string;
  videoId: string;
  seconds: number;
  clipEnd: number;
  title: string;
  summary: string;
  kind: string;
  scriptures: string[];
  themes: string[];
  lessonId?: string | null;
  lessonTitle?: string | null;
  teacher?: string;
  teacherFull?: string;
  videoTitle?: string;
  videoDuration?: string;
}

export interface SermonEntry {
  id: string;
  kind: string;
  teacher: string;
  teacherFull: string;
  title: string;
  videoId: string;
  duration: string;
  scripture: string;
  lessonId: string | null;
  summary: string;
  groupLabel: string;
  pathId: string | null;
  startSeconds: number;
  momentsCount: number;
}

export interface BibleBookMeta {
  id: string;
  num: number;
  name: string;
  slug: string;
  testament: 'OT' | 'NT';
  chapters: number;
}

export interface BibleToken {
  t: string;
  s?: string[];
}

export interface BibleVerse {
  v: number;
  text: string;
  tokens: BibleToken[];
}

export interface BibleBookData {
  slug: string;
  name: string;
  testament: 'OT' | 'NT';
  chapters: Record<string, BibleVerse[]>;
}

export interface BibleSearchRecord {
  b: string;
  n: string;
  t: 'OT' | 'NT';
  c: number;
  v: number;
  x: string;
}

export interface StrongsEntry {
  code: string;
  language: 'Greek' | 'Hebrew';
  original: string;
  transliteration: string;
  pronunciation: string;
  gloss: string;
  definition: string;
  derivation: string;
  kjvDef: string;
  totalCount: number;
  verseCount: number;
  kjvRenderings: [string, number][];
  refs: string[];
}

export interface BibleVerseTeaching {
  teacher: string;
  title: string;
  summary: string;
  videoId: string;
  startSeconds: number;
  clipEnd?: number;
  lessonId?: string;
  themes?: string[];
}

export interface BibleChapterTeaching {
  summary: string;
  verses: Record<string, BibleVerseTeaching[]>;
}

export type BibleTeachingSourceKind =
  | 'curated'
  | 'moment'
  | 'devotion'
  | 'expanded-lesson'
  | 'core-lesson'
  | 'supplement';

export interface BiblePassageTeaching {
  id: string;
  chapterId: string;
  verseStart: number | null;
  verseEnd: number | null;
  label: string;
  sourceKind: BibleTeachingSourceKind;
  sourceLabel: string;
  teacher: string;
  teacherFull: string;
  title: string;
  summary: string;
  quote?: string;
  videoId?: string;
  startSeconds?: number;
  clipEnd?: number;
  isCompanionClip?: boolean;
  companionTeacher?: string;
  companionTitle?: string;
  lessonId?: string;
  pathId?: string;
  themes?: string[];
}

export interface BibleChapterTeachingIndex {
  summary: string;
  passages: BiblePassageTeaching[];
}

export interface BibleTeachingsStats {
  books: number;
  chapters: number;
  distinctVerses: number;
  passages: number;
  rangePassages: number;
  wholeChapterPassages: number;
  byTeacher: Record<string, number>;
  bySource: Record<BibleTeachingSourceKind, number>;
}

export interface BibleTeachingsIndexFile {
  version: number;
  hash?: string;
  stats: BibleTeachingsStats;
  chapters: Record<string, BibleChapterTeachingIndex>;
}

export interface BibleTeachingsCompactMap {
  version: number;
  hash?: string;
  stats: BibleTeachingsStats;
  books: Record<string, { chapters: number[]; passageCount: number }>;
  chapters: Record<
    string,
    {
      summary: string;
      count: number;
      wholeChapter: boolean;
      ranges: [number, number][];
    }
  >;
}

export interface WellKnownPassage {
  label: string;
  keywords: string[];
  bookSlug: string;
  chapter: number;
  verseStart: number;
  verseEnd: number;
  ref: string;
}

export interface ParsedScriptureRef {
  bookSlug: string;
  bookName: string;
  chapter: number;
  verseStart: number | null;
  verseEnd: number | null;
  ref: string;
}

export interface PhraseHighlight {
  id: string;
  verseKey: string;
  chapterId: string;
  verseNum: number;
  ref: string;
  text: string;
  startOffset?: number;
  endOffset?: number;
  category: HighlightCategory;
  createdAt: string;
}

export interface VerseNote {
  verseKey: string;
  chapterId: string;
  verseNum: number;
  ref: string;
  text: string;
  updatedAt: string;
}

export interface JournalEntry {
  id: string;
  type: 'lesson' | 'devotion' | 'note' | 'ai-save' | 'watch-note';
  title: string;
  subtitle?: string;
  body: string;
  lessonId?: string;
  pathId?: string;
  videoId?: string;
  seconds?: number;
  isoDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedItem {
  id: string;
  kind: 'sermon' | 'moment' | 'theme' | 'lesson' | 'passage';
  title: string;
  subtitle?: string;
  videoId?: string;
  seconds?: number;
  lessonId?: string;
  chapterId?: string;
  verse?: number;
  theme?: string;
  savedAt: string;
}

export interface CertificateRecord {
  id: string;
  targetId: string;
  kind: 'path' | 'som';
  title: string;
  subtitle: string;
  lessonsCount: number;
  learnerName: string;
  earnedAt: string;
}

export interface MissedQuestionRecord {
  lessonId: string;
  lessonTitle: string;
  pathId: string;
  questionIndex: number;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  missedAt: string;
}

export interface ChatCitation {
  type: 'clip' | 'verse' | 'lesson';
  label: string;
  videoId?: string;
  seconds?: number;
  clipEnd?: number;
  teacher?: string;
  title?: string;
  ref?: string;
  lessonId?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  mode?: string;
  modeLabel?: string;
  source?: 'live-ai' | 'local-rag';
  modelUsed?: string;
  citedScriptures?: ScriptureRefItem[];
  citedClips?: {
    videoId: string;
    seconds: number;
    clipEnd: number;
    teacher: string;
    title: string;
    lessonId?: string | null;
  }[];
  followUps?: string[];
  createdAt: string;
}

export interface ChatSession {
  id: string;
  title: string;
  teacherScope: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface ActiveVideoState {
  videoId: string;
  startSeconds: number;
  clipEnd?: number | null;
  title: string;
  teacher?: string;
  lessonId?: string | null;
  autoplay?: boolean;
  loop?: boolean;
  from?: 'ask' | 'bible' | 'explore' | 'som';
  threadId?: string;
}

export type VisualArtStyle =
  | 'editorial-wash'
  | 'historical-oil'
  | 'archival-plate'
  | 'symbolic-study'
  | 'editorial-card';

export type EditorialCardTheme = 'parchment' | 'sanctuary' | 'midnight';

export type VisualOverlayMode = 'study-plate' | 'full-bleed' | 'art-only';

export type VisualAspectRatio = '1:1' | '9:16' | '16:9';

export interface BibleVisualPanel {
  index: number;
  verseStart: number;
  verseEnd: number;
  verseRef: string;
  verseText: string;
  caption: string;
  sceneBrief: string;
  mediaKey?: string;
}

export interface SavedBibleVisual {
  id: string;
  mode: 'passage' | 'storyboard' | 'editorial-card';
  chapterId: string;
  bookSlug: string;
  bookName: string;
  chapter: number;
  verseStart: number;
  verseEnd: number;
  ref: string;
  title: string;
  style: VisualArtStyle;
  cardTheme?: EditorialCardTheme;
  overlayMode: VisualOverlayMode;
  aspectRatio: VisualAspectRatio;
  modelUsed?: string;
  historicalSetting?: string;
  strongsSpotlight?: {
    code: string;
    language: 'Greek' | 'Hebrew';
    original: string;
    transliteration: string;
    gloss: string;
  };
  teachingAttribution?: string;
  panels: BibleVisualPanel[];
  createdAt: string;
}

/* Study Bible Reference Resources (Maps, Diagrams, Artifact Illustrations, Charts & Profiles) */

export type StudyResourceCategory =
  | 'map'
  | 'diagram'
  | 'illustration'
  | 'chart'
  | 'profile';

export interface StudyResourceAnchor {
  chapterId: string;
  verseStart?: number;
  verseEnd?: number;
  label: string;
}

export interface StudyDiagramHotspot {
  id: string;
  num: number;
  label: string;
  x: number;
  y: number;
  summary: string;
  refs: string[];
}

export interface StudyChartRow {
  period?: string;
  title: string;
  detail: string;
  refs: string[];
  badge?: string;
}

export type MapRegionOverlayId =
  | 'herod-tetrarchies'
  | 'twelve-tribes'
  | 'near-east-persia'
  | 'paul-journeys'
  | 'solomon-jerusalem'
  | 'exodus-sinai'
  | 'judea-samaria'
  | 'seven-churches'
  | 'united-monarchy'
  | 'divided-kingdom';

export type StudyDiagramKey =
  | 'tabernacle-plan'
  | 'solomon-temple'
  | 'herod-temple'
  | 'camp-of-israel'
  | 'jerusalem-solomon'
  | 'armor-of-god'
  | 'noahs-ark'
  | 'feasts-calendar';

export interface CuratedStudyMapConfig {
  bounds: { minLat: number; maxLat: number; minLon: number; maxLon: number };
  era: string;
  regionOverlayId?: MapRegionOverlayId;
  featuredPlaceNames: string[];
  routes?: { label: string; color: string; dashed?: boolean; points: [number, number][] }[];
  legend?: { label: string; color: string }[];
  customPins?: {
    id: string;
    name: string;
    lat: number;
    lon: number;
    role?: string;
    refs?: string[];
    major?: boolean;
  }[];
}

export type StudyPlateFormat =
  | 'artifact'
  | 'annotated-diagram'
  | 'historical-scene'
  | 'study-chart';

export type StudyPlateFinish =
  | 'museum-white'
  | 'editorial-wash'
  | 'historical-oil'
  | 'archival-plate';

export interface CuratedStudyResource {
  id: string;
  category: Exclude<StudyResourceCategory, 'profile'>;
  title: string;
  subtitle?: string;
  summary: string;
  anchor: StudyResourceAnchor;
  relatedAnchors: StudyResourceAnchor[];
  tags: string[];
  mapConfig?: CuratedStudyMapConfig;
  diagramKey?: StudyDiagramKey;
  hotspots?: StudyDiagramHotspot[];
  imageSrc?: string;
  dimensions?: string;
  materialNote?: string;
  chartLayout?: 'timeline' | 'table' | 'grid';
  chartColumns?: string[];
  chartRows?: StudyChartRow[];
  // Custom & Shared Cloud On-Demand Study Plate fields
  isCustom?: boolean;
  isSharedCloud?: boolean;
  plateFormat?: StudyPlateFormat;
  plateFinish?: StudyPlateFinish;
  mediaKey?: string;
  hasImage?: boolean;
  artPrompt?: string;
  generatedModel?: string;
  creatorUid?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CustomStudyResourceRecord extends CuratedStudyResource {
  isCustom: true;
  plateFormat: StudyPlateFormat;
  plateFinish: StudyPlateFinish;
  hasImage: boolean;
  generatedModel: string;
  createdAt: string;
  updatedAt: string;
}

export interface BiblicalPlaceRecord {
  id: string;
  name: string;
  type: string;
  lat: number;
  lon: number;
  modernName?: string;
  confidence?: string;
  comment?: string;
  verseCount: number;
  sampleRefs: string[];
}

export interface BibleGeoIndexFile {
  version: number;
  hash: string;
  stats: {
    places: number;
    books: number;
    chapters: number;
    verses: number;
  };
  places: Record<string, BiblicalPlaceRecord>;
  byChapter: Record<string, string[]>;
  byVerse: Record<string, string[]>;
}

export interface BiblicalPersonProfile {
  id: string;
  name: string;
  title?: string;
  gender?: string;
  era?: string;
  birthYear?: string;
  deathYear?: string;
  anchorRef: string;
  anchorChapterId: string;
  anchorVerse: number;
  bio: string;
  fatherId?: string;
  motherId?: string;
  spouseIds?: string[];
  childIds?: string[];
  verseCount: number;
  keyRefs: string[];
}

export interface BiblePeopleIndexFile {
  version: number;
  hash: string;
  stats: {
    people: number;
    books: number;
    chapters: number;
    verses: number;
  };
  order: string[];
  people: Record<string, BiblicalPersonProfile>;
  byChapter: Record<string, string[]>;
  byVerse: Record<string, string[]>;
}

export interface BiblicalTimelineEvent {
  id: string;
  title: string;
  year: number | null;
  yearLabel: string;
  duration?: string;
  era: string;
  anchorRef: string;
  anchorChapterId: string;
  anchorVerse: number;
  refs: string[];
  chapters: string[];
}

export interface BibleTimelineIndexFile {
  version: number;
  hash: string;
  stats: {
    events: number;
    books: number;
    chapters: number;
  };
  events: BiblicalTimelineEvent[];
  byBook: Record<string, string[]>;
  byChapter: Record<string, string[]>;
}

export interface BibleResourcesCompactMap {
  version: number;
  hashes: {
    geo: string;
    people: string;
    timeline: string;
  };
  stats: {
    places: number;
    people: number;
    events: number;
    geoChapters: number;
    peopleChapters: number;
    timelineChapters: number;
  };
  geoChapters: Record<string, number>;
  peopleChapters: Record<string, number>;
  timelineChapters: Record<string, number>;
}

// --- Dramatized Audio Bible Reader & Adaptive Music Mixer ---

export type AudioReaderEngine = 'ai-dramatized' | 'ai-narrator' | 'classic-kjv';

export type AudioNarratorPreset = 'classic-deep' | 'warm-clear' | 'gentle-devotional';

export type AudioScoreMood =
  | 'psalms-harp'
  | 'gospels-levantine'
  | 'prophecy-cinematic'
  | 'epistles-piano'
  | 'sanctuary-strings';

export type AudioMusicMood = 'auto' | AudioScoreMood | 'silence';

export type AudioSpeakerRole =
  | 'narrator'
  | 'lord'
  | 'prophet'
  | 'apostle'
  | 'man'
  | 'woman'
  | 'angel'
  | 'crowd';

export interface BibleAudioCastMember {
  speaker: string;
  role: AudioSpeakerRole;
  voice: string;
}

export type DevotionItem = Devotion;

export type SpokenPassageSurface = 'devotion' | 'ask' | 'lesson';

export interface SpokenPassageTurn {
  id: string;
  sectionKey: string;
  label: string;
  speaker: string;
  role: AudioSpeakerRole;
  text: string;
  pauseAfterMs?: number;
}

export interface SpokenPassageAudioSource {
  kind: 'spoken-passage';
  id: string;
  surface: SpokenPassageSurface;
  title: string;
  subtitle?: string;
  turns: SpokenPassageTurn[];
  recommendedMood: AudioScoreMood;
  returnRoute: string;
}

export interface BibleAudioTurn {
  id: string;
  verseNum: number;
  speaker: string;
  role: AudioSpeakerRole;
  style: string;
  text: string;
  pauseAfterMs?: number;
  sectionKey?: string;
}

export interface BibleAudioScript {
  id: string;
  chapterId: string;
  bookSlug: string;
  chapter: number;
  recommendedMood: AudioScoreMood;
  cast: BibleAudioCastMember[];
  turns: BibleAudioTurn[];
  generatedModel: string;
  creatorUid?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AudioReaderPreferences {
  engine: AudioReaderEngine;
  narratorPreset: AudioNarratorPreset;
  musicMood: AudioMusicMood;
  voiceVolume: number;
  musicVolume: number;
  playbackRate: number;
  autoAdvanceChapter: boolean;
  autoScrollVerse: boolean;
  autoDuckMusic: boolean;
  classicDramatized: boolean;
  bibleBrainApiKey?: string;
}

export interface AudioPlaybackBookmark {
  bookSlug: string;
  chapter: number;
  verse: number;
  updatedAt: string;
}

export type AudioSleepTimerPreset = 'off' | 'chapter' | '10m' | '20m' | '30m';

export type AudioQueueSource =
  | {
      kind: 'bible-chapter';
      bookSlug: string;
      bookName: string;
      chapter: number;
      startVerse?: number;
    }
  | SpokenPassageAudioSource;

// --- Reading Plans, Memory & Prayer Studio ---

export interface ReadingPlanChapterRef {
  bookSlug: string;
  bookName: string;
  chapter: number;
}

export interface ReadingPlanDay {
  day: number;
  title: string;
  chapters: ReadingPlanChapterRef[];
  focusPrompt?: string;
}

export interface ReadingPlanDefinition {
  id: string;
  title: string;
  subtitle: string;
  category: 'Devotional' | 'Gospels' | 'Full Scripture' | 'Epistles' | 'Foundations' | 'Custom';
  durationDays: number;
  estMinutesPerDay: number;
  recommendedMood: AudioScoreMood;
  days: ReadingPlanDay[];
  isCustom?: boolean;
}

export interface ActiveReadingPlanState {
  planId: string;
  startedIso: string;
  customPlan?: ReadingPlanDefinition;
}

export interface MemoryVerseCard {
  id: string; // e.g. 'romans-12:1-2' or 'psalms-23:1'
  ref: string;
  bookSlug: string;
  chapter: number;
  verseStart: number;
  verseEnd?: number;
  text: string;
  pack?: string;
  stage: 1 | 2 | 3 | 4; // 1=Read&Listen, 2=Key-Word Blanks, 3=First-Letter Recall, 4=Full Recall
  masteredCount: number;
  nextReviewIso: string;
  addedAt: string;
}
