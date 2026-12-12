import { BOOK_BY_SLUG } from '../data/bibleLoader';
import type { LessonStep, NavTab } from '../data/types';

export type AppRoute =
  | { name: 'home'; hash?: string }
  | { name: 'devotion'; isoDate?: string }
  | { name: 'path'; pathId: string }
  | { name: 'lesson'; pathId: string; lessonId: string; step: LessonStep }
  | { name: 'som'; dayNum?: number }
  | {
      name: 'bible';
      bookSlug: string;
      chapter: number;
      verse?: number;
      strongsCode?: string;
    }
  | {
      name: 'explore';
      q?: string;
      teacher?: string;
      format?: string;
      kind?: string;
      tab?: 'search' | 'saved';
    }
  | {
      name: 'watch';
      videoId: string;
      t?: number;
      from?: 'ask' | 'bible' | 'explore' | 'som';
      threadId?: string;
    }
  | { name: 'ask'; threadId?: string }
  | { name: 'journal'; tab?: string; q?: string }
  | { name: 'plans'; tab?: 'plans' | 'memory' | 'prayer' }
  | { name: 'not-found'; path: string };

function safeDecodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function parsePositiveInt(raw: string | null | undefined): number | undefined {
  if (raw === null || raw === undefined || raw === '') return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 1) return undefined;
  return Math.floor(num);
}

export function parseRoute(pathname: string, search: string): AppRoute {
  const cleanPath = (pathname || '/').replace(/\/+$/, '') || '/';
  const parts = cleanPath.split('/').filter(Boolean).map(safeDecodeSegment);
  const params = new URLSearchParams(search || '');

  if (parts.length === 0) {
    return { name: 'home' };
  }

  if (parts[0] === 'devotion') {
    return { name: 'devotion', isoDate: parts[1] || undefined };
  }

  if (parts[0] === 'paths') {
    if (!parts[1]) {
      return { name: 'home', hash: 'paths' };
    }
    if (parts[2] === 'lesson' && parts[3]) {
      const stepParam = params.get('step');
      const step: LessonStep =
        stepParam === 'check' || stepParam === 'apply' ? stepParam : 'learn';
      return {
        name: 'lesson',
        pathId: parts[1],
        lessonId: parts[3],
        step,
      };
    }
    return { name: 'path', pathId: parts[1] };
  }

  if (parts[0] === 'som') {
    const dayNum = parts[1] === 'day' ? parsePositiveInt(parts[2]) : undefined;
    return {
      name: 'som',
      dayNum,
    };
  }

  if (parts[0] === 'bible') {
    const bookSlug = parts[1] || 'john';
    const parsedChapter = parsePositiveInt(parts[2]);
    const chapter = parsedChapter ?? (parts[1] ? 1 : 16);
    const vRaw = params.get('v') ?? parts[3];
    const verse = parsePositiveInt(vRaw);
    const strongsCode = params.get('strongs') || undefined;
    return { name: 'bible', bookSlug, chapter, verse, strongsCode };
  }

  if (parts[0] === 'explore') {
    return {
      name: 'explore',
      q: params.get('q') || undefined,
      teacher: params.get('teacher') || undefined,
      format: params.get('format') || undefined,
      kind: params.get('kind') || undefined,
      tab: params.get('tab') === 'saved' ? 'saved' : 'search',
    };
  }

  if (parts[0] === 'watch' && parts[1]) {
    const tRaw = params.get('t');
    const tNum = tRaw !== null && tRaw !== '' ? Number(tRaw) : NaN;
    const t = Number.isFinite(tNum) ? Math.floor(Math.max(0, tNum)) : undefined;
    const fromRaw = params.get('from');
    const from =
      fromRaw === 'ask' || fromRaw === 'bible' || fromRaw === 'explore' || fromRaw === 'som'
        ? fromRaw
        : undefined;
    const threadId = params.get('thread') || undefined;
    return { name: 'watch', videoId: parts[1], t, from, threadId };
  }

  if (parts[0] === 'ask') {
    return { name: 'ask', threadId: parts[1] || undefined };
  }

  if (parts[0] === 'journal') {
    return {
      name: 'journal',
      tab: params.get('tab') || undefined,
      q: params.get('q') || undefined,
    };
  }

  if (parts[0] === 'plans') {
    const sub = parts[1];
    const tab: 'plans' | 'memory' | 'prayer' | undefined =
      sub === 'memory' || sub === 'prayer' || sub === 'plans' ? sub : undefined;
    return { name: 'plans', tab };
  }

  return { name: 'not-found', path: cleanPath };
}

export function serializeRoute(route: AppRoute): string {
  switch (route.name) {
    case 'home':
      return route.hash ? `/#${encodeURIComponent(route.hash)}` : '/';
    case 'devotion':
      return route.isoDate ? `/devotion/${encodeURIComponent(route.isoDate)}` : '/devotion';
    case 'path':
      return `/paths/${encodeURIComponent(route.pathId)}`;
    case 'lesson': {
      const qs = route.step && route.step !== 'learn' ? `?step=${route.step}` : '';
      return `/paths/${encodeURIComponent(route.pathId)}/lesson/${encodeURIComponent(route.lessonId)}${qs}`;
    }
    case 'som':
      return route.dayNum ? `/som/day/${Math.max(1, Math.floor(route.dayNum))}` : '/som';
    case 'bible': {
      const sp = new URLSearchParams();
      if (route.verse && route.verse >= 1) sp.set('v', String(Math.floor(route.verse)));
      if (route.strongsCode) sp.set('strongs', route.strongsCode);
      const q = sp.toString();
      const chapter = Math.max(1, Math.floor(route.chapter || 1));
      return `/bible/${encodeURIComponent(route.bookSlug)}/${chapter}${q ? `?${q}` : ''}`;
    }
    case 'explore': {
      const sp = new URLSearchParams();
      if (route.q) sp.set('q', route.q);
      if (route.teacher && route.teacher !== 'All Teachers') sp.set('teacher', route.teacher);
      if (route.format && route.format !== 'All') sp.set('format', route.format);
      if (route.kind && route.kind !== 'everything') sp.set('kind', route.kind);
      if (route.tab === 'saved') sp.set('tab', 'saved');
      const q = sp.toString();
      return `/explore${q ? `?${q}` : ''}`;
    }
    case 'watch': {
      const sp = new URLSearchParams();
      if (route.t !== undefined && route.t >= 0) sp.set('t', String(Math.floor(route.t)));
      if (route.from) sp.set('from', route.from);
      if (route.threadId) sp.set('thread', route.threadId);
      const q = sp.toString();
      return `/watch/${encodeURIComponent(route.videoId)}${q ? `?${q}` : ''}`;
    }
    case 'ask':
      return route.threadId ? `/ask/${encodeURIComponent(route.threadId)}` : '/ask';
    case 'journal': {
      const sp = new URLSearchParams();
      if (route.tab && route.tab !== 'all') sp.set('tab', route.tab);
      if (route.q) sp.set('q', route.q);
      const q = sp.toString();
      return `/journal${q ? `?${q}` : ''}`;
    }
    case 'plans':
      return route.tab && route.tab !== 'plans' ? `/plans/${route.tab}` : '/plans';
    case 'not-found':
      return route.path || '/';
  }
}

export function getActiveNavTab(route: AppRoute): NavTab {
  switch (route.name) {
    case 'home':
    case 'devotion':
    case 'path':
    case 'plans':
    case 'not-found':
      return 'home';
    case 'lesson':
      return route.pathId === 'som-2026' ? 'som' : 'home';
    case 'som':
      return 'som';
    case 'bible':
      return 'bible';
    case 'explore':
      return 'explore';
    case 'watch':
      return route.from === 'som' ? 'som' : 'explore';
    case 'ask':
      return 'ask';
    case 'journal':
      return 'journal';
  }
}

function formatBookSlugFallback(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function getDocumentTitle(route: AppRoute): string {
  switch (route.name) {
    case 'home':
      return 'RCN Academy — Expanded Edition';
    case 'devotion':
      return route.isoDate
        ? `Today's Word (${route.isoDate}) — RCN Academy`
        : "Today's Word — RCN Academy";
    case 'path':
      return 'Learning Path — RCN Academy';
    case 'lesson':
      return route.pathId === 'som-2026'
        ? 'Study Guide — School of Ministry 2026 · RCN Academy'
        : 'Study Lesson — RCN Academy';
    case 'som':
      return route.dayNum
        ? `Day ${route.dayNum} — School of Ministry 2026 · RCN Academy`
        : 'School of Ministry 2026 — RCN Academy';
    case 'bible': {
      const book = BOOK_BY_SLUG.get(route.bookSlug);
      const bookName = book ? book.name : formatBookSlugFallback(route.bookSlug);
      const verseSuffix = route.verse ? `:${route.verse}` : '';
      return `${bookName} ${route.chapter}${verseSuffix} (KJV) — Study Bible · RCN Academy`;
    }
    case 'explore':
      return route.q ? `Search "${route.q}" — Explore · RCN Academy` : 'Explore Teachings — RCN Academy';
    case 'watch':
      return 'Watch Message — RCN Academy';
    case 'ask':
      return 'Ask Teachers — RCN Academy';
    case 'journal':
      return 'Study Journal — RCN Academy';
    case 'plans':
      return 'Reading Plans, Memory & Prayer — RCN Academy';
    case 'not-found':
      return 'Page Not Found — RCN Academy';
  }
}
