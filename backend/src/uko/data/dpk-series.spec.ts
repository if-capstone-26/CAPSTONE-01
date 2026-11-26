import { sameDayLastMonth, windowFor } from './dpk-series.js';
import { DailyValue } from './ml-csv.js';

/** Builds one value per day from start to end, increasing by 1 each day. */
function dailySeries(start: string, end: string): DailyValue[] {
  const days: DailyValue[] = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  for (let value = 1; cursor <= last; value++) {
    days.push({ date: cursor.toISOString().slice(0, 10), value });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

describe('windowFor', () => {
  const days = dailySeries('2025-01-01', '2026-10-31');
  const valueOn = (date: string) => days.find((d) => d.date === date)!.value;

  it('dtd shows only yesterday and today and compares with yesterday', () => {
    const window = windowFor('dtd', days);
    expect(window.days.map((d) => d.date)).toEqual([
      '2026-10-30',
      '2026-10-31',
    ]);
    expect(window.rangeLabel).toBe('30 Okt – 31 Okt');
    expect(window.baseline?.date).toBe('2026-10-30');
    expect(window.density).toBe('harian');
  });

  it('mtd shows the current month and compares with last month end', () => {
    const window = windowFor('mtd', days);
    expect(window.days[0].date).toBe('2026-10-01');
    expect(window.baseline?.date).toBe('2026-09-30');
  });

  it('mom shows every day from 31 days back and compares with the same date last month', () => {
    const window = windowFor('mom', days);
    expect(window.days).toHaveLength(32);
    expect(window.days[0].date).toBe('2026-09-30');
    expect(window.days.at(-1)?.date).toBe('2026-10-31');
    expect(window.baseline).toEqual({
      date: '2026-09-30',
      value: valueOn('2026-09-30'),
    });
    expect(window.rangeLabel).toBe('30 Sep – 31 Okt');
    expect(window.density).toBe('harian');
  });

  it('mom compares mid-month with the same day of the month before', () => {
    const window = windowFor('mom', dailySeries('2025-01-01', '2026-03-15'));
    expect(window.days[0].date).toBe('2026-02-12');
    expect(window.days).toHaveLength(32);
    expect(window.baseline?.date).toBe('2026-02-15');
  });

  it('sameDayLastMonth moves to the last day of a shorter month', () => {
    expect(sameDayLastMonth('2026-10-31')).toBe('2026-09-30');
    expect(sameDayLastMonth('2026-03-31')).toBe('2026-02-28');
    expect(sameDayLastMonth('2026-01-15')).toBe('2025-12-15');
  });

  it('ytd shows month ends of the year and compares with last year end', () => {
    const window = windowFor('ytd', days);
    expect(window.days[0].date).toBe('2026-01');
    expect(window.baseline?.date).toBe('2025-12-31');
  });

  it('yoy shows thirteen month ends and compares with the same month last year', () => {
    const window = windowFor('yoy', days);
    expect(window.days).toHaveLength(13);
    expect(window.days[0].date).toBe('2025-10');
    expect(window.baseline).toEqual({
      date: '2025-10',
      value: valueOn('2025-10-31'),
    });
    expect(window.rangeLabel).toBe('Okt 2025 – Okt 2026');
  });

  it('yoy has no baseline when a year of history is missing', () => {
    expect(
      windowFor('yoy', dailySeries('2026-03-01', '2026-10-31')).baseline,
    ).toBeUndefined();
  });
});
