/**
 * Clip keeper on a fixture birds.db and a fake mirror: best three per species and month,
 * replacements only after the new clip is in, clips survive the mirror deleting them.
 */

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { mkdirSync, writeFileSync, rmSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setupFixtures } from './fixtures.js';

const fx = setupFixtures();
const mirror = join(fx.dir, 'By_Date');
const archive = join(fx.dir, 'clips');
const db = new Database(fx.birdsPath);
const ins = db.prepare('INSERT INTO detections (Date, Time, Sci_Name, Com_Name, Confidence, File_Name) VALUES (?, ?, ?, ?, ?, ?)');

function clip(date, time, com, sci, conf, { onDisk = true } = {}) {
  const folder = com.replace(/ /g, '_');
  const name = `${folder}-${Math.round(conf * 100)}-${date}-birdnet-${time}.mp3`;
  ins.run(date, time, sci, com, conf, name);
  if (onDisk) {
    mkdirSync(join(mirror, date, folder), { recursive: true });
    writeFileSync(join(mirror, date, folder, name), `audio ${name}`);
  }
  return { name, path: join(mirror, date, folder, name), folder };
}

const robin = [
  clip('2026-11-02', '07:00:00', 'European Robin', 'Erithacus rubecula', 0.95),
  clip('2026-11-03', '07:00:00', 'European Robin', 'Erithacus rubecula', 0.91),
  clip('2026-11-04', '07:00:00', 'European Robin', 'Erithacus rubecula', 0.88),
  clip('2026-11-05', '07:00:00', 'European Robin', 'Erithacus rubecula', 0.70),
];
clip('2026-11-01', '06:00:00', 'European Robin', 'Erithacus rubecula', 0.99, { onDisk: false }); // purged already
const wren = clip('2026-11-02', '08:00:00', 'Eurasian Wren', 'Troglodytes troglodytes', 0.6);
clip('2026-10-31', '08:00:00', 'Eurasian Wren', 'Troglodytes troglodytes', 0.99); // other month

const { archiveMonth, archiveClips, archivedClips, clipArchiveHealth } = await import('../services/clipArchive.js');
const opts = { audioBase: mirror, archiveDir: archive };
after(() => { db.close(); rmSync(fx.dir, { recursive: true, force: true }); });

const files = (folder) => (existsSync(join(archive, '2026-11', folder)) ? readdirSync(join(archive, '2026-11', folder)).sort() : []);

test('keeps the three best surviving clips per species, and every species', () => {
  const s = archiveMonth('2026-11', opts);
  assert.deepEqual(files(robin[0].folder), [robin[0].name, robin[1].name, robin[2].name].sort());
  assert.deepEqual(files(wren.folder), [wren.name]);
  assert.equal(s.lost, 1, 'the purged 0.99 Robin is reported, not invented');
  const m = JSON.parse(readFileSync(join(archive, '2026-11', 'manifest.json'), 'utf8'));
  assert.equal(m.species['Erithacus rubecula'][0].confidence, 0.95);
});

test('archived clips outlive the mirror', () => {
  rmSync(robin[0].path);
  archiveMonth('2026-11', opts);
  assert.ok(files(robin[0].folder).includes(robin[0].name));
  const r = archivedClips('2026-11', opts).find((x) => x.scientificName === 'Erithacus rubecula');
  assert.equal(r.clips.length, 3);
  assert.ok(r.clips.every((c) => existsSync(c.filePath)));
});

test('a better clip arriving later replaces the weakest, nothing else', () => {
  const better = clip('2026-11-20', '09:00:00', 'European Robin', 'Erithacus rubecula', 0.93);
  const s = archiveMonth('2026-11', opts);
  assert.deepEqual(files(robin[0].folder), [robin[0].name, better.name, robin[1].name].sort());
  assert.equal(s.copied, 1);
  assert.equal(s.removed, 1);
});

test('dry run changes nothing; nightly run covers mirror months and records status', () => {
  const before = files(robin[0].folder);
  clip('2026-11-21', '09:00:00', 'European Robin', 'Erithacus rubecula', 0.97);
  archiveMonth('2026-11', { ...opts, dryRun: true });
  assert.deepEqual(files(robin[0].folder), before);

  const r = archiveClips(opts);
  assert.deepEqual(r.months.map((m) => m.month), ['2026-10', '2026-11']);
  assert.ok(existsSync(join(archive, '2026-10', wren.folder)));
  const h = clipArchiveHealth(opts);
  assert.equal(h.stale, false);
  assert.ok(h.lastOkAt);
});

test('a missing mirror is an error in status, not a crash, and keeps the last good time', () => {
  const okAt = clipArchiveHealth(opts).lastOkAt;
  const r = archiveClips({ audioBase: join(fx.dir, 'nowhere'), archiveDir: archive });
  assert.match(r.error, /not found/);
  const h = clipArchiveHealth(opts);
  assert.equal(h.lastOkAt, okAt);
  assert.match(h.error, /not found/);
});
