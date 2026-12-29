/**
 * Compact relative time for list rows: 刚刚, N 分钟前, N 小时前,
 * 昨天 HH:mm, then M月D日. Pure with an injected clock and caller-supplied
 * locale strings, so day boundaries and both locales are unit-tested.
 */

export interface RelativeTimeStrings {
  justNow: string;
  minutesAgo: (count: number) => string;
  hoursAgo: (count: number) => string;
  /** e.g. 昨天 21:03 / Yesterday 21:03 — receives the padded HH:mm clock. */
  yesterdayAt: (clock: string) => string;
  /** e.g. 12月18日 / Dec 18 — receives 1-based month and day of month. */
  monthDay: (month: number, day: number) => string;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

function startOfLocalDay(ms: number): number {
  const day = new Date(ms);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

function clockOf(at: number): string {
  const date = new Date(at);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * The row label for a last-active time, or null when the time is unknown
 * (the row then shows no time at all). A time slightly in the future —
 * server clock skew — reads as just now rather than a negative age.
 */
export function formatRelativeTime(
  at: number | null,
  now: number,
  strings: RelativeTimeStrings,
): string | null {
  if (at === null || !Number.isFinite(at) || at <= 0) {
    return null;
  }
  const age = now - at;
  if (age < MINUTE_MS) {
    return strings.justNow;
  }
  if (age < HOUR_MS) {
    return strings.minutesAgo(Math.floor(age / MINUTE_MS));
  }
  const daysBack = Math.round((startOfLocalDay(now) - startOfLocalDay(at)) / 86_400_000);
  if (daysBack <= 0) {
    return strings.hoursAgo(Math.floor(age / HOUR_MS));
  }
  if (daysBack === 1) {
    return strings.yesterdayAt(clockOf(at));
  }
  const date = new Date(at);
  return strings.monthDay(date.getMonth() + 1, date.getDate());
}
