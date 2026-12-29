import {
  countThreadActivity,
  filterFlatThreads,
  flattenThreads,
  parseThreadTime,
  sectionFlatThreads,
  sectionThreads,
  threadActivityTime,
  threadSection,
} from '../drawer-threads';

/** Local wall-clock time, so day boundaries hold in any test time zone. */
const local = (y: number, m: number, d: number, h = 0, min = 0, s = 0, ms = 0) =>
  new Date(y, m - 1, d, h, min, s, ms).getTime();

// Mid-morning on a Tuesday.
const NOW = local(2026, 12, 8, 10, 30);

describe('threadSection', () => {
  it('puts anything since local midnight in Today', () => {
    expect(threadSection(local(2026, 12, 8, 0, 0, 0, 0), NOW)).toBe('today');
    expect(threadSection(NOW, NOW)).toBe('today');
  });

  it('switches to Yesterday one millisecond before midnight', () => {
    expect(threadSection(local(2026, 12, 7, 23, 59, 59, 999), NOW)).toBe('yesterday');
    expect(threadSection(local(2026, 12, 7, 0, 0), NOW)).toBe('yesterday');
  });

  it('counts calendar days, not 24-hour spans', () => {
    // Five minutes after midnight, a message from five minutes before it is
    // already yesterday even though less than a day has passed.
    const justAfterMidnight = local(2026, 12, 8, 0, 5);
    expect(threadSection(local(2026, 12, 7, 23, 55), justAfterMidnight)).toBe('yesterday');
  });

  it('covers two to seven days back with Previous 7 days', () => {
    expect(threadSection(local(2026, 12, 6, 23, 59), NOW)).toBe('previous7Days');
    expect(threadSection(local(2026, 12, 1, 0, 0), NOW)).toBe('previous7Days');
    expect(threadSection(local(2026, 11, 30, 23, 59, 59, 999), NOW)).toBe('earlier');
  });

  it('crosses month and year boundaries', () => {
    const newYear = local(2027, 1, 1, 9);
    expect(threadSection(local(2026, 12, 31, 22), newYear)).toBe('yesterday');
    expect(threadSection(local(2026, 12, 26, 12), newYear)).toBe('previous7Days');
    expect(threadSection(local(2026, 12, 24, 12), newYear)).toBe('earlier');
  });

  it('treats unknown times as Earlier and future times as Today', () => {
    expect(threadSection(null, NOW)).toBe('earlier');
    expect(threadSection(0, NOW)).toBe('earlier');
    expect(threadSection(Number.NaN, NOW)).toBe('earlier');
    expect(threadSection(local(2026, 12, 9, 8), NOW)).toBe('today');
  });
});

describe('parseThreadTime', () => {
  it('reads integer epoch seconds, the shape stock Octop sends', () => {
    expect(parseThreadTime(1_796_700_600)).toBe(1_796_700_600_000);
    expect(parseThreadTime(1_796_700_600.5)).toBe(1_796_700_600_500);
  });

  it('keeps epoch milliseconds as they are', () => {
    expect(parseThreadTime(1_796_700_600_000)).toBe(1_796_700_600_000);
  });

  it('reads numeric strings like numbers', () => {
    expect(parseThreadTime('1796700600')).toBe(1_796_700_600_000);
    expect(parseThreadTime(' 1796700600000 ')).toBe(1_796_700_600_000);
  });

  it('parses ISO timestamps', () => {
    expect(parseThreadTime('2026-12-08T02:30:00Z')).toBe(Date.UTC(2026, 11, 8, 2, 30));
  });

  it('treats zero, negative, missing and bad values as unknown', () => {
    expect(parseThreadTime(0)).toBeNull();
    expect(parseThreadTime(-5)).toBeNull();
    expect(parseThreadTime('0')).toBeNull();
    expect(parseThreadTime(Number.NaN)).toBeNull();
    expect(parseThreadTime(Number.POSITIVE_INFINITY)).toBeNull();
    expect(parseThreadTime(null)).toBeNull();
    expect(parseThreadTime(undefined)).toBeNull();
    expect(parseThreadTime('')).toBeNull();
    expect(parseThreadTime('not a date')).toBeNull();
  });
});

describe('threadActivityTime', () => {
  const seconds = (ms: number) => Math.floor(ms / 1000);

  it('prefers last_active', () => {
    const at = local(2026, 12, 8, 9);
    expect(
      threadActivityTime({ last_active: seconds(at), created_at: seconds(local(2026, 12, 1)) }),
    ).toBe(at);
  });

  it('falls back to created_at for a thread with no activity yet', () => {
    const created = local(2026, 12, 8, 10);
    expect(threadActivityTime({ last_active: 0, created_at: seconds(created) })).toBe(created);
    expect(threadActivityTime({ last_active: null, created_at: seconds(created) })).toBe(created);
  });

  it('returns null when neither time is usable', () => {
    expect(threadActivityTime({ last_active: 0, created_at: 0 })).toBeNull();
    expect(threadActivityTime({ last_active: null, created_at: null })).toBeNull();
  });

  it('sections server rows by local day instead of filing them all under Earlier', () => {
    const rows = [
      { id: 'new', last_active: 0, created_at: seconds(local(2026, 12, 8, 10, 29)) },
      { id: 'today', last_active: seconds(local(2026, 12, 8, 8)), created_at: 1 },
      { id: 'yesterday', last_active: seconds(local(2026, 12, 7, 20)), created_at: 1 },
      { id: 'old', last_active: seconds(local(2026, 10, 2)), created_at: 1 },
    ].map(row => ({ id: row.id, pinned: false, lastActive: threadActivityTime(row) }));
    expect(
      sectionThreads(rows, NOW).map(({ section, items }) => [section, items.map(r => r.id)]),
    ).toEqual([
      ['today', ['new', 'today']],
      ['yesterday', ['yesterday']],
      ['earlier', ['old']],
    ]);
  });
});

describe('sectionThreads', () => {
  const thread = (id: string, lastActive: number | null, pinned = false) => ({
    id,
    lastActive,
    pinned,
  });

  it('groups in display order, keeps input order and drops empty sections', () => {
    const items = [
      thread('pinned-old', local(2026, 10, 1), true),
      thread('today-a', local(2026, 12, 8, 9)),
      thread('today-b', local(2026, 12, 8, 1)),
      thread('old', local(2026, 11, 1)),
      thread('yesterday', local(2026, 12, 7, 18)),
      thread('unknown', null),
    ];
    expect(
      sectionThreads(items, NOW).map(({ section, items: rows }) => [section, rows.map(r => r.id)]),
    ).toEqual([
      ['pinned', ['pinned-old']],
      ['today', ['today-a', 'today-b']],
      ['yesterday', ['yesterday']],
      ['earlier', ['old', 'unknown']],
    ]);
  });

  it('returns no sections for an empty list', () => {
    expect(sectionThreads([], NOW)).toEqual([]);
  });
});

describe('flattenThreads', () => {
  const thread = (
    threadId: string,
    lastActive: number | null,
    extra: { pinned?: boolean; activity?: string; title?: string } = {},
  ) => ({
    threadId,
    title: extra.title ?? threadId,
    pinned: extra.pinned ?? false,
    lastActive,
    activity: extra.activity ?? 'idle',
  });
  const groups = [
    {
      agentId: 'writer',
      name: 'Writer',
      items: [thread('w-old', local(2026, 12, 7, 9)), thread('w-new', local(2026, 12, 8, 9))],
    },
    {
      agentId: 'coder',
      name: '代码助手',
      items: [thread('c-mid', local(2026, 12, 8, 8)), thread('c-none', null)],
    },
  ];

  it('merges every expert into one list, newest first, unknown times last', () => {
    expect(flattenThreads(groups).map(e => e.thread.threadId)).toEqual([
      'w-new',
      'c-mid',
      'w-old',
      'c-none',
    ]);
  });

  it('breaks time ties on the composite key, not group order', () => {
    const at = local(2026, 12, 8, 9);
    const tied = [
      { agentId: 'zeta', name: 'Z', items: [thread('a', at)] },
      { agentId: 'alpha', name: 'A', items: [thread('z', at), thread('b', at)] },
    ];
    expect(flattenThreads(tied).map(e => `${e.group.agentId}/${e.thread.threadId}`)).toEqual([
      'alpha/b',
      'alpha/z',
      'zeta/a',
    ]);
    expect(flattenThreads([...tied].reverse()).map(e => e.thread.threadId)).toEqual([
      'b',
      'z',
      'a',
    ]);
  });

  it('lists a duplicated conversation once', () => {
    const dup = [
      { agentId: 'a', name: 'A', items: [thread('t1', 1000), thread('t1', 1000)] },
      { agentId: 'b', name: 'B', items: [thread('t1', 2000)] },
    ];
    expect(flattenThreads(dup)).toHaveLength(2);
  });

  it('sections the flat list with pinned only under Pinned', () => {
    const flat = flattenThreads([
      {
        agentId: 'a',
        name: 'A',
        items: [
          thread('pinned-today', local(2026, 12, 8, 9), { pinned: true }),
          thread('pinned-old', local(2026, 10, 1), { pinned: true }),
          thread('today', local(2026, 12, 8, 8)),
          thread('yesterday', local(2026, 12, 7, 8)),
        ],
      },
    ]);
    expect(
      sectionFlatThreads(flat, NOW).map(({ section, items }) => [
        section,
        items.map(e => e.thread.threadId),
      ]),
    ).toEqual([
      ['pinned', ['pinned-today', 'pinned-old']],
      ['today', ['today']],
      ['yesterday', ['yesterday']],
    ]);
  });

  it('counts live activity for the filter chips', () => {
    const flat = flattenThreads([
      {
        agentId: 'a',
        name: 'A',
        items: [
          thread('r1', 1, { activity: 'replying' }),
          thread('r2', 2, { activity: 'replying' }),
          thread('n1', 3, { activity: 'needsAnswer' }),
          thread('i1', 4),
        ],
      },
    ]);
    expect(countThreadActivity(flat)).toEqual({ replying: 2, needsAnswer: 1 });
  });
});

describe('filterFlatThreads', () => {
  const flat = flattenThreads([
    {
      agentId: 'coder',
      name: '代码助手',
      items: [
        {
          threadId: 'c1',
          title: '修复登录闪退',
          pinned: false,
          lastActive: local(2026, 12, 8, 9),
          activity: 'replying',
        },
        {
          threadId: 'c2',
          title: '',
          pinned: false,
          lastActive: local(2026, 12, 8, 8),
          activity: 'idle',
        },
      ],
    },
    {
      agentId: 'writer',
      name: 'Writer',
      items: [
        {
          threadId: 'w1',
          title: '周报草稿',
          pinned: false,
          lastActive: local(2026, 12, 8, 7),
          activity: 'needsAnswer',
        },
      ],
    },
  ]);
  const ids = (rows: typeof flat) => rows.map(e => e.thread.threadId);

  it('returns everything for a blank query and the all filter', () => {
    expect(ids(filterFlatThreads(flat, '  ', '新对话'))).toEqual(['c1', 'c2', 'w1']);
  });

  it('matches titles and expert names, including pinyin', () => {
    expect(ids(filterFlatThreads(flat, '登录', '新对话'))).toEqual(['c1']);
    expect(ids(filterFlatThreads(flat, 'dm', '新对话'))).toEqual(['c1', 'c2']);
    expect(ids(filterFlatThreads(flat, 'daima', '新对话'))).toEqual(['c1', 'c2']);
    expect(ids(filterFlatThreads(flat, 'writer', '新对话'))).toEqual(['w1']);
    expect(ids(filterFlatThreads(flat, 'nothing', '新对话'))).toEqual([]);
  });

  it('matches untitled threads by the label shown for them', () => {
    expect(ids(filterFlatThreads(flat, '新对话', '新对话'))).toEqual(['c2']);
  });

  it('narrows by live state and combines with search', () => {
    expect(ids(filterFlatThreads(flat, '', '新对话', 'replying'))).toEqual(['c1']);
    expect(ids(filterFlatThreads(flat, '', '新对话', 'needsAnswer'))).toEqual(['w1']);
    expect(ids(filterFlatThreads(flat, 'dm', '新对话', 'needsAnswer'))).toEqual([]);
  });
});
