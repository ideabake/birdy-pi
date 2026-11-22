/**
 * Garden facts on a fixture birds.db: exact numbers, no misidentified one-off species, supporting
 * lines only when the garden's status agrees, and facts skipped when their data isn't there.
 * Phenology is passed in by hand (it needs a year of data to classify species); counts come from
 * the real derived tables built from the fixture detections.
 */

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { rmSync } from 'node:fs';
import { setupFixtures } from './fixtures.js';
import { localDate, addDays } from '../utils/localDate.js';

const fx = setupFixtures();
const end = addDays(localDate(), -1);
const start = addDays(end, -39);           // 40 complete days
const db = new Database(fx.birdsPath);
const ins = db.prepare('INSERT INTO detections (Date, Time, Sci_Name, Com_Name, Confidence) VALUES (?, ?, ?, ?, ?)');
db.transaction(() => {
  for (let k = 0; k < 40; k++) {
    const d = addDays(start, k);
    for (let i = 0; i < 10; i++) ins.run(d, `07:${String(i).padStart(2, '0')}:00`, 'Prunella modularis', 'Dunnock', 0.9);
    if (k % 2 === 0) for (let i = 0; i < 3; i++) ins.run(d, `01:0${i}:00`, 'Gallinula chloropus', 'Eurasian Moorhen', 0.9);
    if (k >= 5 && k <= 20) for (let i = 0; i < 4; i++) ins.run(d, `09:0${i}:00`, 'Apus apus', 'Common Swift', 0.9);
  }
  // Two more night callers, so the night fact has its 3 species
  for (let i = 0; i < 3; i++) ins.run(start, `03:0${i}:00`, 'Prunella modularis', 'Dunnock', 0.9);
  for (let i = 0; i < 3; i++) ins.run(addDays(start, 6), `02:0${i}:00`, 'Apus apus', 'Common Swift', 0.9);
  // A misidentification: lots of detections, one day, in the night too
  for (let i = 0; i < 500; i++) ins.run(addDays(start, 10), `02:${String(i % 60).padStart(2, '0')}:00`, 'Larus marinus', 'Great Black-backed Gull', 0.8);
})();
db.close();

const { refreshDerived } = await import('../services/derived.js');
const { buildGardenFacts, plural, times } = await import('../services/gardenFacts.js');
refreshDerived({ full: true });
after(() => rmSync(fx.dir, { recursive: true, force: true }));

const spell = (a, b) => ({ arrival: a, departure: b });
const pheno = (over = {}) => ({
  range: { start, end },
  species: [
    { scientificName: 'Prunella modularis', commonName: 'Dunnock', status: 'resident', detections: 403, spells: [spell(start, end)], mainSeasons: [] },
    { scientificName: 'Gallinula chloropus', commonName: 'Eurasian Moorhen', status: over.moorhen ?? 'resident', detections: 60, spells: [spell(start, end)], mainSeasons: [] },
    { scientificName: 'Apus apus', commonName: 'Common Swift', status: 'summer_visitor', detections: 67, spells: [spell(addDays(start, 5), addDays(start, over.swiftEnd ?? 20))], mainSeasons: [] },
    { scientificName: 'Erithacus rubecula', commonName: 'European Robin', status: 'resident', detections: 0, spells: [spell(addDays(end, -3), end)], mainSeasons: [] },
    { scientificName: 'Larus marinus', commonName: 'Great Black-backed Gull', status: 'occasional', detections: 500, spells: [], mainSeasons: [] },
  ],
});
const all = (r) => [...r.shown, ...r.more];
const fact = (r, id) => all(r).find((f) => f.id === id);

test('the loudest regular and every-day facts have exact numbers', () => {
  const r = buildGardenFacts({ end, pheno: pheno() });
  const loud = fact(r, 'loudest');
  assert.equal(loud.headline, 'Dunnocks are heard about 10 times a day');
  assert.match(loud.detail, /^403 times in all, on every one of the 40 days/);
  assert.match(fact(r, 'every-day').headline, /^Dunnocks have been heard every single day$/);
  assert.match(fact(r, 'scale').headline, /^1,030 bird calls, 3 kinds of bird$/); // 403 + 60 + 67 + 500 calls; the gull was heard on 1 day
});

test('a misidentified one-day species never leads a fact', () => {
  const r = buildGardenFacts({ end, pheno: pheno() });
  const text = all(r).map((f) => `${f.headline} ${f.detail}`).join('\n');
  assert.ok(!/Gull/.test(text), text);
  assert.equal(fact(r, 'varied-day').headline, '3 different birds in one day');
});

test('a summer stay counts days inclusively; support only when the status agrees', () => {
  const r = buildGardenFacts({ end, pheno: pheno() });
  const swift = fact(r, 'summer-stay');
  assert.equal(swift.headline, 'Swifts stayed for just 16 days');
  assert.match(swift.detail, /calling 67 times in between/);
  assert.match(swift.support, /Africa/);
  const night = fact(r, 'night');
  assert.equal(night.headline, '3 kinds of bird call in the middle of the night');
  assert.match(night.detail, /Moorhens are the night owls here, with 60 night-time calls/);
  assert.match(night.support, /night/);
  const irregular = buildGardenFacts({ end, pheno: pheno({ moorhen: 'irregular' }) });
  assert.ok(all(irregular).every((f) => !/calling through the night/.test(f.support ?? '')));
});

test('a stay that has not ended is not called short', () => {
  const r = buildGardenFacts({ end, pheno: pheno({ swiftEnd: 37 }) });
  assert.equal(fact(r, 'summer-stay'), undefined);
});

test('one fact per kind, at most six shown, a fresh fact last', () => {
  const r = buildGardenFacts({
    end, pheno: pheno(),
    justArrived: [
      { scientificName: 'Gallinula chloropus', commonName: 'Eurasian Moorhen', status: 'resident', date: addDays(end, -3) }, // already in the night fact
      { scientificName: 'Erithacus rubecula', commonName: 'European Robin', status: 'resident', date: addDays(end, -3) },
    ],
  });
  const kinds = all(r).map((f) => f.kind);
  assert.equal(new Set(kinds).size, kinds.length);
  assert.ok(r.shown.length <= 6);
  assert.equal(r.shown.at(-1).kind, 'fresh');
  assert.equal(r.shown.at(-1).headline, 'New this fortnight: Robins', 'skips a species another fact already features');
  assert.ok(r.shown.every((f) => f.score === undefined), 'internal score is not sent');
});

test('no data, no facts', () => {
  assert.deepEqual(buildGardenFacts({ end: '2000-01-01', pheno: { range: {}, species: [] } }), { shown: [], more: [] });
});

test('names and multipliers read naturally', () => {
  assert.equal(plural('European Goldfinch'), 'Goldfinches');
  assert.equal(plural('Greylag Goose'), 'Greylag Geese');
  assert.equal(plural('Eurasian Blue Tit'), 'Blue Tits');
  assert.equal(times(15.02), '15 times');
  assert.equal(times(2.01), 'twice');
  assert.equal(times(3.44), '3.4 times');
});
