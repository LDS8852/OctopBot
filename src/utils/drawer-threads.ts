/**
 * Drawer task-list helpers: flattening the per-expert groups into one
 * time-ordered list, activity filtering, search and date sections. Pure,
 * so the drawer can refilter on every keystroke and the day boundaries are
 * tested with an injected clock.
 */

import { matchesTextQuery } from '@/utils/pinyin-search';

export type ThreadSection = 'pinned' | 'today' | 'yesterday' | 'previous7Days' | 'earlier';

/** Display order of the sections; empty ones are left out. */
export const THREAD_SECTION_ORDER: readonly ThreadSection[] = [
  'pinned',
  'today',
  'yesterday',
  'previous7Days',
  'earlier',
];

const DAY_MS = 86_400_000;

function startOfLocalDay(ms: number): number {
  const day = new Date(ms);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

/**
 * Date section of a conversation last active at `at` (epoch ms), counted in
 * local calendar days before `now`. Unknown times fall to Earlier; a time
 * past `now` (clock skew) counts as Today.
 */
export function threadSection(at: number | null, now: number): Exclude<ThreadSection, 'pinned'> {
  if (at === null || !Number.isFinite(at) || at <= 0) {
    return 'earlier';
  }
  // Rounded so a 23 or 25 hour day across a DST change still counts as one.
  const days = Math.round((startOfLocalDay(now) - startOfLocalDay(at)) / DAY_MS);
  if (days <= 0) {
    return 'today';
  }
  if (days === 1) {
    return 'yesterday';
  }
  if (days <= 7) {
    return 'previous7Days';
  }
  return 'earlier';
}

/**
 * Below this an epoch value is read as seconds, at or above it as
 * milliseconds. 1e12 ms is in 2001 and 1e12 s is tens of millennia away, so
 * no real timestamp is ambiguous.
 */
const EPOCH_MS_THRESHOLD = 1e12;

/**
 * Epoch ms of a server timestamp, or null when missing or unparsable. Stock
 * Octop sends integer epoch seconds; epoch milliseconds, numeric strings and
 * ISO strings are accepted too. Zero and negative values mean "never" (a
 * thread that has not had a turn yet reports `last_active: 0`) and are null.
 */
export function parseThreadTime(value: number | string | null | undefined): number | null {
  let ms: number;
  if (typeof value === 'number') {
    ms = value < EPOCH_MS_THRESHOLD ? value * 1000 : value;
  } else if (typeof value === 'string' && value.trim() !== '') {
    const text = value.trim();
    if (/^\d+(\.\d+)?$/.test(text)) {
      const n = Number(text);
      ms = n < EPOCH_MS_THRESHOLD ? n * 1000 : n;
    } else {
      ms = Date.parse(text);
    }
  } else {
    return null;
  }
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

/**
 * When a thread was last active, in epoch ms: `last_active`, or
 * `created_at` while the thread has no activity yet. Null when neither is
 * usable.
 */
export function threadActivityTime(thread: {
  last_active: number | string | null | undefined;
  created_at: number | string | null | undefined;
}): number | null {
  return parseThreadTime(thread.last_active) ?? parseThreadTime(thread.created_at);
}

interface SectionableThread {
  pinned: boolean;
  /** Epoch ms of the last activity, null when unknown. */
  lastActive: number | null;
}

/**
 * Splits a thread list into date sections in display order. Pinned threads
 * form their own section whatever their date; order inside a section is the
 * input order, so callers pass the flat list already sorted by lastActive
 * descending and every section — pinned included — reads newest first.
 */
export function sectionThreads<T extends SectionableThread>(
  items: readonly T[],
  now: number,
): { section: ThreadSection; items: T[] }[] {
  const buckets = new Map<ThreadSection, T[]>();
  for (const item of items) {
    const section = item.pinned ? 'pinned' : threadSection(item.lastActive, now);
    const bucket = buckets.get(section);
    if (bucket) {
      bucket.push(item);
    } else {
      buckets.set(section, [item]);
    }
  }
  return THREAD_SECTION_ORDER.flatMap(section => {
    const bucket = buckets.get(section);
    return bucket ? [{ section, items: bucket }] : [];
  });
}

/** Which live state the task list is narrowed to; `all` shows everything. */
export type DrawerActivityFilter = 'all' | 'replying' | 'needsAnswer';

interface FlatThreadLike {
  threadId: string;
  title: string;
  pinned: boolean;
  lastActive: number | null;
  activity: string;
}

interface ThreadGroupLike<T> {
  agentId: string;
  name: string;
  items: readonly T[];
}

/** One conversation with the expert group it belongs to, for the flat list. */
export interface FlatThread<G, T> {
  group: G;
  thread: T;
}

/**
 * Merges every expert's conversations into one list, most recently active
 * first; unknown times sink to the end. Ties break on the composite
 * agent+thread key, so the list does not shuffle between refreshes even
 * when the server returns groups in a different order. A conversation
 * listed twice under the same expert (a refresh racing itself) appears
 * once. Pinned conversations are not hoisted here — `sectionFlatThreads`
 * gives them their own first section, and this ordering is what sorts
 * them inside it.
 */
export function flattenThreads<G extends ThreadGroupLike<T>, T extends FlatThreadLike>(
  groups: readonly G[],
): FlatThread<G, T>[] {
  const seen = new Set<string>();
  const flat: FlatThread<G, T>[] = [];
  for (const group of groups) {
    for (const thread of group.items) {
      const key = `${group.agentId}\n${thread.threadId}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      flat.push({ group, thread });
    }
  }
  const keyOf = (entry: FlatThread<G, T>) => `${entry.group.agentId}\n${entry.thread.threadId}`;
  return flat.sort((a, b) => {
    const aTime = a.thread.lastActive;
    const bTime = b.thread.lastActive;
    if (aTime !== null && bTime !== null && aTime !== bTime) {
      return bTime - aTime;
    }
    if ((aTime === null) !== (bTime === null)) {
      return aTime === null ? 1 : -1;
    }
    return keyOf(a).localeCompare(keyOf(b));
  });
}

/**
 * Date sections for the flat list: pinned conversations only in the pinned
 * section (never repeated under their date), the rest by local calendar
 * day; empty sections are omitted and input order is kept inside each.
 */
export function sectionFlatThreads<G extends ThreadGroupLike<T>, T extends FlatThreadLike>(
  flat: readonly FlatThread<G, T>[],
  now: number,
): { section: ThreadSection; items: FlatThread<G, T>[] }[] {
  const buckets = new Map<ThreadSection, FlatThread<G, T>[]>();
  for (const entry of flat) {
    const section = entry.thread.pinned ? 'pinned' : threadSection(entry.thread.lastActive, now);
    const bucket = buckets.get(section);
    if (bucket) {
      bucket.push(entry);
    } else {
      buckets.set(section, [entry]);
    }
  }
  return THREAD_SECTION_ORDER.flatMap(section => {
    const bucket = buckets.get(section);
    return bucket ? [{ section, items: bucket }] : [];
  });
}

/** How many conversations are replying / waiting, for the filter chips. */
export function countThreadActivity(flat: readonly { thread: { activity: string } }[]): {
  replying: number;
  needsAnswer: number;
} {
  let replying = 0;
  let needsAnswer = 0;
  for (const { thread } of flat) {
    if (thread.activity === 'replying') {
      replying += 1;
    } else if (thread.activity === 'needsAnswer') {
      needsAnswer += 1;
    }
  }
  return { replying, needsAnswer };
}

/**
 * Narrows the flat list by live state and by a free-text query. The query
 * matches the conversation title and the expert name, including pinyin
 * (full and initials) and in-order fuzzy characters; untitled threads are
 * matched by `untitled` — the label the drawer shows for them. Order is
 * preserved, so results stay most-recent-first.
 */
export function filterFlatThreads<G extends ThreadGroupLike<T>, T extends FlatThreadLike>(
  flat: readonly FlatThread<G, T>[],
  query: string,
  untitled: string,
  activityFilter: DrawerActivityFilter = 'all',
): FlatThread<G, T>[] {
  const needle = query.trim();
  return flat.filter(({ group, thread }) => {
    if (activityFilter !== 'all' && thread.activity !== activityFilter) {
      return false;
    }
    if (!needle) {
      return true;
    }
    return (
      matchesTextQuery(thread.title || untitled, needle) || matchesTextQuery(group.name, needle)
    );
  });
}
