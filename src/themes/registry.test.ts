import { expect, it } from 'vitest';
import { classic, resolveTheme, type Theme } from './registry';

const winter: Theme = { ...classic, id: 'winter', season: { from: '12-15', to: '01-14' } };
const autumn: Theme = { ...classic, id: 'autumn', season: { from: '10-20', to: '11-02' } };
const available = [classic, winter, autumn];

it.each([
  [12, 14, classic], [12, 15, winter], [12, 31, winter],
  [1, 1, winter], [1, 14, winter], [1, 15, classic],
  [10, 19, classic], [10, 20, autumn], [11, 2, autumn], [11, 3, classic],
] as const)('selects the local season on %i/%i', (month, day, expected) => {
  expect(resolveTheme('auto', new Date(2026, month - 1, day), available)).toBe(expected);
});

it('honours a manual choice in and out of season', () => {
  const holiday = new Date(2026, 11, 25);
  expect(resolveTheme('classic', holiday, available)).toBe(classic);
  expect(resolveTheme('autumn', holiday, available)).toBe(autumn);
  expect(resolveTheme('missing', holiday, available)).toBe(classic);
});

it('loads the New Year theme automatically over the holidays only', () => {
  expect(resolveTheme('auto', new Date(2026, 11, 15)).id).toBe('new-year');
  expect(resolveTheme('auto', new Date(2027, 0, 14)).id).toBe('new-year');
  expect(resolveTheme('auto', new Date(2027, 0, 15)).id).not.toBe('new-year');
  expect(resolveTheme('new-year', new Date(2027, 6, 1)).id).toBe('new-year');
});
