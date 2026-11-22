import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localDate, localTime, localDateOffset, addDays, localYearMonth } from '../utils/localDate.js';

test('localDate gives the London calendar date, not the UTC one', () => {
  const cases = [
    ['2026-07-01T23:30:00Z', '2026-07-02'], // BST: already tomorrow in London
    ['2026-01-01T00:30:00Z', '2026-01-01'], // GMT: same as UTC
    ['2025-12-31T23:30:00Z', '2025-12-31'],
    ['2026-03-28T23:59:00Z', '2026-03-28'], // night before clocks go forward
    ['2026-03-29T00:30:00Z', '2026-03-29'], // clocks go forward at 01:00 UTC
    ['2026-03-29T23:30:00Z', '2026-03-30'],
    ['2026-10-24T23:30:00Z', '2026-10-25'], // still BST
    ['2026-10-25T00:30:00Z', '2026-10-25'], // 01:30 BST, before clocks go back
    ['2026-10-25T23:30:00Z', '2026-10-25'], // GMT again
  ];
  for (const [iso, want] of cases) assert.equal(localDate(new Date(iso)), want, iso);
});

test('localTime gives London wall-clock time', () => {
  assert.equal(localTime(new Date('2026-07-01T23:30:05Z')), '00:30:05');
  assert.equal(localTime(new Date('2026-01-01T00:30:05Z')), '00:30:05');
  assert.equal(localTime(new Date('2026-10-25T00:30:00Z')), '01:30:00');
  assert.equal(localTime(new Date('2026-10-25T01:30:00Z')), '01:30:00'); // the repeated hour
});

test('localDateOffset(-1) is yesterday in London, across clock changes', () => {
  // The old weather job ran at 00:05 BST and stored the day before yesterday
  assert.equal(localDateOffset(-1, new Date('2026-07-02T00:05:00+01:00')), '2026-07-01');
  assert.equal(localDateOffset(-1, new Date('2026-03-30T00:10:00+01:00')), '2026-03-29');
  assert.equal(localDateOffset(-1, new Date('2026-10-26T00:10:00Z')), '2026-10-25');
  assert.equal(localDateOffset(-1, new Date('2026-01-01T00:05:00Z')), '2025-12-31');
});

test('addDays does plain calendar arithmetic', () => {
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-10-25', 1), '2026-10-26');
});

test('localYearMonth follows the London calendar', () => {
  assert.deepEqual(localYearMonth(new Date('2026-06-30T23:30:00Z')), { year: 2026, month: 7 });
  assert.deepEqual(localYearMonth(new Date('2026-12-31T23:30:00Z')), { year: 2026, month: 12 });
});
