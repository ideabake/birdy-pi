/**
 * Throwaway birds.db and app.db for tests, in a fresh temp directory.
 *
 * Call setupFixtures() before importing any module that reads BIRDNET_DB_PATH or APP_DB_PATH
 * (they read the environment at import time). Never points at the real mirror or app.db.
 */

import Database from 'better-sqlite3';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function setupFixtures({ detectionDates = [], weatherDates = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'birdy-test-'));
  const birdsPath = join(dir, 'birds.db');
  const appPath = join(dir, 'app.db');

  const birds = new Database(birdsPath);
  birds.exec(`CREATE TABLE detections (
    Date DATE, Time TIME, Sci_Name VARCHAR(100), Com_Name VARCHAR(100), Confidence FLOAT,
    Lat FLOAT, Lon FLOAT, Cutoff FLOAT, Week INT, Sens FLOAT, Overlap FLOAT, File_Name VARCHAR(100)
  )`);
  const ins = birds.prepare('INSERT INTO detections (Date, Time, Sci_Name, Com_Name, Confidence) VALUES (?, ?, ?, ?, ?)');
  for (const date of detectionDates) {
    for (let i = 0; i < 3; i++) ins.run(date, `0${6 + i}:00:00`, 'Erithacus rubecula', 'European Robin', 0.9);
  }
  birds.close();

  const app = new Database(appPath);
  app.exec(`CREATE TABLE daily_weather (date TEXT PRIMARY KEY, temp_high REAL, temp_low REAL,
    precipitation_mm REAL, wind_speed_max REAL, wind_direction TEXT, conditions TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
  for (const d of weatherDates) app.prepare('INSERT INTO daily_weather (date, temp_high) VALUES (?, 10)').run(d);
  app.close();

  process.env.BIRDNET_DB_PATH = birdsPath;
  process.env.APP_DB_PATH = appPath;
  process.env.SPOTTERS_PATH = fileURLToPath(new URL('./fixtures/spotters.json', import.meta.url));
  // No eBird feed and no eBird history: the likelihood score then hides nothing on regional
  // grounds, so tests never depend on the live data/speciesCache.json
  process.env.SPECIES_CACHE_PATH = join(dir, 'speciesCache.json');
  return { dir, birdsPath, appPath };
}

/** Hash of every file in the fixture directory, to prove nothing was written. */
export function snapshotDir(dir) {
  return Object.fromEntries(
    readdirSync(dir).sort().map((n) => [n, createHash('sha256').update(readFileSync(join(dir, n))).digest('hex')])
  );
}
