import { describe, expect, it } from 'vitest';
import { getActiveNavTab, parseRoute, serializeRoute } from '../router/router';

describe('History API Router', () => {
  it('parses and serializes all primary application routes cleanly', () => {
    const cases: [string, string, ReturnType<typeof parseRoute>][] = [
      ['/', '', { name: 'home' }],
      ['/devotion/2026-12-09', '', { name: 'devotion', isoDate: '2026-12-09' }],
      ['/paths/consecrated-life', '', { name: 'path', pathId: 'consecrated-life' }],
      [
        '/paths/consecrated-life/lesson/core-consecrated-life-01',
        '?step=check',
        {
          name: 'lesson',
          pathId: 'consecrated-life',
          lessonId: 'core-consecrated-life-01',
          step: 'check',
        },
      ],
      ['/som/day/5', '', { name: 'som', dayNum: 5 }],
      [
        '/bible/john/16',
        '?v=7&strongs=G3875',
        { name: 'bible', bookSlug: 'john', chapter: 16, verse: 7, strongsCode: 'G3875' },
      ],
      [
        '/explore',
        '?q=prayer&teacher=Arome%20Osayi&tab=saved',
        {
          name: 'explore',
          q: 'prayer',
          teacher: 'Arome Osayi',
          format: undefined,
          kind: undefined,
          tab: 'saved',
        },
      ],
      ['/watch/Z4mmVIpG1js', '?t=643', { name: 'watch', videoId: 'Z4mmVIpG1js', t: 643 }],
      ['/ask/chat-123', '', { name: 'ask', threadId: 'chat-123' }],
      ['/journal', '?tab=certificates&q=grace', { name: 'journal', tab: 'certificates', q: 'grace' }],
    ];

    for (const [path, search, expected] of cases) {
      const parsed = parseRoute(path, search);
      expect(parsed).toEqual(expected);
      const serialized = serializeRoute(parsed);
      expect(parseRoute(serialized.split('?')[0], serialized.includes('?') ? `?${serialized.split('?')[1]}` : '')).toEqual(expected);
    }
  });

  it('activates the Explore tab on /watch/:videoId (fixing original nav-highlight bug)', () => {
    const watchRoute = parseRoute('/watch/cp9SZEJlEd0', '?t=540');
    expect(getActiveNavTab(watchRoute)).toBe('explore');
  });

  it('accepts optional /bible/:book/:chapter/:verse path segment in addition to ?v=', () => {
    expect(parseRoute('/bible/ephesians/2/9', '')).toEqual({
      name: 'bible',
      bookSlug: 'ephesians',
      chapter: 2,
      verse: 9,
      strongsCode: undefined,
    });
  });

  it('round-trips watch deep links with from=ask and thread query metadata', () => {
    const parsed = parseRoute('/watch/qfidaD8ta5s', '?t=830&from=ask&thread=chat-42');
    expect(parsed).toEqual({
      name: 'watch',
      videoId: 'qfidaD8ta5s',
      t: 830,
      from: 'ask',
      threadId: 'chat-42',
    });
    expect(serializeRoute(parsed)).toBe('/watch/qfidaD8ta5s?t=830&from=ask&thread=chat-42');
  });

  it('round-trips from=som and explicit t=0 while keeping Watch from=som under SOM tab', () => {
    const somWatch = parseRoute('/watch/x9wEFMq9hCc', '?t=1200&from=som');
    expect(somWatch).toEqual({
      name: 'watch',
      videoId: 'x9wEFMq9hCc',
      t: 1200,
      from: 'som',
      threadId: undefined,
    });
    expect(getActiveNavTab(somWatch)).toBe('som');
    expect(serializeRoute(somWatch)).toBe('/watch/x9wEFMq9hCc?t=1200&from=som');

    const explicitZero = parseRoute('/watch/x9wEFMq9hCc', '?t=0&from=som');
    expect(explicitZero).toEqual({
      name: 'watch',
      videoId: 'x9wEFMq9hCc',
      t: 0,
      from: 'som',
      threadId: undefined,
    });
    expect(serializeRoute(explicitZero)).toBe('/watch/x9wEFMq9hCc?t=0&from=som');
  });
});
