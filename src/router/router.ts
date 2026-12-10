import type { LessonStep, NavTab } from '../data/types';

export type AppRoute =
  | { name: 'home' }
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
      from?: 'ask' | 'bible' | 'explore';
      threadId?: string;
    }
  | { name: 'ask'; threadId?: string }
  | { name: 'journal'; tab?: string; q?: string };

export function parseRoute(pathname: string, search: string): AppRoute {
  const cleanPath = (pathname || '/').replace(/\/+$/, '') || '/';
  const parts = cleanPath.split('/').filter(Boolean).map(decodeURIComponent);
  const params = new URLSearchParams(search || '');

  if (parts.length === 0) {
    return { name: 'home' };
  }

  if (parts[0] === 'devotion') {
    return { name: 'devotion', isoDate: parts[1] || undefined };
  }

  if (parts[0] === 'paths' && parts[1]) {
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
    const dayNum = parts[1] === 'day' && parts[2] ? Number(parts[2]) : undefined;
    return {
      name: 'som',
      dayNum: Number.isFinite(dayNum) ? dayNum : undefined,
    };
  }

  if (parts[0] === 'bible') {
    const bookSlug = parts[1] || 'john';
    const chapter = Math.max(1, Number(parts[2]) || (parts[1] ? 1 : 16));
    const vRaw = params.get('v') ?? parts[3];
    const verse =
      vRaw && Number.isFinite(Number(vRaw)) && Number(vRaw) >= 1 ? Number(vRaw) : undefined;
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
    const t = tRaw && Number.isFinite(Number(tRaw)) ? Math.max(0, Number(tRaw)) : undefined;
    const fromRaw = params.get('from');
    const from =
      fromRaw === 'ask' || fromRaw === 'bible' || fromRaw === 'explore' ? fromRaw : undefined;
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

  return { name: 'home' };
}

export function serializeRoute(route: AppRoute): string {
  switch (route.name) {
    case 'home':
      return '/';
    case 'devotion':
      return route.isoDate ? `/devotion/${encodeURIComponent(route.isoDate)}` : '/devotion';
    case 'path':
      return `/paths/${encodeURIComponent(route.pathId)}`;
    case 'lesson': {
      const qs = route.step && route.step !== 'learn' ? `?step=${route.step}` : '';
      return `/paths/${encodeURIComponent(route.pathId)}/lesson/${encodeURIComponent(route.lessonId)}${qs}`;
    }
    case 'som':
      return route.dayNum ? `/som/day/${route.dayNum}` : '/som';
    case 'bible': {
      const sp = new URLSearchParams();
      if (route.verse) sp.set('v', String(route.verse));
      if (route.strongsCode) sp.set('strongs', route.strongsCode);
      const q = sp.toString();
      return `/bible/${encodeURIComponent(route.bookSlug)}/${route.chapter}${q ? `?${q}` : ''}`;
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
      if (route.t && route.t > 0) sp.set('t', String(Math.floor(route.t)));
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
  }
}

export function getActiveNavTab(route: AppRoute): NavTab {
  switch (route.name) {
    case 'home':
    case 'devotion':
    case 'path':
    case 'lesson':
      return 'home';
    case 'som':
      return 'som';
    case 'bible':
      return 'bible';
    case 'explore':
    case 'watch':
      return 'explore';
    case 'ask':
      return 'ask';
    case 'journal':
      return 'journal';
  }
}

export function getDocumentTitle(route: AppRoute): string {
  switch (route.name) {
    case 'home':
      return 'RCN Academy — Expanded Edition';
    case 'devotion':
      return "Today's Word — RCN Academy";
    case 'path':
      return 'Learning Path — RCN Academy';
    case 'lesson':
      return 'Study Lesson — RCN Academy';
    case 'som':
      return 'School of Ministry 2026 — RCN Academy';
    case 'bible':
      return 'Study Bible & Strong’s — RCN Academy';
    case 'explore':
      return 'Explore Teachings — RCN Academy';
    case 'watch':
      return 'Watch Message — RCN Academy';
    case 'ask':
      return 'Ask Teachers — RCN Academy';
    case 'journal':
      return 'Study Journal — RCN Academy';
  }
}
