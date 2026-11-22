/**
 * Phenology definitions pinned to the six species checked by hand in docs/REVIEW.md, Part 2,
 * using their real daily counts (test/fixtures/known-species.json, mirror as of 2026-11-15).
 * If a threshold changes, these show exactly which agreed dates move.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyseSpecies, dateRange } from '../services/phenology.js';

const fx = JSON.parse(readFileSync(new URL('./fixtures/known-species.json', import.meta.url), 'utf8'));
const dates = dateRange(fx.start, fx.end);
const run = (sci, params) => {
  const s = fx.species[sci];
  return analyseSpecies(dates, s.all, s.conf, params);
};
const spells = (r) => r.spells.map((s) => [s.arrival, s.departure]);
const main = (r) => r.mainSeasons.map((s) => [s.start, s.end]);
const isolatedIn = (r, months) => r.isolatedRecords.filter((x) => months.includes(Number(x.date.slice(5, 7)))).length;

test('Common Swift: first record isolated; sustained 28 Apr to 14 Aug; main season 19 May to 1 Aug', () => {
  const r = run('Apus apus');
  assert.equal(r.status, 'summer_visitor');
  assert.equal(r.firstRecord, '2026-04-18');
  assert.deepEqual(r.isolatedRecords.map((x) => x.date), ['2026-04-18']);
  assert.deepEqual(spells(r), [['2026-04-28', '2026-08-14']]);
  assert.deepEqual(main(r), [['2026-05-19', '2026-08-01']]);
  assert.equal(r.peak.date, '2026-07-07');
  assert.ok(r.peak.sevenDayTotal / 7 > 1200, 'about 1,200 a day at peak');
});

test('Barn Swallow: 7 March is one of 10 isolated records; sustained from 4 May', () => {
  const r = run('Hirundo rustica');
  assert.equal(r.status, 'summer_visitor');
  assert.equal(r.firstRecord, '2026-03-07');
  assert.equal(r.isolatedRecords.length, 10);
  assert.equal(r.isolatedRecords[0].date, '2026-03-07');
  assert.deepEqual(spells(r), [['2026-05-04', '2026-09-12']]);
});

test('Redwing: winter tail to 4 May; low-level return 24 Aug; main return 10 Oct; peak 1 Nov', () => {
  const r = run('Turdus iliacus');
  assert.equal(r.status, 'winter_visitor');
  assert.deepEqual(spells(r), [['2025-12-27', '2026-05-04'], ['2026-08-24', '2026-11-15']]);
  assert.deepEqual(main(r), [['2025-12-27', '2026-03-14'], ['2026-10-10', '2026-11-15']]);
  assert.equal(r.peak.date, '2026-11-01');
});

test('Fieldfare: 28 Dec to 23 Jan, 19 to 28 Mar, back from 17 Oct; June records isolated', () => {
  const r = run('Turdus pilaris');
  assert.equal(r.status, 'winter_visitor');
  assert.deepEqual(spells(r), [['2025-12-28', '2026-01-23'], ['2026-03-19', '2026-03-28'], ['2026-10-17', '2026-11-15']]);
  assert.equal(isolatedIn(r, [6]), 4);
});

test('Chiffchaff: sustained 21 Jul to 4 Oct; winter records stay isolated; April burst is no spell', () => {
  const r = run('Phylloscopus collybita');
  assert.deepEqual(spells(r), [['2026-07-21', '2026-10-04']]);
  // "12 scattered records from December to February": 12 detections on 10 isolated days
  const winter = r.isolatedRecords.filter((x) => [12, 1, 2].includes(Number(x.date.slice(5, 7))));
  assert.equal(winter.length, 10);
  assert.equal(winter.reduce((t, x) => t + x.detections, 0), 12);
  assert.ok(!r.spells.some((s) => s.arrival.slice(5, 7) === '04'), 'no April spell');
  const augSep = fx.species['Phylloscopus collybita'].all
    .reduce((t, n, i) => t + (['08', '09'].includes(dates[i].slice(5, 7)) ? n : 0), 0);
  assert.ok(augSep / r.detections > 0.8, '82% of detections in August and September');
});

test('Cuckoo: occasional, listed not charted', () => {
  const r = run('Cuculus canorus');
  assert.equal(r.status, 'occasional');
  assert.equal(r.daysHeard, 4);
  assert.deepEqual(r.spells, []);
});

test('thresholds are parameters: a stricter MIN_DAYS never makes an arrival earlier', () => {
  const strict = run('Hirundo rustica', { MIN_DAYS: 5 });
  const loose = run('Hirundo rustica');
  assert.ok(strict.spells.length === 0 || strict.spells[0].arrival >= loose.spells[0].arrival);
});
