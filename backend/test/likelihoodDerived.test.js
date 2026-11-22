/**
 * The likelihood filter in the derived tables: a held-back species-day stays in species_day_all
 * but is left out of species_day (the view), species_hour and day_summary, and of the filter
 * helpers; your verdict rescores every day, past ones included. No eBird history is stored in
 * the fixture, so only config/ukStatus.json holds anything back (Black Woodpecker: not British).
 */

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { rmSync } from 'node:fs';
import { setupFixtures } from './fixtures.js';
import { localDate, addDays } from '../utils/localDate.js';

const today = localDate();
const past = addDays(today, -5);
const fx = setupFixtures({ detectionDates: [past] }); // 3 Robins at 06:00-08:00
const db = new Database(fx.birdsPath);
const ins = db.prepare('INSERT INTO detections (Date, Time, Sci_Name, Com_Name, Confidence) VALUES (?, ?, ?, ?, ?)');
ins.run(past, '06:30:00', 'Dryocopus martius', 'Black Woodpecker', 0.95);
ins.run(past, '06:31:00', 'Dryocopus martius', 'Black Woodpecker', 0.92);
db.close();

const { refreshDerived } = await import('../services/derived.js');
const { getAppDatabase } = await import('../services/appDb.js');
const { setOverride } = await import('../services/likelihood.js');
const { addSighting, deleteSighting } = await import('../services/sightings.js');
const { isShownOn, filterDetections, filterSpeciesSummary, isSpeciesPlausible } = await import('../services/speciesFilter.js');
after(() => rmSync(fx.dir, { recursive: true, force: true }));

const app = () => getAppDatabase();

test('a species not on the British list is held back from every derived table', () => {
  const r = refreshDerived({ full: true });
  assert.equal(r.held, 1);
  const row = app().prepare('SELECT shown, likelihood, why FROM species_day_all WHERE date = ? AND sci_name = ?').get(past, 'Dryocopus martius');
  assert.equal(row.shown, 0);
  assert.equal(row.likelihood, 2);
  assert.match(JSON.parse(row.why).reason, /Not on the British list/);
  assert.equal(app().prepare("SELECT COUNT(*) n FROM species_day WHERE sci_name = 'Dryocopus martius'").get().n, 0);
  assert.equal(app().prepare("SELECT COUNT(*) n FROM species_hour WHERE sci_name = 'Dryocopus martius'").get().n, 0);
  assert.deepEqual(app().prepare('SELECT n, species FROM day_summary WHERE date = ?').get(past), { n: 3, species: 1 });
  // The Robin is untouched and carries a score
  const robin = app().prepare("SELECT shown, likelihood FROM species_day_all WHERE sci_name = 'Erithacus rubecula'").get();
  assert.equal(robin.shown, 1);
  assert.ok(robin.likelihood >= 30);
});

test('the filter helpers agree with the table', () => {
  assert.equal(isShownOn('Dryocopus martius', past), false);
  assert.equal(isShownOn('Erithacus rubecula', past), true);
  assert.equal(isShownOn('Pica pica', today), true, 'a species-day not built yet counts as shown');
  assert.equal(isSpeciesPlausible('Dryocopus martius'), false, 'held back on every day');
  const rows = [
    { scientificName: 'Dryocopus martius', date: past },
    { scientificName: 'Erithacus rubecula', date: past },
  ];
  const kept = filterDetections(rows);
  assert.deepEqual(kept.map((d) => d.scientificName), ['Erithacus rubecula']);
  assert.equal(kept[0].likelihoodBand, 'possible');
  assert.equal(filterSpeciesSummary(rows, past).length, 1);
});

test('accepting a species shows it on past days; clearing the verdict holds it again', () => {
  setOverride('Dryocopus martius', 'Black Woodpecker', 'accept');
  const r = refreshDerived();
  assert.equal(r.full, true, 'a verdict rescores every day');
  assert.equal(r.held, 0);
  assert.deepEqual(app().prepare('SELECT n, species FROM day_summary WHERE date = ?').get(past), { n: 5, species: 2 });
  assert.equal(isShownOn('Dryocopus martius', past), true);

  setOverride('Dryocopus martius', null, 'clear');
  refreshDerived();
  assert.equal(isShownOn('Dryocopus martius', past), false);
  assert.deepEqual(app().prepare('SELECT n, species FROM day_summary WHERE date = ?').get(past), { n: 3, species: 1 });
});

test('a sighting shows a held-back species on that day only; removing it holds it again', () => {
  refreshDerived();
  assert.equal(isShownOn('Dryocopus martius', past), false);
  const s = addSighting({ scientificName: 'Dryocopus martius', commonName: 'Black Woodpecker', spotters: ['kit'], date: past, time: '06:30' });
  const r = refreshDerived();
  assert.equal(r.full, true, 'a sighting rescores every day');
  assert.equal(isShownOn('Dryocopus martius', past), true);
  const why = JSON.parse(app().prepare('SELECT why FROM species_day_all WHERE date = ? AND sci_name = ?').get(past, 'Dryocopus martius').why);
  assert.equal(why.reason, 'You saw it that day');
  assert.equal(isSpeciesPlausible('Dryocopus martius'), true);

  deleteSighting(s.id);
  refreshDerived();
  assert.equal(isShownOn('Dryocopus martius', past), false);
});
