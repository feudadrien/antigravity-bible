import pathsJson from './extracted/paths.json';
import coreLessonsJson from './extracted/core-lessons.json';
import expandedLessonsJson from './extracted/expanded-lessons.json';
import somLessonsJson from './extracted/som-lessons.json';
import bibleTeachingsJson from './extracted/bible-teachings.json';
import bibleTeachingsMapJson from './extracted/bible-teachings-map.json';
import wellKnownPassagesJson from './extracted/well-known-passages.json';
import som2026Json from './extracted/som-2026.json';
import devotionsJson from './extracted/devotions.json';
import momentsJson from './extracted/moments.json';
import themesPassagesJson from './extracted/themes-passages.json';
import { chapterIdFromRef, stripBracketRefs } from './bibleLoader';
import type {
  BibleChapterTeaching,
  BibleChapterTeachingIndex,
  BiblePassageTeaching,
  BibleTeachingsCompactMap,
  Devotion,
  LearningPath,
  Lesson,
  LessonLearnSection,
  PathSupplement,
  PathTier,
  SermonEntry,
  SermonMoment,
  SomDay,
  SomFaculty,
  SomModule,
  SomPhase,
  WellKnownPassage,
} from './types';

interface RawCoreLessonEntry {
  keyIdea: string;
  sections: { heading: string; body: string; seconds?: number; clipEnd?: number }[];
  quote: string;
  quoteSource?: string;
  clipStart?: number;
  clipEnd?: number;
  scriptures?: { ref: string; chapterId?: string | null }[];
  quiz: {
    q?: string;
    question?: string;
    opts?: string[];
    options?: string[];
    ans?: number;
    correctIndex?: number;
    exp?: string;
    explanation?: string;
  }[];
  chargeTitle: string;
  chargeBody: string;
  reflectionPrompt?: string;
}

export const PATH_TIERS: PathTier[] = ['Foundation', 'Intermediate', 'Advanced', 'Mastery'];

export const LEARNING_PATHS = pathsJson as LearningPath[];
const RAW_CORE_LESSONS = coreLessonsJson as Record<string, RawCoreLessonEntry>;
export const EXPANDED_LESSONS: Lesson[] = [
  ...(expandedLessonsJson as Lesson[]),
  ...(somLessonsJson as Lesson[]),
].map((lesson) => ({
  ...lesson,
  pathId:
    lesson.pathId ||
    (lesson.category === 'School of Ministry 2026' ? 'som-2026' : 'consecrated-life'),
  learnSections: (lesson.learnSections || []).map((sec, idx) => ({
    ...sec,
    momentTitle: sec.momentTitle || lesson.timestamps?.[idx]?.topic,
  })),
}));
const EXPANDED_LESSON_BY_ID = new Map<string, Lesson>(
  EXPANDED_LESSONS.map((lesson) => [lesson.id, lesson]),
);
export const BIBLE_TEACHINGS = bibleTeachingsJson as Record<string, BibleChapterTeaching>;
export const BIBLE_TEACHINGS_MAP = bibleTeachingsMapJson as unknown as BibleTeachingsCompactMap;
export const WELL_KNOWN_PASSAGES = wellKnownPassagesJson as WellKnownPassage[];

export const SOM_META = som2026Json.meta as {
  title: string;
  dates: string;
  subtitle: string;
};
export const SOM_PHASES = (som2026Json.phases || []) as SomPhase[];
export const SOM_FACULTY = som2026Json.faculty as SomFaculty[];
export const SOM_DAYS = som2026Json.days as SomDay[];
export const SOM_MODULES = som2026Json.modules as SomModule[];

export const DEVOTIONS = devotionsJson as Devotion[];
export const CURATED_MOMENTS_BY_VIDEO = momentsJson as Record<string, SermonMoment[]>;

// Include Apostle Arome Osayi alongside all 5 Expanded Edition speakers
export const ALL_TEACHERS: string[] = [
  'Arome Osayi',
  ...(themesPassagesJson.teachers as string[]).filter((t) => t !== 'Arome Osayi'),
];

export const CURATED_THEMES = themesPassagesJson.themes as string[];
export const MOST_TAUGHT_PASSAGES = themesPassagesJson.mostTaughtPassages as {
  ref: string;
  chapterId: string;
}[];

// Theological synonym expansion map ("Also called") matching and improving on original Explore
export const THEME_SYNONYMS: Record<string, string[]> = {
  Consecration: ['sanctification', 'living sacrifice', 'romans 12', 'altar', 'surrender', 'vessel'],
  'Hearing God': ['discernment', 'prophetic voice', 'offense', 'preferred interpretation', 'clarity'],
  Prayer: ['intercession', 'tongues', 'inner chamber', 'acts 6:4', 'luke 18:1', 'watch'],
  Intercession: ['prayer', 'gap', 'burden', 'altars', 'tarrying', 'travail'],
  'Praying in Tongues': ['tongues', 'edification', 'jude 1:20', '1 corinthians 14', 'prayer'],
  'Spiritual Warfare': ['strong man', 'rank', 'quarry site', 'spiritual mapping', 'armour', 'ephesians 6'],
  'Binding the Strong Man': ['obadiah 1:17', 'deliverance', 'expulsion', 'no vacancy', 'matthew 12:29'],
  'Spiritual Mapping': ['ezekiel 8', 'judges 6', 'territory', 'quarry site', 'altars'],
  'Biblical Hermeneutics': ['exegesis', 'interpretation', 'john 5:39', '2 timothy 2:15', 'christological'],
  'Abiding in Christ': ['true vine', 'john 15', 'organic union', 'husbandman', 'fruitfulness'],
  'Salvation by Grace': ['justification', 'ephesians 2:8', 'romans 3:24', 'mercy', 'grace'],
  'Idle Words': ['matthew 12:36', 'tongue', 'speech', 'confession', 'words'],
  'Anointing & Power': ['acts 1:8', 'tarrying', 'dunamis', 'impartation', 'vessel'],
  'Mastery of Flesh': ['old man', 'new man', 'appetites', 'self-denial', 'romans 8'],
  Deliverance: ['obadiah 1:17', 'freedom', 'liberty', 'footholds', 'personal deliverance'],
  'Mind Renewal': ['romans 12:2', 'metamorphoo', 'thinking', 'pattern'],
};

export function getThemeSynonyms(theme: string): string[] {
  if (THEME_SYNONYMS[theme]) return THEME_SYNONYMS[theme];
  const lower = theme.toLowerCase();
  for (const [key, syns] of Object.entries(THEME_SYNONYMS)) {
    if (lower.includes(key.toLowerCase()) || syns.some((s) => lower.includes(s))) {
      return syns;
    }
  }
  return [];
}

export function expandQueryTerms(rawQuery: string): string[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];
  const words = q.split(/\s+/).filter((w) => w.length >= 3);
  const expanded = new Set<string>();
  for (const [theme, syns] of Object.entries(THEME_SYNONYMS)) {
    const themeMatch =
      theme.toLowerCase().includes(q) ||
      words.some((w) => theme.toLowerCase().includes(w)) ||
      syns.some((s) => q.includes(s) || words.some((w) => s.includes(w)));
    if (themeMatch) {
      for (const s of syns) {
        if (!q.includes(s)) expanded.add(s);
      }
    }
  }
  return [...expanded].slice(0, 6);
}

export function parseDurationSeconds(durationStr = ''): number {
  const s = String(durationStr).toLowerCase();
  const h = s.match(/(\d+)\s*h/);
  const m = s.match(/(\d+)\s*m/);
  let total = 0;
  if (h) total += Number(h[1]) * 3600;
  if (m) total += Number(m[1]) * 60;
  return total > 0 ? total : 2700;
}

function inferThemes(text: string): string[] {
  const hay = text.toLowerCase();
  const found: string[] = [];
  for (const theme of CURATED_THEMES) {
    if (hay.includes(theme.toLowerCase())) found.push(theme);
  }
  if (found.length === 0) {
    for (const [theme, syns] of Object.entries(THEME_SYNONYMS)) {
      if (syns.some((s) => hay.includes(s))) found.push(theme);
    }
  }
  return found.length > 0 ? found.slice(0, 3) : ['Kingdom Stewardship'];
}

function buildFallbackMomentsForSermon(sermon: {
  videoId: string;
  title: string;
  duration: string;
  scripture: string;
  summary: string;
  groupLabel: string;
  lessonId?: string | null;
  startSeconds?: number;
}): SermonMoment[] {
  const totalSec = parseDurationSeconds(sermon.duration);
  const clipLen = totalSec <= 180 ? 35 : 55;
  const scriptures = (sermon.scripture || '')
    .split(/[;,]/)
    .map((x) => x.trim())
    .filter((x) => /\d/.test(x))
    .slice(0, 3);
  const safeScriptures = scriptures.length > 0 ? scriptures : ['Romans 12:1-2', '2 Timothy 2:15'];
  const themes = inferThemes(`${sermon.title} ${sermon.summary} ${sermon.groupLabel}`);
  const linkedLesson = sermon.lessonId ? EXPANDED_LESSON_BY_ID.get(sermon.lessonId) : undefined;
  const isShortRecap = /highlight|recap/i.test(sermon.duration || '');
  const baseStart = sermon.startSeconds && sermon.startSeconds > 0 ? sermon.startSeconds : 180;
  const maxStart = Math.max(baseStart + 360, totalSec - 240);

  if (linkedLesson && linkedLesson.timestamps && linkedLesson.timestamps.length > 0 && !isShortRecap) {
    const lessonTs = [...linkedLesson.timestamps].sort((a, b) => a.seconds - b.seconds);
    const maxLessonTs = Math.max(lessonTs[lessonTs.length - 1].seconds, baseStart + 180);
    const kinds = ['Sermon outline', 'Quote', 'Teaching note', 'Sermon outline'];
    const lessonRefs = linkedLesson.scriptures.map((s) => s.ref).filter(Boolean);
    const momentRefs = lessonRefs.length > 0 ? lessonRefs.slice(0, 3) : safeScriptures;
    let prevSec = -1;

    return lessonTs.map((ts, idx) => {
      let sec = ts.seconds;
      if (idx === 0 && sermon.startSeconds && sermon.startSeconds > 0 && sec > totalSec - 180) {
        sec = sermon.startSeconds;
      } else if (sec > totalSec - 120 || sec < baseStart) {
        const ratio =
          lessonTs.length > 1 ? Math.max(0, Math.min(1, idx / (lessonTs.length - 1))) : 0;
        sec = Math.round(
          baseStart +
            ratio *
              Math.max(300, Math.min(totalSec - 180, maxLessonTs) - baseStart),
        );
      }
      if (sec <= prevSec) sec = prevSec + 120;
      prevSec = sec;

      return {
        id: `moment-${sermon.videoId}-auto-${idx + 1}`,
        videoId: sermon.videoId,
        seconds: sec,
        clipEnd: sec + clipLen,
        title: ts.topic,
        summary: sermon.summary,
        kind: kinds[idx % kinds.length],
        scriptures: momentRefs,
        themes,
      };
    });
  }

  const startAnchor = isShortRecap ? 90 : Math.min(baseStart, maxStart);
  const endAnchor = isShortRecap ? 900 : maxStart;
  const points = [
    startAnchor,
    Math.round(startAnchor + (endAnchor - startAnchor) * 0.34),
    Math.round(startAnchor + (endAnchor - startAnchor) * 0.68),
  ];

  const lessonTopics = linkedLesson?.timestamps?.map((t) => t.topic) || [];
  const titles = [
    lessonTopics[0] || `Foundational Thesis — ${sermon.title}`,
    lessonTopics[1] || `Scriptural Anchor & Distinction (${safeScriptures[0]})`,
    lessonTopics[2] || `Practical Alignment & Prayer Charge`,
  ];
  const kinds = ['Sermon outline', 'Quote', 'Teaching note'];

  return points.map((sec, idx) => ({
    id: `moment-${sermon.videoId}-auto-${idx + 1}`,
    videoId: sermon.videoId,
    seconds: sec,
    clipEnd: sec + clipLen,
    title: titles[idx],
    summary: sermon.summary,
    kind: kinds[idx],
    scriptures: safeScriptures,
    themes,
  }));
}

export function getMomentsForVideo(videoId: string): SermonMoment[] {
  if (!videoId) return [];
  if (CURATED_MOMENTS_BY_VIDEO[videoId]) return CURATED_MOMENTS_BY_VIDEO[videoId];
  const meta = SERMON_MAP.get(videoId);
  return meta ? buildFallbackMomentsForSermon(meta) : [];
}

// Build Core Lessons cleanly, distributing distinct companion moments across learnSections
function buildCoreLesson(
  path: LearningPath,
  refItem: LearningPath['coreLessons'][number],
  index: number,
): Lesson {
  const raw = RAW_CORE_LESSONS[refItem.id];
  if (!raw) throw new Error(`Missing authored core teaching entry for "${refItem.id}"`);

  const companion: PathSupplement =
    path.supplements[index % path.supplements.length] || path.supplements[0];
  const prevRef = index > 0 ? path.coreLessons[index - 1] : null;
  const nextRef = index < path.coreLessons.length - 1 ? path.coreLessons[index + 1] : null;

  const baseClipStart = Number.isFinite(raw.clipStart) ? Number(raw.clipStart) : 180;
  const baseClipEnd =
    Number.isFinite(raw.clipEnd) && Number(raw.clipEnd) > baseClipStart
      ? Number(raw.clipEnd)
      : baseClipStart + 55;

  // Gather companion video's distinct curated or evenly spaced moments so each section links to a distinct timestamp
  const curatedCompMoments = CURATED_MOMENTS_BY_VIDEO[companion.videoId];
  const compMoments: SermonMoment[] =
    curatedCompMoments && curatedCompMoments.length >= 4
      ? curatedCompMoments
      : buildFallbackMomentsForSermon({
          videoId: companion.videoId,
          title: companion.title,
          duration: companion.duration,
          scripture: companion.scripture,
          summary: companion.summary,
          groupLabel: path.title,
          startSeconds: baseClipStart,
        });

  const sections: LessonLearnSection[] = (raw.sections || []).map((sec, sIdx) => {
    const pickedMoment = compMoments[sIdx % compMoments.length];
    const startSec = Number.isFinite(sec.seconds)
      ? Number(sec.seconds)
      : pickedMoment
        ? pickedMoment.seconds
        : baseClipStart + sIdx * 360;
    const endSec = Number.isFinite(sec.clipEnd)
      ? Number(sec.clipEnd)
      : pickedMoment
        ? pickedMoment.clipEnd
        : startSec + 55;

    return {
      heading: sec.heading,
      body: sec.body,
      seconds: startSec,
      clipStart: startSec,
      clipEnd: endSec,
      companionTitle: companion.title,
      companionTeacher: companion.teacherFull,
      momentTitle: pickedMoment?.title,
    };
  });

  const scriptures = (raw.scriptures && raw.scriptures.length > 0
    ? raw.scriptures
    : [{ ref: refItem.ref }]
  ).map((s) => ({
    ref: s.ref,
    chapterId: s.chapterId || chapterIdFromRef(s.ref),
  }));

  return {
    id: refItem.id,
    category: 'Core Track',
    parentLabel: `Path ${path.number} · ${path.title} (${path.tier})`,
    pathId: path.id,
    lessonNum: refItem.num,
    title: `${refItem.num}. ${refItem.title}`,
    shortTitle: refItem.title,
    teacher: 'Arome Osayi',
    teacherFull: 'Apostle Arome Osayi (Core Track)',
    videoId: companion.videoId,
    duration: refItem.duration,
    minutes: refItem.minutes,
    defaultStart: baseClipStart,
    clipStart: baseClipStart,
    clipEnd: baseClipEnd,
    keyIdea: raw.keyIdea,
    scriptures,
    timestamps: sections.map((s) => ({
      seconds: s.seconds,
      clipEnd: s.clipEnd,
      topic: s.momentTitle || s.heading,
    })),
    learnSections: sections,
    quoteCards: [
      {
        quote: raw.quote,
        source: raw.quoteSource || `${path.title} · Lesson ${refItem.num} (${refItem.ref})`,
        seconds: baseClipStart,
        clipStart: baseClipStart,
        clipEnd: baseClipEnd,
      },
    ],
    companionVideo: companion,
    quiz: (raw.quiz || []).map((q) => ({
      question: q.q ?? q.question ?? '',
      options: q.opts ?? q.options ?? [],
      correctIndex: q.ans ?? q.correctIndex ?? 0,
      explanation: q.exp ?? q.explanation ?? '',
    })),
    apply: {
      chargeTitle: raw.chargeTitle,
      chargeBody: raw.chargeBody,
      reflectionPrompt:
        raw.reflectionPrompt ||
        `How will you practice "${refItem.title}" (${refItem.ref}) in your walk this week?`,
    },
    nextLessonId: nextRef
      ? nextRef.id
      : path.supplements.find((s) => s.lessonId)?.lessonId ?? null,
    prevLessonId: prevRef ? prevRef.id : null,
  };
}

export const CORE_LESSONS: Lesson[] = LEARNING_PATHS.flatMap((path) =>
  path.coreLessons.map((cl, idx) => buildCoreLesson(path, cl, idx)),
);

export const ALL_LESSONS: Lesson[] = [...CORE_LESSONS, ...EXPANDED_LESSONS];
export const LESSON_MAP = new Map<string, Lesson>(ALL_LESSONS.map((l) => [l.id, l]));

export function getLessonById(id: string): Lesson | undefined {
  return LESSON_MAP.get(id);
}

export const SOM_DAY_LESSONS: Lesson[] = SOM_DAYS.map((day) => LESSON_MAP.get(day.lessonId)).filter(
  (l): l is Lesson => Boolean(l),
);

const SOM_DAY_LESSON_IDS = new Set(SOM_DAY_LESSONS.map((l) => l.id));

export const SOM_ELECTIVE_LESSONS: Lesson[] = SOM_MODULES.map((m) => LESSON_MAP.get(m.lessonId))
  .filter((l): l is Lesson => Boolean(l))
  .filter((l, idx, arr) => !SOM_DAY_LESSON_IDS.has(l.id) && arr.findIndex((x) => x.id === l.id) === idx);

export const SOM_ALL_LESSONS: Lesson[] = [...SOM_DAY_LESSONS, ...SOM_ELECTIVE_LESSONS];

// Build complete sermon & stream catalog (69 unique videos)
function buildAllSermons(): SermonEntry[] {
  const byVideo = new Map<string, SermonEntry>();

  for (const path of LEARNING_PATHS) {
    for (const sup of path.supplements) {
      if (!byVideo.has(sup.videoId)) {
        byVideo.set(sup.videoId, {
          id: sup.id,
          kind: 'Path Supplement',
          teacher: sup.teacher,
          teacherFull: sup.teacherFull,
          title: sup.title,
          videoId: sup.videoId,
          duration: sup.duration,
          scripture: sup.scripture,
          lessonId: sup.lessonId ?? null,
          summary: sup.summary,
          groupLabel: `Path ${path.number} · ${path.title}`,
          pathId: path.id,
          startSeconds: 0,
          momentsCount: 0,
        });
      }
    }
  }

  for (const mod of SOM_MODULES) {
    if (!byVideo.has(mod.videoId)) {
      const modLesson = mod.lessonId ? LESSON_MAP.get(mod.lessonId) : undefined;
      byVideo.set(mod.videoId, {
        id: mod.id,
        kind: 'Faculty Module',
        teacher: mod.teacher,
        teacherFull: mod.teacherFull,
        title: mod.title,
        videoId: mod.videoId,
        duration: mod.duration,
        scripture: mod.scripture,
        lessonId: mod.lessonId ?? null,
        summary: mod.summary,
        groupLabel: 'School of Ministry 2026 · Faculty Module',
        pathId: 'som-2026',
        startSeconds: mod.startSeconds ?? modLesson?.defaultStart ?? 0,
        momentsCount: 0,
      });
    }
  }

  for (const day of SOM_DAYS) {
    for (const st of day.streams) {
      if (!byVideo.has(st.videoId)) {
        const dayLesson = day.lessonId ? LESSON_MAP.get(day.lessonId) : undefined;
        byVideo.set(st.videoId, {
          id: `som-day-${day.day}-${st.videoId}`,
          kind: 'SOM 2026 Stream',
          teacher: st.teacher,
          teacherFull: st.teacher,
          title: `${day.title} — ${st.label}`,
          videoId: st.videoId,
          duration: st.duration,
          scripture:
            day.keyScriptures.length > 0
              ? day.keyScriptures.join('; ')
              : '2 Timothy 2:15; Acts 6:4',
          lessonId: day.lessonId ?? null,
          summary: day.summary,
          groupLabel: `SOM 2026 · ${day.date}`,
          pathId: 'som-2026',
          startSeconds:
            st.startSeconds ??
            (/highlight|recap/i.test(st.duration || '') ? 0 : dayLesson?.defaultStart ?? 0),
          momentsCount: 0,
        });
      }
    }
  }

  const list = [...byVideo.values()];
  for (const item of list) {
    const curated = CURATED_MOMENTS_BY_VIDEO[item.videoId];
    if (curated) {
      item.momentsCount = curated.length;
    } else {
      const lesson = item.lessonId ? EXPANDED_LESSON_BY_ID.get(item.lessonId) : undefined;
      item.momentsCount =
        lesson && lesson.timestamps.length > 0 && !/highlight|recap/i.test(item.duration || '')
          ? lesson.timestamps.length
          : 3;
    }
  }
  return list;
}

const SERMON_MAP = new Map<string, SermonEntry>();
export const ALL_SERMONS: SermonEntry[] = (() => {
  for (const s of buildAllSermons()) {
    SERMON_MAP.set(s.videoId, s);
  }
  return [...SERMON_MAP.values()];
})();

// Build full enriched Moments Index across all curated moments + fallback moments
export const ALL_MOMENTS: SermonMoment[] = (() => {
  const result: SermonMoment[] = [];
  const lessonByVideo = new Map<string, Lesson>(EXPANDED_LESSONS.map((l) => [l.videoId, l]));

  for (const sermon of ALL_SERMONS) {
    const list = CURATED_MOMENTS_BY_VIDEO[sermon.videoId] ?? buildFallbackMomentsForSermon(sermon);
    const linkedLesson = sermon.lessonId
      ? LESSON_MAP.get(sermon.lessonId)
      : lessonByVideo.get(sermon.videoId);
    for (const m of list) {
      result.push({
        ...m,
        teacher: sermon.teacher,
        teacherFull: sermon.teacherFull,
        videoTitle: sermon.title,
        videoDuration: sermon.duration,
        lessonId: linkedLesson?.id ?? sermon.lessonId ?? null,
        lessonTitle: linkedLesson?.title ?? null,
      });
    }
  }
  return result;
})();

export function getSermonByVideoId(videoId: string): SermonEntry | undefined {
  return SERMON_MAP.get(videoId);
}

export function getTaughtChaptersMap(): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const [slug, info] of Object.entries(BIBLE_TEACHINGS_MAP.books || {})) {
    out.set(slug, [...info.chapters].sort((a, b) => a - b));
  }
  return out;
}

export function isVerseTaughtInMap(chapterId: string, verseNum: number): boolean {
  const entry = BIBLE_TEACHINGS_MAP.chapters?.[chapterId];
  if (!entry) return false;
  for (const [start, end] of entry.ranges || []) {
    if (verseNum >= start && verseNum <= end) return true;
  }
  return false;
}

export interface ChapterPassagePill {
  key: string;
  label: string;
  verseStart: number | null;
  verseEnd: number | null;
  isWholeChapter: boolean;
  count: number;
}

export function getChapterRangePills(
  chapterData: BibleChapterTeachingIndex | undefined,
): ChapterPassagePill[] {
  if (!chapterData || !chapterData.passages?.length) return [];
  const pillMap = new Map<string, ChapterPassagePill>();
  for (const p of chapterData.passages) {
    const key = p.verseStart == null ? 'whole-chapter' : `${p.verseStart}-${p.verseEnd ?? p.verseStart}`;
    const existing = pillMap.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      pillMap.set(key, {
        key,
        label: p.label,
        verseStart: p.verseStart,
        verseEnd: p.verseEnd,
        isWholeChapter: p.verseStart == null,
        count: 1,
      });
    }
  }
  return [...pillMap.values()].sort((a, b) => {
    if (a.isWholeChapter && !b.isWholeChapter) return -1;
    if (!a.isWholeChapter && b.isWholeChapter) return 1;
    const sa = a.verseStart ?? 0;
    const sb = b.verseStart ?? 0;
    if (sa !== sb) return sa - sb;
    return (a.verseEnd ?? 0) - (b.verseEnd ?? 0);
  });
}

export function getPassagesForVerse(
  chapterData: BibleChapterTeachingIndex | undefined,
  verseNum: number,
  includeWholeChapter = true,
): BiblePassageTeaching[] {
  if (!chapterData || !chapterData.passages?.length) return [];
  const exactAndRange: BiblePassageTeaching[] = [];
  const wholeChapter: BiblePassageTeaching[] = [];
  for (const p of chapterData.passages) {
    if (p.verseStart == null) {
      if (includeWholeChapter) wholeChapter.push(p);
    } else {
      const end = p.verseEnd ?? p.verseStart;
      if (verseNum >= p.verseStart && verseNum <= end) {
        exactAndRange.push(p);
      }
    }
  }
  return [...exactAndRange, ...wholeChapter];
}

export function getCuratedFallbackChapterIndex(
  chapterId: string,
): BibleChapterTeachingIndex | undefined {
  const ch = BIBLE_TEACHINGS[chapterId];
  if (!ch) return undefined;
  const lastDash = chapterId.lastIndexOf('-');
  const chNum = lastDash >= 0 ? chapterId.slice(lastDash + 1) : '1';
  const passages: BiblePassageTeaching[] = [];
  for (const [vStr, list] of Object.entries(ch.verses || {})) {
    const vNum = Number(vStr);
    list.forEach((entry, idx) => {
      passages.push({
        id: `fallback-${chapterId}-${vNum}-${idx}`,
        chapterId,
        verseStart: vNum,
        verseEnd: vNum,
        label: `${chNum}:${vNum}`,
        sourceKind: 'curated',
        sourceLabel: 'Curated Study Note',
        teacher: entry.teacher,
        teacherFull: entry.teacher,
        title: entry.title,
        summary: entry.summary,
        videoId: entry.videoId,
        startSeconds: entry.startSeconds,
        clipEnd: entry.clipEnd,
        lessonId: entry.lessonId,
        themes: entry.themes,
      });
    });
  }
  return { summary: ch.summary, passages };
}

export function isPathUnlocked(
  path: LearningPath,
  completedLessons: string[],
  guidedLocksEnabled: boolean,
  manualPreviewUnlocks: string[] = [],
): boolean {
  if (!guidedLocksEnabled) return true;
  if (!path.prerequisites || path.prerequisites.length === 0) return true;
  if (manualPreviewUnlocks.includes(path.id)) return true;
  return path.prerequisites.every((preId) => {
    const prePath = LEARNING_PATHS.find((p) => p.id === preId);
    if (!prePath) return true;
    return prePath.coreLessons.every((cl) => completedLessons.includes(cl.id));
  });
}

export function isLessonUnlocked(
  path: LearningPath,
  lessonIndex: number,
  completedLessons: string[],
  guidedLocksEnabled: boolean,
  manualPreviewUnlocks: string[] = [],
): boolean {
  if (!guidedLocksEnabled) return true;
  if (!isPathUnlocked(path, completedLessons, guidedLocksEnabled, manualPreviewUnlocks)) {
    return false;
  }
  if (lessonIndex === 0) return true;
  const prev = path.coreLessons[lessonIndex - 1];
  return prev ? completedLessons.includes(prev.id) : true;
}

export function formatSeconds(sec = 0): string {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function buildYoutubeWatchUrl(videoId: string, seconds = 0): string {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  return s > 0
    ? `https://youtu.be/${encodeURIComponent(videoId)}?t=${s}`
    : `https://youtu.be/${encodeURIComponent(videoId)}`;
}

export function getAllSearchableTeachingChunks(teacherScope = 'All Teachers') {
  const matchesScope = (teacher: string) => {
    if (!teacherScope || teacherScope === 'All Teachers') return true;
    return teacher.toLowerCase().includes(teacherScope.toLowerCase());
  };

  const chunks: {
    id: string;
    teacher: string;
    teacherFull: string;
    title: string;
    topic: string;
    videoId: string;
    startSeconds: number;
    clipEnd: number;
    scriptures: string;
    excerpt: string;
    lessonId?: string | null;
  }[] = [];

  for (const m of ALL_MOMENTS) {
    if (!matchesScope(m.teacher || '')) continue;
    chunks.push({
      id: m.id,
      teacher: m.teacher || 'RCN Faculty',
      teacherFull: m.teacherFull || 'RCN Faculty',
      title: m.videoTitle || m.title,
      topic: m.themes.join(', ') || m.title,
      videoId: m.videoId,
      startSeconds: m.seconds,
      clipEnd: m.clipEnd,
      scriptures: m.scriptures.join(', '),
      excerpt: `${m.title}. ${m.summary}`,
      lessonId: m.lessonId ?? null,
    });
  }

  for (const l of CORE_LESSONS) {
    if (!matchesScope(l.teacher)) continue;
    chunks.push({
      id: `chunk-${l.id}`,
      teacher: l.teacher,
      teacherFull: l.teacherFull,
      title: l.title,
      topic: l.parentLabel,
      videoId: l.videoId,
      startSeconds: l.defaultStart,
      clipEnd: l.clipEnd ?? l.defaultStart + 55,
      scriptures: l.scriptures.map((s) => s.ref).join(', '),
      excerpt: `${l.keyIdea} ${l.learnSections.map((s) => stripBracketRefs(s.body)).slice(0, 2).join(' ')}`,
      lessonId: l.id,
    });
  }

  for (const l of EXPANDED_LESSONS) {
    if (!matchesScope(l.teacher)) continue;
    chunks.push({
      id: `chunk-${l.id}`,
      teacher: l.teacher,
      teacherFull: l.teacherFull,
      title: l.title,
      topic: l.parentLabel,
      videoId: l.videoId,
      startSeconds: l.defaultStart,
      clipEnd: l.clipEnd ?? l.defaultStart + 55,
      scriptures: l.scriptures.map((s) => s.ref).join(', '),
      excerpt: `${l.keyIdea} ${l.learnSections[0]?.body ?? ''}`,
      lessonId: l.id,
    });
  }

  return chunks;
}
