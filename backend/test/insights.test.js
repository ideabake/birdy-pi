/**
 * Movers rule and "today against usual" on synthetic data:
 * - Steady: 3 a day for 70 days → never a mover.
 * - Surge: 1 a day for 8 weeks, then 10 a day for the last 14 days → mover up (7 → 70 a week).
 * - Quiet: 20 a day, then nothing for the last 14 days → mover down.
 * - Small: under 10 a week either side → ignored.
 * Today: 5 detections before the cutoff time against 3 a day before then on the prior 14 days.
 */

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { rmSync } from 'node:fs';
import { setupFixtures } from './fixtures.js';
import { localDate, addDays } from '../utils/localDate.js';

const today = localDate();
const fx = setupFixtures();
const db = new Database(fx.birdsPath);
const ins = db.prepare('INSERT INTO detections (Date, Time, Sci_Name, Com_Name, Confidence) VALUES (?, ?, ?, ?, ?)');
db.transaction(() => {
  for (let k = 1; k <= 70; k++) {
    const d = addDays(today, -k);
    const recent = k <= 14;
    for (let i = 0; i < 3; i++) ins.run(d, `06:0${i}:00`, 'Prunella modularis', 'Dunnock', 0.9);
    for (let i = 0; i < (recent ? 10 : 1); i++) ins.run(d, `07:${String(i).padStart(2, '0')}:00`, 'Turdus iliacus', 'Redwing', 0.9);
    if (!recent) for (let i = 0; i < 20; i++) ins.run(d, `08:${String(i).padStart(2, '0')}:00`, 'Columba palumbus', 'Common Wood-Pigeon', 0.9);
    if (k % 10 === 0) ins.run(d, '09:00:00', 'Cuculus canorus', 'Common Cuckoo', 0.9);
  }
  for (let i = 0; i < 5; i++) ins.run(today, `00:0${i}:30`, 'Prunella modularis', 'Dunnock', 0.9);
})();
db.close();

const { refreshDerived } = await import('../services/derived.js');
const { computeInsights } = await import('../services/insights.js');
const { computeToday } = await import('../services/today.js');
refreshDerived({ full: true });
after(() => rmSync(fx.dir, { recursive: true, force: true }));

test('movers: surge up, silence down, steady and small species left out', () => {
  const r = computeInsights(today);
  const up = r.movers.up.map((m) => m.commonName);
  const down = r.movers.down.map((m) => m.commonName);
  assert.deepEqual(up, ['Redwing']);
  assert.deepEqual(down, ['Common Wood-Pigeon']);
  assert.equal(r.movers.up[0].base, 7);
  assert.equal(r.movers.up[0].recent, 70);
  assert.ok(Math.abs(r.movers.up[0].log2 - Math.log2(71 / 8)) < 1e-9);
  assert.equal(r.movers.steady, 1); // Dunnock: inside its own 8-week range
});

test('weekly tile compares the last 7 complete days with the week before and the 8-week median', () => {
  const r = computeInsights(today);
  assert.equal(r.end, addDays(today, -1));
  assert.equal(r.tiles.week.value, 7 * (3 + 10));
  assert.equal(r.tiles.week.lastWeek, 7 * (3 + 10) + 1); // the day-10 Cuckoo record falls in that week
  assert.equal(r.tiles.week.norm, 7 * (3 + 1 + 20) + 1); // plus one Cuckoo record every 10 days
});

test('today so far is compared at the same clock time on the previous 14 days', () => {
  const t = computeToday(today, new Date(`${today}T00:30:00Z`)); // 00:30 GMT / 01:30 BST
  assert.equal(t.soFar.detections, 5);
  assert.equal(t.soFar.usualDetections, 0);           // nothing before ~01:00 on prior days
  assert.equal(t.soFar.baselineDays, 14);
  assert.equal(t.hours[23].today, null);              // future hours are blank, not zero
  assert.equal(t.hours[6].median, 3);                 // Dunnock's 06:00 slot on prior days
  assert.equal(t.top[0].commonName, 'Dunnock');
});
