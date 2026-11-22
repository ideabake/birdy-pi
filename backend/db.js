/**
 * Database Connection Module
 *
 * Read-only connection to BirdNET-Pi's birds.db. On the Mac Mini this is the local mirror
 * that backend/sync/pull-birdnet.sh refreshes: each new snapshot is moved over the old file,
 * so an open connection would keep reading the old copy. getDatabase() therefore checks the
 * file's inode (at most every 15 s) and reopens when a new snapshot has been published.
 */

import Database from 'better-sqlite3';
import { statSync } from 'fs';
import dotenv from 'dotenv';
import { registerLocalDateFunction } from './utils/localDate.js';

dotenv.config();

const RECHECK_MS = 15_000;
// Old connections are closed after a grace period so a request that is still holding one
// (across an await) doesn't hit "database connection is not open".
const CLOSE_GRACE_MS = 60_000;

export function requireBirdnetDbPath() {
  const path = process.env.BIRDNET_DB_PATH;
  if (!path) {
    throw new Error('BIRDNET_DB_PATH is not set. Point it at the birds.db mirror in backend/.env');
  }
  return path;
}

/**
 * Keeps one read-only connection to a file that gets replaced atomically, reopening it when
 * the file's inode changes. `onOpen(db)` runs on every (re)open, e.g. to ATTACH app.db.
 */
export function createSnapshotConnection(label, onOpen = () => {}) {
  let db = null;
  let ino = null;
  let lastCheck = 0;

  function open(path) {
    const conn = new Database(path, { readonly: true, fileMustExist: true });
    registerLocalDateFunction(conn); // SQL local_date(): London date, unlike UTC date('now')
    onOpen(conn);
    return conn;
  }

  function get() {
    const path = requireBirdnetDbPath();
    const now = Date.now();
    if (db && now - lastCheck < RECHECK_MS) return db;
    lastCheck = now;

    let currentIno;
    try {
      currentIno = statSync(path).ino;
    } catch (error) {
      if (db) return db; // mid-swap or briefly missing: keep serving the old snapshot
      console.error(`[${label}] birds.db not found at ${path}: ${error.message}`);
      throw error;
    }
    if (db && currentIno === ino) return db;

    const fresh = open(path);
    const old = db;
    db = fresh;
    ino = currentIno;
    if (old) {
      setTimeout(() => { try { old.close(); } catch {} }, CLOSE_GRACE_MS).unref();
      console.log(`[${label}] New birds.db snapshot, reopened ${path}`);
    } else {
      console.log(`[${label}] Connected to birds.db at ${path}`);
    }
    return db;
  }

  function close() {
    if (db) {
      db.close();
      db = null;
      ino = null;
    }
  }

  return { get, close };
}

// SQL functions added by other modules (e.g. shown(date, sci) from services/speciesFilter.js),
// registered on every connection, including ones opened after a new snapshot
const sqlFunctions = new Map();
let current = null;

const birds = createSnapshotConnection('DB', (conn) => {
  current = conn;
  for (const [name, fn] of sqlFunctions) conn.function(name, { deterministic: false }, fn);
});

/** Make a JS function callable from SQL on the birds.db connection (now and after every reopen). */
export function registerSqlFunction(name, fn) {
  sqlFunctions.set(name, fn);
  if (current) {
    try { current.function(name, { deterministic: false }, fn); } catch {}
  }
}

/** Get the read-only birds.db connection (reopened automatically after each new snapshot). */
export function getDatabase() {
  return birds.get();
}

/** Close the database connection gracefully. */
export function closeDatabase() {
  birds.close();
  console.log('Database connection closed');
}
