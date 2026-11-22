/**
 * Garden vs the county: spell pairing and the arrival/departure differences
 * (services/countyCompare.js).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pairSpells, compareSpecies } from '../services/countyCompare.js';
import { dateRange } from '../services/phenology.js';

const range = { start: '2025-12-27', end: '2026-11-22' };
const sp = (arrival, departure) => ({ arrival, departure });

test('a summer visitor: positive = later in the garden', () => {
  const [p] = pairSpells([sp('2026-05-04', '2026-09-12')], [sp('2026-03-23', '2026-09-23')], range);
  assert.equal(p.arrivalDays, 42);
  assert.equal(p.departureDays, -11);
});

test('two garden passages inside one county season: arrival from the first, departure from the last', () => {
  const pairs = pairSpells([sp('2026-04-13', '2026-05-08'), sp('2026-08-03', '2026-08-26')], [sp('2026-03-23', '2026-09-26')], range);
  assert.deepEqual(pairs.map((p) => [p.arrivalDays, p.departureDays]), [[21, null], [null, -31]]);
});

test('edges of the data are not compared; a garden spell outside every county spell has no pair', () => {
  const pairs = pairSpells(
    [sp('2025-12-28', '2026-01-23'), sp('2026-02-01', '2026-02-10'), sp('2026-10-17', '2026-11-21')],
    [sp('2025-12-27', '2026-01-30'), sp('2026-10-17', '2026-11-22')],
    range,
  );
  assert.deepEqual(pairs.map((p) => [p.arrivalDays, p.departureDays]), [[null, -7], [null, null], [0, null]]);
  assert.equal(pairs[1].county, null);
});

test('relation follows the county status from the same phenology rule', () => {
  const dates = dateRange(range.start, range.end);
  const garden = { spells: [sp('2026-05-01', '2026-08-01')] };
  const every = dates.map(() => 1);
  assert.equal(compareSpecies(garden, dates, every, range).relation, 'yearRound');
  const none = dates.map(() => 0);
  none[100] = 1;
  const rare = compareSpecies(garden, dates, none, range);
  assert.equal(rare.relation, 'rare');
  assert.equal(rare.county.daysReported, 1);
  const summer = dates.map((d) => (d >= '2026-04-20' && d <= '2026-08-20' ? 1 : 0));
  const s = compareSpecies(garden, dates, summer, range);
  assert.equal(s.relation, 'seasonal');
  assert.deepEqual([s.pairs[0].arrivalDays, s.pairs[0].departureDays], [11, -19]);
});

test('a county "resident" with a long summer gap is seasonal, not all year (Wigeon)', () => {
  const dates = dateRange(range.start, range.end);
  const winter = dates.map((d) => (d <= '2026-05-19' || d >= '2026-08-11' ? 1 : 0));
  const r = compareSpecies({ spells: [sp('2025-12-29', '2026-01-06'), sp('2026-03-17', '2026-03-29')] }, dates, winter, range);
  assert.equal(r.county.status, 'resident');
  assert.equal(r.relation, 'seasonal');
  assert.deepEqual(r.pairs.map((p) => p.departureDays), [null, -51]);
});
