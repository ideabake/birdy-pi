/**
 * eBird history: which species were reported on each day, nearby and in the county.
 *
 * Feeds the regional part of the likelihood score (services/likelihood.js): how often a species
 * is reported locally at this time of year. Two scopes, both stored per day in app.db:
 *   local   every eBird hotspot within LOCATION_RADIUS_KM of the garden, one request a day
 *           with r=<locIds>
 *   county  the whole county (EBIRD_COUNTY, e.g. GB-ENG-OXF)
 * Endpoint: GET /v2/data/obs/{region}/historic/{y}/{m}/{d}?cat=species returns one row per
 * species reported that day (checked against the live API, Nov 2026).
 *
 * Polite by design: one request at a time with REQUEST_GAP_MS between them, every day stored
 * (including empty ones) so nothing is fetched twice. The one-off backfill is
 * scripts/backfill_ebird_history.js; after that the 05:00 job adds yesterday.
 */

import { readFileSync, statSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { getAppDatabase } from './appDb.js';
import { EXTERNAL_API_TIMEOUT_MS } from '../config/http.js';
import { localDate, addDays } from '../utils/localDate.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
// eBird's last-30-days feed, written by services/speciesFilter.js at 05:00.
// SPECIES_CACHE_PATH overrides it (the tests point it at a file that doesn't exist).
export const RECENT_FEED_PATH = process.env.SPECIES_CACHE_PATH || join(__dirname, '..', 'data', 'speciesCache.json');
const RECENT_FEED_DAYS = 30;

const API = 'https://api.ebird.org/v2/';
export const REQUEST_GAP_MS = 2000;
// Rate limited (HTTP 429): wait, doubling from BACKOFF_MS up to BACKOFF_MAX_MS, then retry the
// same day; give up after MAX_429_IN_A_ROW refusals in a row (rerun later: it resumes)
const BACKOFF_MS = 60_000;
const BACKOFF_MAX_MS = 15 * 60_000;
const MAX_429_IN_A_ROW = 5;

export class RateLimitError extends Error {
  constructor(retryAfterMs) {
    super('eBird 429 (rate limited)');
    this.retryAfterMs = retryAfterMs;
  }
}
const HOTSPOT_MAX_AGE_DAYS = 30;
const TAXONOMY_MAX_AGE_DAYS = 90;

export const LOCATION = {
  lat: parseFloat(process.env.LOCATION_LAT) || 51.5074,
  lng: parseFloat(process.env.LOCATION_LNG) || -0.1278,
  radiusKm: parseInt(process.env.LOCATION_RADIUS_KM) || 15,
};
// The eBird county (subnational2, e.g. GB-ENG-OXF), set by the wizard from the nearest hotspots
export const COUNTY = process.env.EBIRD_COUNTY || '';
// Region the local request is made against: it has to contain every hotspot in r=, and the
// radius can reach into the next county, so it is the country rather than the county
const LOCAL_REGION = process.env.EBIRD_LOCAL_REGION || 'GB-ENG';
export const SCOPES = ['local', 'county'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let schemaReady = false;
export function ensureEbirdSchema(app = getAppDatabase()) {
  if (schemaReady) return;
  app.exec(`
    CREATE TABLE IF NOT EXISTS ebird_day (
      date TEXT NOT NULL, scope TEXT NOT NULL, sci_name TEXT NOT NULL,
      PRIMARY KEY (date, scope, sci_name)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS idx_ebird_day_sci ON ebird_day (sci_name, scope);
    CREATE TABLE IF NOT EXISTS ebird_fetched (
      date TEXT NOT NULL, scope TEXT NOT NULL, species INTEGER NOT NULL, fetched_at TEXT NOT NULL,
      PRIMARY KEY (date, scope)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS ebird_taxon (
      sci_name TEXT PRIMARY KEY, com_name TEXT NOT NULL, code TEXT NOT NULL
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS idx_ebird_taxon_com ON ebird_taxon (com_name COLLATE NOCASE);
    CREATE TABLE IF NOT EXISTS ebird_meta (key TEXT PRIMARY KEY, value TEXT);
  `);
  schemaReady = true;
}

export function getEbirdMeta(key) {
  ensureEbirdSchema();
  return getAppDatabase().prepare('SELECT value FROM ebird_meta WHERE key = ?').get(key)?.value ?? null;
}

export function setEbirdMeta(key, value) {
  ensureEbirdSchema();
  getAppDatabase().prepare('INSERT OR REPLACE INTO ebird_meta (key, value) VALUES (?, ?)').run(key, String(value));
}

async function ebirdGet(path) {
  const apiKey = process.env.EBIRD_API_KEY;
  if (!apiKey) throw new Error('EBIRD_API_KEY not set');
  const response = await fetch(API + path, {
    signal: AbortSignal.timeout(EXTERNAL_API_TIMEOUT_MS),
    headers: { 'X-eBirdApiToken': apiKey },
  });
  if (response.status === 429) {
    const ra = Number(response.headers.get('retry-after'));
    throw new RateLimitError(Number.isFinite(ra) && ra > 0 ? ra * 1000 : null);
  }
  if (!response.ok) throw new Error(`eBird ${response.status} for ${path.split('?')[0]}`);
  return response.json();
}

const ageDays = (iso) => (iso ? (Date.now() - new Date(iso).getTime()) / 86_400_000 : Infinity);

/** Hotspots within the radius (cached in ebird_meta for HOTSPOT_MAX_AGE_DAYS). */
export async function getHotspots({ refresh = false } = {}) {
  const cached = getEbirdMeta('hotspots');
  if (!refresh && cached && ageDays(getEbirdMeta('hotspots_at')) < HOTSPOT_MAX_AGE_DAYS) return JSON.parse(cached);
  const list = await ebirdGet(`ref/hotspot/geo?lat=${LOCATION.lat}&lng=${LOCATION.lng}&dist=${LOCATION.radiusKm}&fmt=json`);
  const hotspots = list
    .map((h) => ({ locId: h.locId, name: h.locName, species: h.numSpeciesAllTime ?? 0 }))
    .sort((a, b) => b.species - a.species);
  setEbirdMeta('hotspots', JSON.stringify(hotspots));
  setEbirdMeta('hotspots_at', new Date().toISOString());
  return hotspots;
}

/** eBird's species taxonomy (scientific and common names), cached in ebird_taxon. */
export async function ensureTaxonomy({ refresh = false } = {}) {
  ensureEbirdSchema();
  const app = getAppDatabase();
  const have = app.prepare('SELECT COUNT(*) AS n FROM ebird_taxon').get().n;
  if (!refresh && have > 0 && ageDays(getEbirdMeta('taxonomy_at')) < TAXONOMY_MAX_AGE_DAYS) return have;
  const rows = await ebirdGet('ref/taxonomy/ebird?fmt=json&cat=species');
  app.transaction(() => {
    app.exec('DELETE FROM ebird_taxon');
    const ins = app.prepare('INSERT OR IGNORE INTO ebird_taxon (sci_name, com_name, code) VALUES (?, ?, ?)');
    for (const t of rows) ins.run(t.sciName, t.comName, t.speciesCode);
  })();
  setEbirdMeta('taxonomy_at', new Date().toISOString());
  return rows.length;
}

/** Species reported on one date in one scope: an array of eBird scientific names. */
export async function fetchDay(date, scope, hotspots) {
  const [y, m, d] = date.split('-').map(Number);
  const path = scope === 'county'
    ? `data/obs/${COUNTY}/historic/${y}/${m}/${d}?cat=species`
    : `data/obs/${LOCAL_REGION}/historic/${y}/${m}/${d}?cat=species&r=${hotspots.map((h) => h.locId).join(',')}`;
  const rows = await ebirdGet(path);
  return [...new Set(rows.map((r) => r.sciName))];
}

export function storeDay(date, scope, species) {
  ensureEbirdSchema();
  const app = getAppDatabase();
  app.transaction(() => {
    app.prepare('DELETE FROM ebird_day WHERE date = ? AND scope = ?').run(date, scope);
    const ins = app.prepare('INSERT OR IGNORE INTO ebird_day (date, scope, sci_name) VALUES (?, ?, ?)');
    for (const s of species) ins.run(date, scope, s);
    app.prepare('INSERT OR REPLACE INTO ebird_fetched (date, scope, species, fetched_at) VALUES (?, ?, ?, ?)')
      .run(date, scope, species.length, new Date().toISOString());
  })();
}

/** Dates (newest first) in [from, to] not yet fetched for a scope. */
export function missingDates(scope, from, to) {
  ensureEbirdSchema();
  const have = new Set(getAppDatabase().prepare('SELECT date FROM ebird_fetched WHERE scope = ? AND date BETWEEN ? AND ?')
    .all(scope, from, to).map((r) => r.date));
  const out = [];
  for (let d = to; d >= from; d = addDays(d, -1)) if (!have.has(d)) out.push(d);
  return out;
}

/**
 * Fetch every missing day in [from, to] for both scopes, newest first, one request at a time.
 * `refetch` lists dates to fetch again even if stored (recent days, where late checklists land).
 * Returns { requests, failed }.
 */
export async function fetchRange(from, to, { refetch = [], log = () => {}, gapMs = REQUEST_GAP_MS } = {}) {
  const hotspots = await getHotspots();
  if (!hotspots.length) throw new Error('No eBird hotspots within the radius');
  const todo = [];
  for (const scope of SCOPES) {
    const dates = new Set([...missingDates(scope, from, to), ...refetch.filter((d) => d >= from && d <= to)]);
    for (const date of dates) todo.push({ date, scope });
  }
  todo.sort((a, b) => (a.date === b.date ? a.scope.localeCompare(b.scope) : b.date.localeCompare(a.date)));
  let requests = 0;
  let failed = 0;
  let done = 0;
  let limited = 0; // 429s in a row
  let backoff = BACKOFF_MS;
  for (let i = 0; i < todo.length;) {
    const { date, scope } = todo[i];
    if (requests > 0) await sleep(gapMs);
    requests++;
    try {
      const species = await fetchDay(date, scope, hotspots);
      storeDay(date, scope, species);
      limited = 0;
      backoff = BACKOFF_MS;
      done++;
      i++;
      log({ date, scope, species: species.length, done, total: todo.length });
    } catch (error) {
      if (error instanceof RateLimitError) {
        limited++;
        if (limited >= MAX_429_IN_A_ROW) {
          log({ date, scope, error: `rate limited ${limited} times in a row: stopping (rerun later to resume)`, done, total: todo.length });
          return { requests, failed, total: todo.length, stoppedForRateLimit: true };
        }
        const wait = error.retryAfterMs ?? backoff;
        backoff = Math.min(backoff * 2, BACKOFF_MAX_MS);
        log({ date, scope, error: `rate limited; waiting ${Math.round(wait / 1000)} s`, done, total: todo.length });
        await sleep(wait);
        continue; // same day again
      }
      failed++;
      i++;
      log({ date, scope, error: error.message, done, total: todo.length });
      if (/eBird 4(01|03)/.test(error.message)) throw error; // bad key: stop, don't hammer
      await sleep(gapMs * 5);
    }
  }
  return { requests, failed, total: todo.length };
}

/** Daily top-up: the last three days, refetched (late checklists arrive for a day or two). */
export async function fetchRecentDays(days = 3) {
  const to = addDays(localDate(), -1);
  const from = addDays(to, -(days - 1));
  const refetch = [];
  for (let d = from; d <= to; d = addDays(d, 1)) refetch.push(d);
  return fetchRange(from, to, { refetch });
}

/**
 * eBird scientific name for a BirdNET species, or null if eBird's taxonomy has no match:
 * the same scientific name, then the same common name (Eurasian Wren → Nannus troglodytes,
 * Eurasian Jackdaw → Coloeus monedula), then `aliases` (BirdNET sci → eBird sci).
 * With no taxonomy stored yet it returns the name unchanged.
 */
export function matchEbirdName(sci, com, aliases = {}) {
  ensureEbirdSchema();
  const app = getAppDatabase();
  if (aliases[sci]) return aliases[sci];
  if (app.prepare('SELECT 1 FROM ebird_taxon LIMIT 1').get() == null) return sci;
  if (app.prepare('SELECT 1 FROM ebird_taxon WHERE sci_name = ?').get(sci)) return sci;
  if (com) {
    const byCom = app.prepare('SELECT sci_name FROM ebird_taxon WHERE com_name = ? COLLATE NOCASE').get(com);
    if (byCom) return byCom.sci_name;
  }
  return null;
}

let feedCache = null;
/**
 * The last-30-days feed as { from, to, species: Set(eBird sci) }, or null if there is none.
 * Reloaded when the file changes.
 */
export function loadRecentFeed() {
  let mtime;
  try { mtime = statSync(RECENT_FEED_PATH).mtimeMs; } catch { return null; }
  if (feedCache?.mtime === mtime) return feedCache.value;
  let value = null;
  try {
    const c = JSON.parse(readFileSync(RECENT_FEED_PATH, 'utf-8'));
    const names = Object.keys(c.species ?? {});
    if (c.lastUpdated && names.length) {
      const to = localDate(new Date(c.lastUpdated));
      value = { from: addDays(to, -RECENT_FEED_DAYS), to, species: new Set(names) };
    }
  } catch (error) {
    console.error('[eBird] Could not read the recent feed:', error.message);
  }
  feedCache = { mtime, value };
  return value;
}

/** How much history is stored, per scope. */
export function historyStats() {
  ensureEbirdSchema();
  const app = getAppDatabase();
  const out = {};
  for (const scope of SCOPES) {
    out[scope] = app.prepare(`SELECT COUNT(*) AS days, SUM(species > 0) AS daysWithRecords, MIN(date) AS from_, MAX(date) AS to_
      FROM ebird_fetched WHERE scope = ?`).get(scope);
  }
  out.epoch = getEbirdMeta('epoch');
  return out;
}
