import { formatRelativeTime, type RelativeTimeStrings } from '../relative-time';

const zh: RelativeTimeStrings = {
  justNow: '刚刚',
  minutesAgo: count => `${count} 分钟前`,
  hoursAgo: count => `${count} 小时前`,
  yesterdayAt: clock => `昨天 ${clock}`,
  monthDay: (month, day) => `${month}月${day}日`,
};

const en: RelativeTimeStrings = {
  justNow: 'Just now',
  minutesAgo: count => `${count} min ago`,
  hoursAgo: count => `${count} hr ago`,
  yesterdayAt: clock => `Yesterday ${clock}`,
  monthDay: (month, day) => `${month}/${day}`,
};

/** Local wall-clock time, so day boundaries hold in any test time zone. */
const local = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m - 1, d, h, min).getTime();

const NOW = local(2026, 12, 8, 10, 30);

describe('formatRelativeTime', () => {
  it('reads under a minute (and clock skew) as just now', () => {
    expect(formatRelativeTime(NOW, NOW, zh)).toBe('刚刚');
    expect(formatRelativeTime(NOW - 59_000, NOW, zh)).toBe('刚刚');
    expect(formatRelativeTime(NOW + 30_000, NOW, zh)).toBe('刚刚');
  });

  it('counts whole minutes, then whole hours today', () => {
    expect(formatRelativeTime(NOW - 60_000, NOW, zh)).toBe('1 分钟前');
    expect(formatRelativeTime(local(2026, 12, 8, 9, 45), NOW, zh)).toBe('45 分钟前');
    expect(formatRelativeTime(local(2026, 12, 8, 9, 30), NOW, zh)).toBe('1 小时前');
    expect(formatRelativeTime(local(2026, 12, 8, 0, 30), NOW, zh)).toBe('10 小时前');
  });

  it('switches to yesterday by calendar day, not by 24 hours', () => {
    expect(formatRelativeTime(local(2026, 12, 7, 23, 59), NOW, zh)).toBe('昨天 23:59');
    expect(formatRelativeTime(local(2026, 12, 7, 8, 5), NOW, zh)).toBe('昨天 08:05');
    // Minutes and hours win while they are still small, even across
    // midnight; the calendar label takes over once they stop being useful.
    const justAfterMidnight = local(2026, 12, 8, 0, 5);
    expect(formatRelativeTime(local(2026, 12, 7, 23, 55), justAfterMidnight, zh)).toBe('10 分钟前');
    expect(formatRelativeTime(local(2026, 12, 7, 22, 30), justAfterMidnight, zh)).toBe(
      '昨天 22:30',
    );
  });

  it('falls back to month and day for anything older', () => {
    expect(formatRelativeTime(local(2026, 12, 6, 12), NOW, zh)).toBe('12月6日');
    expect(formatRelativeTime(local(2026, 1, 2, 12), NOW, zh)).toBe('1月2日');
  });

  it('returns null for unknown times', () => {
    expect(formatRelativeTime(null, NOW, zh)).toBeNull();
    expect(formatRelativeTime(0, NOW, zh)).toBeNull();
    expect(formatRelativeTime(Number.NaN, NOW, zh)).toBeNull();
  });

  it('uses the caller locale strings', () => {
    expect(formatRelativeTime(NOW - 5 * 60_000, NOW, en)).toBe('5 min ago');
    expect(formatRelativeTime(local(2026, 12, 7, 21, 3), NOW, en)).toBe('Yesterday 21:03');
    expect(formatRelativeTime(local(2026, 11, 18, 9), NOW, en)).toBe('11/18');
  });
});
