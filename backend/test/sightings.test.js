/**
 * Sightings (services/sightings.js, routes/sightings.js): the log of birds you saw yourselves.
 * The routes run on a throwaway express app against the fixture app.db.
 */

import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import express from 'express';
import { setupFixtures } from './fixtures.js';
import { localDate, addDays } from '../utils/localDate.js';

const today = localDate();
const past = addDays(today, -3);
const fx = setupFixtures({ detectionDates: [past] });

const { getSpotters, addSighting, listSightings, updateSighting, deleteSighting, sightedDays, sightedKey } = await import('../services/sightings.js');
const { default: router } = await import('../routes/sightings.js');

let server;
let base;
before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/sightings', router);
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/sightings`;
});
after(() => {
  server?.close();
  rmSync(fx.dir, { recursive: true, force: true });
});

const send = (method, path, body) => fetch(`${base}${path}`, {
  method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
});

test('the spotters come from spotters.json', () => {
  assert.deepEqual(getSpotters().map((s) => s.id), ['alex', 'sam', 'kit']);
});

test('add, list, update and delete in the service', () => {
  const keyBefore = sightedKey();
  const a = addSighting({ scientificName: 'Erithacus rubecula', commonName: 'Robin', spotters: ['alex'], date: past, time: '07:10' });
  const b = addSighting({ scientificName: 'Erithacus rubecula', commonName: 'Robin', spotters: ['sam', 'kit'] });
  assert.equal(b.date, today, 'date defaults to today (local)');
  assert.match(b.time, /^\d{2}:\d{2}$/);
  assert.notEqual(sightedKey(), keyBefore);

  const list = listSightings('Erithacus rubecula');
  assert.deepEqual(list.map((s) => s.id), [b.id, a.id], 'newest first');
  assert.deepEqual(list[0].spotters, ['sam', 'kit']);
  assert.ok(sightedDays().has(`${past}|Erithacus rubecula`));

  const u = updateSighting(a.id, { spotters: ['alex', 'kit'], note: 'On the feeder', count: 2 });
  assert.deepEqual(u.spotters, ['alex', 'kit']);
  assert.equal(u.note, 'On the feeder');
  assert.equal(u.count, 2);

  assert.equal(deleteSighting(a.id), true);
  assert.equal(deleteSighting(a.id), false);
  deleteSighting(b.id);
  assert.equal(listSightings('Erithacus rubecula').length, 0);
});

test('the routes validate and round-trip a sighting', async () => {
  assert.equal((await send('POST', '', { scientificName: 'Erithacus rubecula', spotters: ['grandad'] })).status, 400);
  assert.equal((await send('POST', '', { scientificName: 'Erithacus rubecula', spotters: [] })).status, 400);
  assert.equal((await send('POST', '', { scientificName: '../etc', spotters: ['alex'] })).status, 400);
  assert.equal((await send('POST', '', { scientificName: 'Erithacus rubecula', spotters: ['alex'], time: '25:00' })).status, 400);

  const res = await send('POST', '', { scientificName: 'Erithacus rubecula', commonName: 'Robin', spotters: ['alex'], date: past, time: '08:00' });
  assert.equal(res.status, 201);
  const { sighting } = await res.json();

  const patched = await (await send('PATCH', `/${sighting.id}`, { spotters: ['alex', 'kit'] })).json();
  assert.deepEqual(patched.sighting.spotters, ['alex', 'kit']);
  assert.equal(patched.rescored, null, 'same species-day: no rescore');
  assert.equal((await send('PATCH', `/${sighting.id}`, { count: 0 })).status, 400);
  assert.equal((await send('PATCH', '/999999', { note: 'x' })).status, 404);

  const got = await (await fetch(`${base}?species=Erithacus_rubecula`)).json();
  assert.equal(got.total, 1);
  assert.deepEqual(got.lastSeen, { date: past, time: '08:00' });

  assert.equal((await send('DELETE', `/${sighting.id}`)).status, 200);
  assert.equal((await send('DELETE', `/${sighting.id}`)).status, 404);
});

test('the league ranks by species, then sightings, and credits shared firsts', async () => {
  const { leagueOf } = await import('../services/sightings.js');
  const people = getSpotters();
  const s = (id, sci, date, spotters, time = '08:00') => ({ id, scientificName: sci, commonName: sci, date, time, spotters });
  const rows = [
    s(1, 'Erithacus rubecula', '2026-01-05', ['alex', 'kit']),
    s(2, 'Turdus merula', '2026-03-01', ['kit']),
    s(3, 'Erithacus rubecula', '2026-03-02', ['sam']),
    s(4, 'Pica pica', '2026-11-02', ['sam']),
  ];
  const all = leagueOf(rows, people);
  assert.deepEqual(all.totals, { sightings: 4, species: 3 });
  const by = Object.fromEntries(all.spotters.map((r) => [r.id, r]));
  assert.equal(all.spotters[0].id, 'kit');
  assert.deepEqual([by.kit.rank, by.sam.rank, by.alex.rank], [1, 2, 3], 'level on species and sightings, Kit has more firsts');
  assert.deepEqual([by.kit.firsts, by.alex.firsts, by.sam.firsts], [2, 1, 1], 'a shared first counts for both');
  assert.equal(by.sam.latest.scientificName, 'Pica pica');

  const nov = leagueOf(rows, people, { from: '2026-11-01' });
  assert.deepEqual(nov.totals, { sightings: 1, species: 1 });
  const novBy = Object.fromEntries(nov.spotters.map((r) => [r.id, r]));
  assert.equal(novBy.sam.firsts, 1);
  assert.equal(novBy.kit.sightings, 0, 'everyone is listed, with zeros');

  assert.equal((await fetch(`${base}/league?period=week`)).status, 400);
  const res = await (await fetch(`${base}/league?period=year`)).json();
  assert.equal(res.spotters.length, 3);
});
