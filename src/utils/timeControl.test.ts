import { describe, it, expect } from 'vitest';
import { formatMatchClock, formatTimeControl, formatTimeControlShort, timeControlCategory } from './timeControl';
import { I18N } from '../i18n';

const MIN = 60_000;

describe('timeControl', () => {
  it('formats the short form, including correspondence and untimed', () => {
    expect(formatTimeControlShort(5 * MIN, 5000)).toBe('5+5');
    expect(formatTimeControlShort(15 * MIN, 0)).toBe('15+0');
    expect(formatTimeControlShort(7 * 24 * 60 * MIN, -1)).toBe('7d');
    expect(formatTimeControlShort(null, null)).toBe('∞');
    // BIGINT columns can arrive as strings from node-postgres
    expect(formatTimeControlShort('300000' as unknown as number, '5000' as unknown as number)).toBe('5+5');
  });

  it('categorizes the presets', () => {
    expect(timeControlCategory(5 * MIN, 5000)).toBe('blitz');
    expect(timeControlCategory(15 * MIN, 0)).toBe('rapid');
    expect(timeControlCategory(30 * MIN, 0)).toBe('long');
    expect(timeControlCategory(7 * 24 * 60 * MIN, -1)).toBe('correspondence');
    expect(timeControlCategory(null, null)).toBeNull();
  });

  it('builds a localized label', () => {
    expect(formatTimeControl(I18N.ru, 5 * MIN, 5000)).toBe('Блиц 5+5');
    expect(formatTimeControl(I18N.en, null, null)).toBe(I18N.en.noTimeControl);
  });
});

it('formats long clocks, the last seconds and expired clocks', () => {
  const clock = (ms: number) => formatMatchClock(I18N.ru, ms, true);
  expect(clock(168 * 60 * MIN)).toBe('7 д');
  expect(clock(125 * 60 * MIN)).toBe('5 д 5 ч');
  expect(clock(61 * MIN)).toBe('1 ч 1 мин');
  expect(clock(10_000)).toBe('00:10');
  expect(clock(9999)).toBe('00:09.9');
  expect(clock(-1)).toBe('00:00.0');
  expect(formatMatchClock(I18N.en, 61 * MIN, false)).toBe('1:01:00');
});
