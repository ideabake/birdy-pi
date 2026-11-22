/**
 * Derived tables: totals always agree with the raw detections table, an incremental refresh
 * picks up new rows for today, and the dawn-chorus rule behaves as documented.
 */

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { rmSync } from 'node:fs';
import { setupFixtures } from './fixtures.js';
import { localDate, addDays } from '../utils/localDate.js';

const today = localDate();
const past = [addDays(today, -10), addDays(today, -9), addDays(today, -3)];
const fx = setupFixtures({ detectionDates: past });
const { refreshDerived, chorusOnset, weekStart } = await import('../services/derived.js');
const { getAppDatabase } = await import('../services/appDb.js');
after(() => rmSync(fx.dir, { recursive: true, force: true }));

function addDetections(rows) {
  const db = new Database(fx.birdsPath);
  const ins = db.prepare('INSERT INTO detections (Date, Time, Sci_Name, Com_Name, Confidence) VALUES (?, ?, ?, ?, ?)');
  for (const r of rows) ins.run(...r);
  db.close();
}

function assertTotalsMatchRaw() {
  const birds = new Database(fx.birdsPath, { readonly: true });
  const raw = birds.prepare('SELECT COUNT(*) AS n, SUM(Confidence >= 0.75) AS nc FROM detections').get();
  const perDay = birds.prepare('SELECT Date AS date, COUNT(*) AS n FROM detections GROUP BY Date ORDER BY Date').all();
  birds.close();
  const app = getAppDatabase();
  assert.deepEqual(app.prepare('SELECT SUM(n) AS n, SUM(n_conf) AS nc FROM species_day').get(), raw);
  assert.equal(app.prepare('SELECT SUM(n) AS n FROM species_hour').get().n, raw.n);
  assert.deepEqual(app.prepare('SELECT date, n FROM day_summary ORDER BY date').all(), perDay);
}

test('a full build matches the raw table', () => {
  addDetections([[past[0], '05:00:00', 'Turdus merula', 'Eurasian Blackbird', 0.71]]); // below MIN_CONF
  const r = refreshDerived({ full: true });
  assert.equal(r.full, true);
  assertTotalsMatchRaw();
});

test('an incremental refresh picks up new detections for today and stays in step', () => {
  addDetections([
    [today, '04:00:00', 'Turdus merula', 'Eurasian Blackbird', 0.9],
    [today, '04:03:00', 'Turdus merula', 'Eurasian Blackbird', 0.9],
    [today, '13:00:00', 'Pica pica', 'Eurasian Magpie', 0.8],
  ]);
  const r = refreshDerived();
  assert.equal(r.full, false);
  assert.ok(r.from >= addDays(today, -1), `rebuilt only recent days, from ${r.from}`);
  assertTotalsMatchRaw();
  const blackbird = getAppDatabase().prepare('SELECT n, n_conf FROM species_day WHERE date = ? AND sci_name = ?').get(today, 'Turdus merula');
  assert.deepEqual(blackbird, { n: 2, n_conf: 2 });
});

test('dawn chorus onset is the first 15-minute window with 5 detections', () => {
  const m = (min, com = 'Robin') => ({ min, com, sci: 'x' });
  assert.equal(chorusOnset([m(200), m(300), m(301), m(302), m(303)]), null);
  assert.equal(chorusOnset([m(200), m(300), m(301), m(302), m(303), m(310, 'Wren')]).min, 300);
  assert.equal(chorusOnset([m(240, 'Blackbird'), m(241), m(250), m(254), m(255)]).com, 'Blackbird');
});

test('weekStart is the Monday on or before the date', () => {
  assert.equal(weekStart('2026-11-16'), '2026-11-16'); // Monday
  assert.equal(weekStart('2026-11-22'), '2026-11-16'); // Sunday
  assert.equal(weekStart('2026-01-01'), '2025-12-29');
});
