/**
 * Birdy's own copy of BirdNET-Pi's detections.
 *
 * BirdNET-Pi writes birds.db with SQLite's default rollback journal and gives up on a detection
 * after three locked attempts, so nothing here may hold a read on the live file for long. Every
 * minute this opens it read-only, takes the rows added since last time (a few milliseconds) and
 * appends them to detections.db in Birdy's data folder. Every page and chart reads that copy
 * (BIRDNET_DB_PATH), never the live file.
 *
 * - Rows keep BirdNET-Pi's rowid, so "new" is rowid > the copy's highest. The last row is always
 *   re-read, in case BirdNET-Pi deleted it and reused the number.
 * - The nightly reconcile re-copies the last RECENT_DAYS days (deleted or relabelled detections)
 *   and, if the totals still differ, every day whose count differs.
 * - Birdy never writes to the source: it is opened read-only and only SELECTed.
 */

import Database from 'better-sqlite3';
import { closeSync, mkdirSync, openSync, utimesSync } from 'fs';
import { dirname, join } from 'path';
import { addDays, localDate } from '../utils/localDate.js';

const COLUMNS = ['Date', 'Time', 'Sci_Name', 'Com_Name', 'Confidence', 'Lat', 'Lon', 'Cutoff', 'Week', 'Sens', 'Overlap', 'File_Name'];
const CHUNK_ROWS = 5000;
const SOURCE_BUSY_MS = 5000;
const RECENT_DAYS = 35;
const SYNC_MS = 60_000;

export const sourcePath = () => process.env.BIRDNET_SOURCE_DB;
export const copyPath = () => process.env.BIRDNET_DB_PATH;

/** Progress of the current run, for the "getting ready" screen. */
const state = { running: false, copied: 0, total: null, lastOk: null, lastError: null, initialDone: false };
export const syncState = () => ({ ...state });

function openCopy(path) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  // BirdNET-Pi's own schema (scripts/createdb.sh), so every query written for birds.db works here
  db.exec(`
    CREATE TABLE IF NOT EXISTS detections (
      Date DATE, Time TIME, Sci_Name VARCHAR(100) NOT NULL, Com_Name VARCHAR(100) NOT NULL,
      Confidence FLOAT, Lat FLOAT, Lon FLOAT, Cutoff FLOAT, Week INT, Sens FLOAT, Overlap FLOAT,
      File_Name VARCHAR(100) NOT NULL
    );
    CREATE INDEX IF NOT EXISTS detections_Com_Name ON detections (Com_Name);
    CREATE INDEX IF NOT EXISTS detections_Sci_Name ON detections (Sci_Name);
    CREATE INDEX IF NOT EXISTS detections_Date_Time ON detections (Date DESC, Time DESC);
  `);
  return db;
}

function openSource(path) {
  return new Database(path, { readonly: true, fileMustExist: true, timeout: SOURCE_BUSY_MS });
}

const SELECT_COLS = `rowid AS rowid, ${COLUMNS.join(', ')}`;
const insertSql = `INSERT OR REPLACE INTO detections (rowid, ${COLUMNS.join(', ')}) VALUES (@rowid, ${COLUMNS.map((c) => `@${c}`).join(', ')})`;

/** last_ok tells /api/health the copy is current, the way the old mirror's last_ok did. */
function touchLastOk(target) {
  const file = join(dirname(target), 'last_ok');
  const now = new Date();
  try { utimesSync(file, now, now); } catch { closeSync(openSync(file, 'w')); }
}

/**
 * Copy rows the copy doesn't have yet. Each source read is one short query (CHUNK_ROWS rows);
 * `pause` runs between chunks so a long first copy never blocks the server.
 * Returns { added, total }.
 */
export async function syncNew({ source = sourcePath(), target = copyPath(), pause = () => new Promise((r) => setImmediate(r)) } = {}) {
  const src = openSource(source);
  const dst = openCopy(target);
  try {
    const insert = dst.prepare(insertSql);
    const insertMany = dst.transaction((rows) => { for (const r of rows) insert.run(r); });
    const read = src.prepare(`SELECT ${SELECT_COLS} FROM detections WHERE rowid >= ? ORDER BY rowid LIMIT ${CHUNK_ROWS}`);

    let from = dst.prepare('SELECT MAX(rowid) AS m FROM detections').get().m ?? 0;
    const before = dst.prepare('SELECT COUNT(*) AS n FROM detections').get().n;
    state.total = src.prepare('SELECT COUNT(*) AS n FROM detections').get().n;
    state.copied = before;

    for (;;) {
      const rows = read.all(from); // .all(): the read lock is gone before we write or pause
      if (rows.length === 0) break;
      insertMany(rows);
      state.copied = dst.prepare('SELECT COUNT(*) AS n FROM detections').get().n;
      if (rows.length < CHUNK_ROWS) break;
      from = rows[rows.length - 1].rowid + 1;
      await pause();
    }
    const total = dst.prepare('SELECT COUNT(*) AS n FROM detections').get().n;
    touchLastOk(target);
    return { added: total - before, total };
  } finally {
    src.close();
    dst.close();
  }
}

/** Replace the copy's rows for one day with the source's. Returns true if anything changed. */
function recopyDay(src, dst, date) {
  const rows = src.prepare(`SELECT ${SELECT_COLS} FROM detections WHERE Date = ? ORDER BY rowid`).all(date);
  const have = dst.prepare(`SELECT ${SELECT_COLS} FROM detections WHERE Date = ? ORDER BY rowid`).all(date);
  if (JSON.stringify(rows) === JSON.stringify(have)) return false;
  const insert = dst.prepare(insertSql);
  dst.transaction(() => {
    dst.prepare('DELETE FROM detections WHERE Date = ?').run(date);
    for (const r of rows) insert.run(r);
  })();
  return true;
}

/**
 * Catch what appending can't see: detections deleted or relabelled in BirdNET-Pi.
 * Returns the days that changed (oldest first).
 */
export async function reconcile({ source = sourcePath(), target = copyPath(), today = localDate(), pause = () => new Promise((r) => setImmediate(r)) } = {}) {
  const src = openSource(source);
  const dst = openCopy(target);
  const changed = new Set();
  try {
    for (let i = RECENT_DAYS; i >= 0; i--) {
      const date = addDays(today, -i);
      if (recopyDay(src, dst, date)) changed.add(date);
      await pause();
    }
    const count = (db) => db.prepare('SELECT COUNT(*) AS n FROM detections').get().n;
    if (count(src) !== count(dst)) {
      const perDay = (db) => new Map(db.prepare('SELECT Date AS d, COUNT(*) AS n FROM detections GROUP BY Date').all().map((r) => [r.d, r.n]));
      const a = perDay(src);
      await pause();
      const b = perDay(dst);
      for (const date of new Set([...a.keys(), ...b.keys()])) {
        if (a.get(date) === b.get(date)) continue;
        if (recopyDay(src, dst, date)) changed.add(date);
        await pause();
      }
    }
    return [...changed].sort();
  } finally {
    src.close();
    dst.close();
  }
}

let busy = false;
async function guarded(label, fn) {
  if (busy) return null;
  busy = true;
  state.running = true;
  try {
    const result = await fn();
    state.lastOk = new Date().toISOString();
    state.lastError = null;
    return result;
  } catch (error) {
    // SQLITE_BUSY (BirdNET-Pi is mid-write) or the Pi's database briefly missing: try again next minute
    state.lastError = error.message;
    console.warn(`[Detections] ${label} skipped: ${error.message}`);
    return null;
  } finally {
    busy = false;
    state.running = false;
  }
}

/**
 * First copy now (awaited: the derived tables must not be built from half a copy), then new rows
 * every minute. `onReconciled(days)` runs after a nightly reconcile that changed past days.
 */
export async function startDetectionsSync({ onReconciled = null } = {}) {
  const first = await guarded('first copy', () => syncNew());
  if (first) console.log(`[Detections] Copy is current: ${first.total} detections (${first.added} new)`);
  state.initialDone = first !== null;

  setInterval(async () => {
    const r = await guarded('sync', () => syncNew());
    if (r && !state.initialDone) state.initialDone = true;
  }, SYNC_MS).unref();

  return {
    /** Called by the scheduler at night. */
    async reconcileNow() {
      const days = await guarded('reconcile', () => reconcile());
      if (days?.length) {
        console.log(`[Detections] Reconcile changed ${days.length} day(s): ${days.slice(0, 5).join(', ')}${days.length > 5 ? '…' : ''}`);
        if (onReconciled) onReconciled(days);
      }
      return days;
    },
  };
}
