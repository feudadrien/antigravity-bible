import { describe, expect, it } from 'vitest';
import {
  ALL_TEACHERS,
  CORE_LESSONS,
  LEARNING_PATHS,
  expandQueryTerms,
  getLessonById,
} from '../data';
import { parseScriptureRef } from '../data/bibleLoader';
import { generateLocalRagReply } from '../services/localRag';
import { searchExploreCorpus } from '../services/searchClient';
import { runBibleSearchSync } from '../workers/search.worker';

describe('Data Integrity, Search & Local RAG', () => {
  it('distributes distinct timestamps across Core Lesson 1 sections (no repeated 180s bug)', () => {
    const lesson1 = getLessonById('core-consecrated-life-01');
    expect(lesson1).toBeDefined();
    expect(lesson1!.learnSections.length).toBe(4);
    const uniqueTimestamps = new Set(lesson1!.learnSections.map((s) => s.seconds));
    expect(uniqueTimestamps.size).toBeGreaterThanOrEqual(4);
    expect(CORE_LESSONS).toHaveLength(49);
    expect(LEARNING_PATHS).toHaveLength(10);
  });

  it('includes Apostle Arome Osayi across speaker filters and Explore search', () => {
    expect(ALL_TEACHERS).toContain('Arome Osayi');
    expect(ALL_TEACHERS).toHaveLength(6);

    const res = searchExploreCorpus('salvation', 'Arome Osayi');
    expect(res.lessons.length).toBeGreaterThan(0);
    expect(res.lessons[0].teacher).toBe('Arome Osayi');
  });

  it('expands theological synonyms in Explore search', () => {
    const syns = expandQueryTerms('prayer');
    expect(syns.length).toBeGreaterThan(0);
    expect(syns.some((s) => s.includes('intercession') || s.includes('tongues'))).toBe(true);
  });

  it('parses Obadiah 1:17 and performs scoped KJV search accurately', () => {
    const parsed = parseScriptureRef('Obad 1:17');
    expect(parsed?.bookSlug).toBe('obadiah');
    expect(parsed?.chapter).toBe(1);
    expect(parsed?.verseStart).toBe(17);

    const sampleRecords = [
      {
        b: 'obadiah',
        n: 'Obadiah',
        t: 'OT' as const,
        c: 1,
        v: 17,
        x: 'But upon mount Zion shall be deliverance, and there shall be holiness.',
      },
      {
        b: 'john',
        n: 'John',
        t: 'NT' as const,
        c: 16,
        v: 7,
        x: 'For if I go not away, the Comforter will not come unto you.',
      },
    ];

    const otHits = runBibleSearchSync(sampleRecords, '"mount Zion" deliverance', 'OT');
    expect(otHits.totalMatches).toBe(1);
    expect(otHits.hits[0].bookSlug).toBe('obadiah');

    const ntOnly = runBibleSearchSync(sampleRecords, 'Zion', 'NT');
    expect(ntOnly.totalMatches).toBe(0);
  });

  it('dynamically parses custom study durations and avoids duplicate/prefix glitches in Local RAG', () => {
    const reply = generateLocalRagReply(
      'How should I prepare a 20-minute study on prayer?',
      undefined,
      'All Teachers',
    );
    expect(reply.modeLabel).toBe('20-Min Group Study');
    expect(reply.text).toContain('20-Minute Study');
    for (const f of reply.followUps || []) {
      expect(f).not.toMatch(/about \d+\./i);
      const connectMatch = f.match(/^Connect "([^"]+)" with "([^"]+)"$/);
      if (connectMatch) {
        expect(connectMatch[1]).not.toBe(connectMatch[2]);
      }
    }
  });
});
