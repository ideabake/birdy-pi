/**
 * Birdy's own database (app.db), separate from BirdNET-Pi's birds.db: weather, the derived
 * tables, eBird history, verdicts, sightings, notifications and learning progress.
 * Each service creates its own tables on first use; this file owns only the connection.
 */

import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// APP_DB_PATH in the environment overrides it (the tests point it at a fixture).
export const APP_DB_PATH = process.env.APP_DB_PATH || path.join(__dirname, '../data/app.db');

let appDb = null;

export function getAppDatabase() {
  if (!appDb) {
    appDb = new Database(APP_DB_PATH);
    // Wait rather than fail if another process (e.g. scripts/rebuild_derived.js) holds the lock
    appDb.pragma('busy_timeout = 5000');
    appDb.exec(`
      CREATE TABLE IF NOT EXISTS daily_weather (
        date TEXT PRIMARY KEY,
        temp_high REAL,
        temp_low REAL,
        precipitation_mm REAL,
        wind_speed_max REAL,
        wind_direction TEXT,
        conditions TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log(`App database connected at ${APP_DB_PATH}`);
  }
  return appDb;
}

export function closeAppDatabase() {
  if (appDb) {
    appDb.close();
    appDb = null;
  }
}
