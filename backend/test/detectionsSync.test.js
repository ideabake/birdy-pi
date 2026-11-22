/**
 * Birdy's copy of BirdNET-Pi's detections: appending, a reused rowid, deleted and relabelled
 * rows, and a source that is locked by a writer.
 */

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { syncNew, reconcile } from '../services/detectionsSync.js';

const dir = mkdtempSync(join(tmpdir(), 'birdy-sync-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const source = join(dir, 'birds.db');
const target = join(dir, 'copy', 'detections.db');

const src = new Database(source);
src.exec(`CREATE TABLE detections (
  Date DATE, Time TIME, Sci_Name VARCHAR(100) NOT NULL, Com_Name VARCHAR(100) NOT NULL, Confidence FLOAT,
  Lat FLOAT, Lon FLOAT, Cutoff FLOAT, Week INT, Sens FLOAT, Overlap FLOAT, File_Name VARCHAR(100) NOT NULL)`);
const add = (date, time, com = 'European Robin', sci = 'Erithacus rubecula') =>
  src.prepare('INSERT INTO detections VALUES (?, ?, ?, ?, 0.9, 51.5, -0.1, 0.7, 1, 1.25, 0, ?)')
    .run(date, time, sci, com, `${com.replace(/ /g, '_')}-90-${date}-birdnet-${time}.mp3`);
const copyRows = () => {
  const db = new Database(target, { readonly: true });
  const rows = db.prepare('SELECT rowid, Date, Time, Com_Name FROM detections ORDER BY rowid').all();
  db.close();
  return rows;
};
const TODAY = '2026-11-20';
const now = () => undefined; // no pause between chunks in tests

test('first copy takes everything, in chunks, and later runs only the new rows', async () => {
  src.transaction(() => { for (let i = 0; i < 12000; i++) add('2026-11-01', `06:${String(i % 60).padStart(2, '0')}:00`); })();
  const first = await syncNew({ source, target, pause: now });
  assert.deepEqual(first, { added: 12000, total: 12000 });
  assert.ok(existsSync(join(dir, 'copy', 'last_ok')));

  add('2026-11-19', '07:00:00');
  add('2026-11-19', '07:01:00', 'Eurasian Wren', 'Troglodytes troglodytes');
  assert.deepEqual(await syncNew({ source, target, pause: now }), { added: 2, total: 12002 });
  assert.deepEqual(await syncNew({ source, target, pause: now }), { added: 0, total: 12002 });
  assert.equal(copyRows().at(-1).Com_Name, 'Eurasian Wren');
});

test('a deleted last row whose rowid is reused is replaced, not kept', async () => {
  src.prepare('DELETE FROM detections WHERE rowid = (SELECT MAX(rowid) FROM detections)').run();
  add('2026-11-19', '08:00:00', 'Dunnock', 'Prunella modularis');
  const r = await syncNew({ source, target, pause: now });
  assert.equal(r.total, 12002);
  assert.equal(copyRows().at(-1).Com_Name, 'Dunnock');
});

test('reconcile picks up deleted and relabelled detections, recent and old', async () => {
  src.prepare("DELETE FROM detections WHERE Date = '2026-11-19' AND Time = '07:00:00'").run();       // recent delete
  src.prepare("UPDATE detections SET Com_Name = 'Hedge Sparrow' WHERE Com_Name = 'Dunnock'").run();   // recent relabel
  add('2026-01-05', '09:00:00');
  await syncNew({ source, target, pause: now });
  src.prepare("DELETE FROM detections WHERE Date = '2026-01-05'").run();                              // old delete
  const changed = await reconcile({ source, target, today: TODAY, pause: now });
  assert.deepEqual(changed, ['2026-01-05', '2026-11-19']);
  const rows = copyRows();
  assert.equal(rows.length, src.prepare('SELECT COUNT(*) AS n FROM detections').get().n);
  assert.equal(rows.filter((r) => r.Date === '2026-11-19').map((r) => r.Com_Name).join(), 'Hedge Sparrow');
  assert.deepEqual(await reconcile({ source, target, today: TODAY, pause: now }), []);
});

test('the source is never written to and stays writable while we read', async () => {
  const before = src.prepare('SELECT COUNT(*) AS n FROM detections').get().n;
  const run = syncNew({ source, target });
  add('2026-11-20', '05:00:00'); // BirdNET-Pi writing mid-sync must not fail
  await run;
  assert.equal(src.prepare('SELECT COUNT(*) AS n FROM detections').get().n, before + 1);
  await syncNew({ source, target, pause: now });
  assert.equal(copyRows().length, before + 1);
});
