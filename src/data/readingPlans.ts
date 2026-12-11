import { BIBLE_BOOKS, BOOK_BY_SLUG } from './bibleLoader';
import type {
  AudioScoreMood,
  MemoryVerseCard,
  ReadingPlanChapterRef,
  ReadingPlanDay,
  ReadingPlanDefinition,
} from './types';

function makeChapterRef(bookSlug: string, chapter: number): ReadingPlanChapterRef {
  const book = BOOK_BY_SLUG.get(bookSlug);
  if (!book) {
    throw new Error(`Unknown KJV book slug in reading plan: "${bookSlug}"`);
  }
  const safeChapter = Math.max(1, Math.min(book.chapters, Math.floor(chapter)));
  return {
    bookSlug: book.slug,
    bookName: book.name,
    chapter: safeChapter,
  };
}

function collectChaptersForSlugs(bookSlugs: string[]): ReadingPlanChapterRef[] {
  const chapters: ReadingPlanChapterRef[] = [];
  for (const slug of bookSlugs) {
    const book = BOOK_BY_SLUG.get(slug);
    if (!book) continue;
    for (let ch = 1; ch <= book.chapters; ch += 1) {
      chapters.push({
        bookSlug: book.slug,
        bookName: book.name,
        chapter: ch,
      });
    }
  }
  return chapters;
}

function formatDayChaptersLabel(chapters: ReadingPlanChapterRef[]): string {
  if (chapters.length === 0) return 'Scripture Reading';
  const groups: { bookName: string; start: number; end: number }[] = [];
  for (const ch of chapters) {
    const last = groups[groups.length - 1];
    if (last && last.bookName === ch.bookName && ch.chapter === last.end + 1) {
      last.end = ch.chapter;
    } else {
      groups.push({ bookName: ch.bookName, start: ch.chapter, end: ch.chapter });
    }
  }
  return groups
    .map((g) => (g.start === g.end ? `${g.bookName} ${g.start}` : `${g.bookName} ${g.start}–${g.end}`))
    .join(' · ');
}

function distributeChaptersAcrossDays(
  chapters: ReadingPlanChapterRef[],
  durationDays: number,
  focusPromptBuilder?: (day: number, dayChapters: ReadingPlanChapterRef[]) => string,
): ReadingPlanDay[] {
  const total = chapters.length;
  if (total === 0) return [];
  const safeDays = Math.max(1, Math.min(total, Math.floor(durationDays)));
  const days: ReadingPlanDay[] = [];

  for (let d = 0; d < safeDays; d += 1) {
    const startIdx = Math.floor((d * total) / safeDays);
    const endIdx = Math.floor(((d + 1) * total) / safeDays);
    const slice = chapters.slice(startIdx, Math.max(startIdx + 1, endIdx));
    const dayNum = d + 1;
    days.push({
      day: dayNum,
      title: formatDayChaptersLabel(slice),
      chapters: slice,
      focusPrompt: focusPromptBuilder ? focusPromptBuilder(dayNum, slice) : undefined,
    });
  }

  return days;
}

function buildPsalmsProverbs30Days(): ReadingPlanDay[] {
  const days: ReadingPlanDay[] = [];
  const psalmPrompts = [
    'Read slowly and notice how the psalmist turns honesty into worship.',
    'Pause on one promise of God’s faithfulness and pray it back to Him.',
    'Let the wisdom of Proverbs search your speech, decisions, and motives today.',
    'Listen for the posture of humility, reverence, and trust in the Lord.',
    'Carry one verse of praise and one proverb of wisdom into your day.',
  ];

  for (let day = 1; day <= 30; day += 1) {
    const startPsalm = (day - 1) * 5 + 1;
    const chapters: ReadingPlanChapterRef[] = [];
    for (let p = startPsalm; p < startPsalm + 5; p += 1) {
      chapters.push(makeChapterRef('psalms', p));
    }
    chapters.push(makeChapterRef('proverbs', day));
    days.push({
      day,
      title: `Psalms ${startPsalm}–${startPsalm + 4} · Proverbs ${day}`,
      chapters,
      focusPrompt: psalmPrompts[(day - 1) % psalmPrompts.length],
    });
  }
  return days;
}

function buildApostolicFoundations14Days(): ReadingPlanDay[] {
  const blueprint: { title: string; refs: [string, number][]; focusPrompt: string }[] = [
    {
      title: 'Life in the Spirit',
      refs: [['romans', 8]],
      focusPrompt: 'Reflect on freedom from condemnation and being led by the Spirit of God.',
    },
    {
      title: 'Living Sacrifice & Renewed Mind',
      refs: [['romans', 12]],
      focusPrompt: 'Ask the Lord to renew your mind so you discern His good and perfect will.',
    },
    {
      title: 'Spiritual Blessings in Christ',
      refs: [['ephesians', 1]],
      focusPrompt: 'Pray Paul’s prayer in verses 17–19 for the spirit of wisdom and revelation.',
    },
    {
      title: 'Grace, Peace & the New Man',
      refs: [['ephesians', 2]],
      focusPrompt: 'Give thanks for salvation by grace and your seat with Christ in heavenly places.',
    },
    {
      title: 'The Mystery & Fullness of Christ',
      refs: [['ephesians', 3]],
      focusPrompt: 'Ask to be strengthened with might by His Spirit in the inner man.',
    },
    {
      title: 'Unity, Gifts & Maturity',
      refs: [['ephesians', 4]],
      focusPrompt: 'Consider how you can walk worthy of your calling and build up the body of Christ.',
    },
    {
      title: 'Walking in Light & Love',
      refs: [['ephesians', 5]],
      focusPrompt: 'Invite the Holy Spirit to fill your heart with thanksgiving, purity, and discernment.',
    },
    {
      title: 'The Whole Armour of God',
      refs: [['ephesians', 6]],
      focusPrompt: 'Put on each piece of God’s armour and stand firm in watchful prayer.',
    },
    {
      title: 'The Way, the Vine & the Comforter',
      refs: [
        ['john', 14],
        ['john', 15],
      ],
      focusPrompt: 'Abide in Christ today—listen for His peace and the promise of the Holy Spirit.',
    },
    {
      title: 'The Spirit of Truth & Priestly Prayer',
      refs: [
        ['john', 16],
        ['john', 17],
      ],
      focusPrompt: 'Receive Jesus’ intercession for your sanctification, unity, and witness in the world.',
    },
    {
      title: 'By Faith: The Cloud of Witnesses',
      refs: [
        ['hebrews', 11],
        ['hebrews', 12],
      ],
      focusPrompt: 'Lay aside every weight and fix your eyes on Jesus, the author and finisher of faith.',
    },
    {
      title: 'Steadfast Wisdom & Doing the Word',
      refs: [['james', 1]],
      focusPrompt: 'Ask God for wisdom in faith and choose one concrete way to be a doer of the Word.',
    },
    {
      title: 'Spiritual Gifts & the Way of Love',
      refs: [
        ['1-corinthians', 12],
        ['1-corinthians', 13],
      ],
      focusPrompt: 'Honor every member of the body and pursue Christlike charity above every gift.',
    },
    {
      title: 'Liberty & the Fruit of the Spirit',
      refs: [['galatians', 5]],
      focusPrompt: 'Walk in the Spirit and invite Him to cultivate His ninefold fruit in your life.',
    },
  ];

  return blueprint.map((item, idx) => ({
    day: idx + 1,
    title: item.title,
    chapters: item.refs.map(([slug, ch]) => makeChapterRef(slug, ch)),
    focusPrompt: item.focusPrompt,
  }));
}

const GOSPELS_ACTS_SLUGS = ['matthew', 'mark', 'luke', 'john', 'acts'];

const PAULS_EPISTLES_SLUGS = [
  'romans',
  '1-corinthians',
  '2-corinthians',
  'galatians',
  'ephesians',
  'philippians',
  'colossians',
  '1-thessalonians',
  '2-thessalonians',
  '1-timothy',
  '2-timothy',
  'titus',
  'philemon',
];

const ALL_66_BOOK_SLUGS = BIBLE_BOOKS.map((b) => b.slug);

export const CURATED_READING_PLANS: ReadingPlanDefinition[] = [
  {
    id: 'gospels-acts-90',
    title: 'Gospels & Acts in 90 Days',
    subtitle: 'Walk through the life, ministry, death, resurrection, and Spirit-empowered church of Christ.',
    category: 'Gospels',
    durationDays: 90,
    estMinutesPerDay: 8,
    recommendedMood: 'gospels-levantine',
    days: distributeChaptersAcrossDays(
      collectChaptersForSlugs(GOSPELS_ACTS_SLUGS),
      90,
      (_day, chs) =>
        `Behold Christ in ${formatDayChaptersLabel(chs)}—note His words, compassion, and authority.`,
    ),
  },
  {
    id: 'psalms-proverbs-30',
    title: '30-Day Psalms & Proverbs',
    subtitle: 'Five Psalms of worship and one chapter of Proverbs daily to anchor prayer and wisdom.',
    category: 'Devotional',
    durationDays: 30,
    estMinutesPerDay: 10,
    recommendedMood: 'psalms-harp',
    days: buildPsalmsProverbs30Days(),
  },
  {
    id: 'apostolic-foundations-14',
    title: '14-Day Apostolic Foundations',
    subtitle: 'Two focused weeks in Romans, Ephesians, John 14–17, Hebrews, James, 1 Corinthians & Galatians.',
    category: 'Foundations',
    durationDays: 14,
    estMinutesPerDay: 7,
    recommendedMood: 'epistles-piano',
    days: buildApostolicFoundations14Days(),
  },
  {
    id: 'pauls-epistles-21',
    title: 'Paul’s Epistles in 21 Days',
    subtitle: 'All 13 Pauline letters from Romans to Philemon—87 chapters of doctrine, grace, and church life.',
    category: 'Epistles',
    durationDays: 21,
    estMinutesPerDay: 11,
    recommendedMood: 'epistles-piano',
    days: distributeChaptersAcrossDays(
      collectChaptersForSlugs(PAULS_EPISTLES_SLUGS),
      21,
      (_day, chs) =>
        `Trace Paul’s apostolic burden in ${formatDayChaptersLabel(chs)} and apply one command today.`,
    ),
  },
  {
    id: 'chronological-365',
    title: 'Full Bible in 365 Days',
    subtitle: 'Read all 66 books and 1,189 chapters of the KJV Scripture in one steady year.',
    category: 'Full Scripture',
    durationDays: 365,
    estMinutesPerDay: 14,
    recommendedMood: 'sanctuary-strings',
    days: distributeChaptersAcrossDays(
      collectChaptersForSlugs(ALL_66_BOOK_SLUGS),
      365,
      (_day, chs) =>
        `Trace God’s redemptive covenant through ${formatDayChaptersLabel(chs)}.`,
    ),
  },
];

export const CURATED_MEMORY_PACKS: {
  id: string;
  title: string;
  subtitle: string;
  verses: Omit<MemoryVerseCard, 'stage' | 'masteredCount' | 'nextReviewIso' | 'addedAt'>[];
}[] = [
  {
    id: 'identity-in-christ',
    title: 'Identity in Christ',
    subtitle: 'Anchor your heart in grace, righteousness, and new creation life.',
    verses: [
      {
        id: 'ephesians-2:8-9',
        ref: 'Ephesians 2:8-9',
        bookSlug: 'ephesians',
        chapter: 2,
        verseStart: 8,
        verseEnd: 9,
        pack: 'Identity in Christ',
        text: 'For by grace are ye saved through faith; and that not of yourselves: it is the gift of God: Not of works, lest any man should boast.',
      },
      {
        id: '2-corinthians-5:17',
        ref: '2 Corinthians 5:17',
        bookSlug: '2-corinthians',
        chapter: 5,
        verseStart: 17,
        pack: 'Identity in Christ',
        text: 'Therefore if any man be in Christ, he is a new creature: old things are passed away; behold, all things are become new.',
      },
      {
        id: 'galatians-2:20',
        ref: 'Galatians 2:20',
        bookSlug: 'galatians',
        chapter: 2,
        verseStart: 20,
        pack: 'Identity in Christ',
        text: 'I am crucified with Christ: nevertheless I live; yet not I, but Christ liveth in me: and the life which I now live in the flesh I live by the faith of the Son of God, who loved me, and gave himself for me.',
      },
      {
        id: 'romans-8:1-2',
        ref: 'Romans 8:1-2',
        bookSlug: 'romans',
        chapter: 8,
        verseStart: 1,
        verseEnd: 2,
        pack: 'Identity in Christ',
        text: 'There is therefore now no condemnation to them which are in Christ Jesus, who walk not after the flesh, but after the Spirit. For the law of the Spirit of life in Christ Jesus hath made me free from the law of sin and death.',
      },
    ],
  },
  {
    id: 'prayer-intercession',
    title: 'Prayer & Intercession',
    subtitle: 'Scriptures that fuel consecrated living, peace, and bold intercession.',
    verses: [
      {
        id: 'romans-12:1-2',
        ref: 'Romans 12:1-2',
        bookSlug: 'romans',
        chapter: 12,
        verseStart: 1,
        verseEnd: 2,
        pack: 'Prayer & Intercession',
        text: 'I beseech you therefore, brethren, by the mercies of God, that ye present your bodies a living sacrifice, holy, acceptable unto God, which is your reasonable service. And be not conformed to this world: but be ye transformed by the renewing of your mind, that ye may prove what is that good, and acceptable, and perfect, will of God.',
      },
      {
        id: 'philippians-4:6-7',
        ref: 'Philippians 4:6-7',
        bookSlug: 'philippians',
        chapter: 4,
        verseStart: 6,
        verseEnd: 7,
        pack: 'Prayer & Intercession',
        text: 'Be careful for nothing; but in every thing by prayer and supplication with thanksgiving let your requests be made known unto God. And the peace of God, which passeth all understanding, shall keep your hearts and minds through Christ Jesus.',
      },
      {
        id: 'jeremiah-33:3',
        ref: 'Jeremiah 33:3',
        bookSlug: 'jeremiah',
        chapter: 33,
        verseStart: 3,
        pack: 'Prayer & Intercession',
        text: 'Call unto me, and I will answer thee, and shew thee great and mighty things, which thou knowest not.',
      },
      {
        id: '1-john-5:14-15',
        ref: '1 John 5:14-15',
        bookSlug: '1-john',
        chapter: 5,
        verseStart: 14,
        verseEnd: 15,
        pack: 'Prayer & Intercession',
        text: 'And this is the confidence that we have in him, that, if we ask any thing according to his will, he heareth us: And if we know that he hear us, whatsoever we ask, we know that we have the petitions that we desired of him.',
      },
    ],
  },
  {
    id: 'hearing-god',
    title: 'Hearing God',
    subtitle: 'Cultivate quiet attentiveness to the Shepherd’s voice and guidance.',
    verses: [
      {
        id: 'john-10:27',
        ref: 'John 10:27',
        bookSlug: 'john',
        chapter: 10,
        verseStart: 27,
        pack: 'Hearing God',
        text: 'My sheep hear my voice, and I know them, and they follow me:',
      },
      {
        id: 'psalms-23:1-3',
        ref: 'Psalms 23:1-3',
        bookSlug: 'psalms',
        chapter: 23,
        verseStart: 1,
        verseEnd: 3,
        pack: 'Hearing God',
        text: 'The LORD is my shepherd; I shall not want. He maketh me to lie down in green pastures: he leadeth me beside the still waters. He restoreth my soul: he leadeth me in the paths of righteousness for his name’s sake.',
      },
      {
        id: 'proverbs-3:5-6',
        ref: 'Proverbs 3:5-6',
        bookSlug: 'proverbs',
        chapter: 3,
        verseStart: 5,
        verseEnd: 6,
        pack: 'Hearing God',
        text: 'Trust in the LORD with all thine heart; and lean not unto thine own understanding. In all thy ways acknowledge him, and he shall direct thy paths.',
      },
      {
        id: 'isaiah-40:31',
        ref: 'Isaiah 40:31',
        bookSlug: 'isaiah',
        chapter: 40,
        verseStart: 31,
        pack: 'Hearing God',
        text: 'But they that wait upon the LORD shall renew their strength; they shall mount up with wings as eagles; they shall run, and not be weary; and they shall walk, and not faint.',
      },
    ],
  },
  {
    id: 'spiritual-warfare',
    title: 'Spiritual Warfare',
    subtitle: 'Stand firm in truth, spiritual weapons, and the victory of Christ.',
    verses: [
      {
        id: '2-corinthians-10:4-5',
        ref: '2 Corinthians 10:4-5',
        bookSlug: '2-corinthians',
        chapter: 10,
        verseStart: 4,
        verseEnd: 5,
        pack: 'Spiritual Warfare',
        text: '(For the weapons of our warfare are not carnal, but mighty through God to the pulling down of strong holds;) Casting down imaginations, and every high thing that exalteth itself against the knowledge of God, and bringing into captivity every thought to the obedience of Christ;',
      },
      {
        id: 'ephesians-6:10-11',
        ref: 'Ephesians 6:10-11',
        bookSlug: 'ephesians',
        chapter: 6,
        verseStart: 10,
        verseEnd: 11,
        pack: 'Spiritual Warfare',
        text: 'Finally, my brethren, be strong in the Lord, and in the power of his might. Put on the whole armour of God, that ye may be able to stand against the wiles of the devil.',
      },
      {
        id: 'james-4:7',
        ref: 'James 4:7',
        bookSlug: 'james',
        chapter: 4,
        verseStart: 7,
        pack: 'Spiritual Warfare',
        text: 'Submit yourselves therefore to God. Resist the devil, and he will flee from you.',
      },
      {
        id: 'romans-8:37',
        ref: 'Romans 8:37',
        bookSlug: 'romans',
        chapter: 8,
        verseStart: 37,
        pack: 'Spiritual Warfare',
        text: 'Nay, in all these things we are more than conquerors through him that loved us.',
      },
    ],
  },
];

function inferMoodForBooks(bookSlugs: string[]): AudioScoreMood {
  if (bookSlugs.some((s) => s === 'psalms' || s === 'proverbs' || s === 'song-of-solomon')) {
    return 'psalms-harp';
  }
  if (bookSlugs.some((s) => ['matthew', 'mark', 'luke', 'john', 'acts'].includes(s))) {
    return 'gospels-levantine';
  }
  if (bookSlugs.some((s) => ['isaiah', 'jeremiah', 'ezekiel', 'daniel', 'revelation'].includes(s))) {
    return 'prophecy-cinematic';
  }
  if (bookSlugs.some((s) => PAULS_EPISTLES_SLUGS.includes(s))) {
    return 'epistles-piano';
  }
  return 'sanctuary-strings';
}

export function buildCustomReadingPlan(
  bookSlugs: string[],
  durationDays: number,
  title?: string,
): ReadingPlanDefinition {
  const validSlugs = bookSlugs.filter((slug, idx, arr) => BOOK_BY_SLUG.has(slug) && arr.indexOf(slug) === idx);
  const effectiveSlugs = validSlugs.length > 0 ? validSlugs : ['john'];
  const allChapters = collectChaptersForSlugs(effectiveSlugs);
  const safeDuration = Math.max(1, Math.min(allChapters.length, Math.floor(durationDays || 14)));
  const days = distributeChaptersAcrossDays(
    allChapters,
    safeDuration,
    (_day, chs) => `Read ${formatDayChaptersLabel(chs)} prayerfully and record one key insight.`,
  );

  const bookNames = effectiveSlugs
    .map((s) => BOOK_BY_SLUG.get(s)?.name)
    .filter((n): n is string => Boolean(n));
  const autoTitle =
    bookNames.length <= 2
      ? `${bookNames.join(' & ')} in ${safeDuration} Days`
      : `${bookNames[0]} + ${bookNames.length - 1} Books (${safeDuration} Days)`;
  const avgChapters = allChapters.length / safeDuration;
  const estMinutesPerDay = Math.max(4, Math.round(avgChapters * 4));

  return {
    id: `custom-${Date.now().toString(36)}`,
    title: title?.trim() || autoTitle,
    subtitle: `${allChapters.length} chapter${allChapters.length === 1 ? '' : 's'} across ${bookNames.length} book${bookNames.length === 1 ? '' : 's'} · custom schedule.`,
    category: 'Custom',
    durationDays: days.length,
    estMinutesPerDay,
    recommendedMood: inferMoodForBooks(effectiveSlugs),
    days,
    isCustom: true,
  };
}

export function getReadingPlanById(
  planId: string,
  customPlan?: ReadingPlanDefinition | null,
): ReadingPlanDefinition | null {
  if (customPlan && customPlan.id === planId) {
    return customPlan;
  }
  return CURATED_READING_PLANS.find((p) => p.id === planId) ?? null;
}

export function getNextIncompletePlanDay(
  plan: ReadingPlanDefinition,
  completedDays: number[],
): ReadingPlanDay {
  const doneSet = new Set(completedDays);
  const next = plan.days.find((d) => !doneSet.has(d.day));
  return next ?? plan.days[plan.days.length - 1];
}

export function getPrayerPromptsForVerse(
  ref: string,
  text: string,
): { title: string; prompt: string }[] {
  const cleanRef = ref.trim() || 'this Scripture';
  const snippet = text.trim();
  const excerpt = snippet.length > 96 ? `${snippet.slice(0, 93).trimEnd()}…` : snippet;
  const quotedLine = excerpt ? ` (“${excerpt}”)` : '';

  return [
    {
      title: 'Adoration & Truth',
      prompt: `Thank and adore the Lord for what ${cleanRef}${quotedLine} reveals about His character, faithfulness, and kingdom.`,
    },
    {
      title: 'Surrender & Alignment',
      prompt: `Invite the Holy Spirit to search your heart in light of ${cleanRef}. Yield any fear, distraction, or self-reliance to His truth.`,
    },
    {
      title: 'Intercession & Obedience',
      prompt: `Pray ${cleanRef} over your family, church, and city—then ask God for one faithful step of obedience to walk out today.`,
    },
  ];
}
