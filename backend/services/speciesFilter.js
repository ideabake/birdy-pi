/**
 * Species filter: which species-days the dashboard shows.
 *
 * The decision is the likelihood score (services/likelihood.js), made once per species and
 * date by services/derived.js and stored in app.db species_day_all (shown, likelihood, why).
 * Everything here reads that table, so every page applies the same rule:
 *   isShownOn(sci, date)           one species on one day
 *   filterDetections(rows)         detection rows (each with date/Date), annotated with likelihood
 *   filterSpeciesSummary(rows, d)  per-species rows for one date, annotated
 *   isSpeciesPlausible(sci[, d])   on a date, or (no date) shown on at least one day
 *   SQL shown(Date, Sci_Name)      the same test inside birds.db queries
 * A species-day the derived tables haven't reached yet (the first seconds after a detection)
 * counts as shown.
 *
 * It also keeps eBird's last-30-days feed (data/speciesCache.json, one input to the score) and,
 * at 05:00, tops up the eBird day history with the last few days (services/ebirdHistory.js).
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import cron from 'node-cron';
import { EXTERNAL_API_TIMEOUT_MS } from '../config/http.js';
import { LOCAL_TZ } from '../utils/localDate.js';
import { registerSqlFunction } from '../db.js';
import { getAppDatabase } from './appDb.js';
import { derivedGeneration } from './derived.js';
import { LOCATION, RECENT_FEED_PATH, fetchRecentDays, historyStats } from './ebirdHistory.js';
import { bandOf } from './likelihood.js';

const CACHE_PATH = RECENT_FEED_PATH;

// --- shown or held back -----------------------------------------------------------------

let lookup = { generation: -1, byDate: new Map(), everShown: null };

function fresh() {
  const g = derivedGeneration();
  if (lookup.generation !== g) lookup = { generation: g, byDate: new Map(), everShown: null };
  return lookup;
}

function tableReady(app) {
  return !!app.prepare("SELECT 1 FROM sqlite_master WHERE name = 'species_day_all'").get();
}

/** Map(sci -> { score, band, shown }) for one date (empty if not built yet). */
export function likelihoodOn(date) {
  const l = fresh();
  let m = l.byDate.get(date);
  if (!m) {
    m = new Map();
    const app = getAppDatabase();
    if (tableReady(app)) {
      for (const r of app.prepare('SELECT sci_name, likelihood, shown FROM species_day_all WHERE date = ?').iterate(date)) {
        m.set(r.sci_name, { score: r.likelihood, band: r.likelihood == null ? null : bandOf(r.likelihood).key, shown: r.shown === 1 });
      }
    }
    if (l.byDate.size > 400) l.byDate.clear();
    l.byDate.set(date, m);
  }
  return m;
}

export function isShownOn(sci, date) {
  return likelihoodOn(date).get(sci)?.shown ?? true;
}

/** Species shown on at least one day (a held-back-everywhere species is not). */
function everShown() {
  const l = fresh();
  if (!l.everShown) {
    const app = getAppDatabase();
    l.everShown = tableReady(app)
      ? new Set(app.prepare('SELECT DISTINCT sci_name FROM species_day_all WHERE shown = 1').all().map((r) => r.sci_name))
      : null;
  }
  return l.everShown;
}

/**
 * Is this species shown? With a date: on that date. Without: on any day so far.
 * (The second argument used to be a confidence, which the old filter ignored.)
 */
export function isSpeciesPlausible(scientificName, date) {
  if (typeof date === 'string') return isShownOn(scientificName, date);
  const s = everShown();
  return s ? s.has(scientificName) || !hasAnyRow(scientificName) : true;
}

function hasAnyRow(sci) {
  const app = getAppDatabase();
  return !!app.prepare('SELECT 1 FROM species_day_all WHERE sci_name = ? LIMIT 1').get(sci);
}

const sciOf = (row) => row.scientificName || row.Sci_Name;
const dateOf = (row) => row.date || row.Date;

function annotate(row, info) {
  if (!info) return row;
  return { ...row, likelihood: info.score, likelihoodBand: info.band };
}

/**
 * Keep the detections whose species is shown on that detection's date, each with
 * likelihood and likelihoodBand added. `date` is used for rows that carry none.
 */
export function filterDetections(detections, date) {
  if (!Array.isArray(detections)) return detections;
  const out = [];
  for (const d of detections) {
    const day = dateOf(d) || date;
    if (!day) { out.push(d); continue; }
    const info = likelihoodOn(day).get(sciOf(d));
    if (info && !info.shown) continue;
    out.push(annotate(d, info));
  }
  return out;
}

/** Keep the species shown on `date`, each with likelihood and likelihoodBand added. */
export function filterSpeciesSummary(species, date) {
  if (!Array.isArray(species)) return species;
  if (!date) return species.filter((s) => isSpeciesPlausible(sciOf(s)));
  const m = likelihoodOn(date);
  return species.filter((s) => m.get(sciOf(s))?.shown ?? true).map((s) => annotate(s, m.get(sciOf(s))));
}

// birds.db SQL: ... WHERE shown(Date, Sci_Name)
registerSqlFunction('shown', (date, sci) => (isShownOn(sci, date) ? 1 : 0));

// --- eBird's last-30-days feed ---------------------------------------------------------

let speciesCache = null;

function loadCache() {
  try {
    if (existsSync(CACHE_PATH)) return JSON.parse(readFileSync(CACHE_PATH, 'utf-8'));
  } catch (error) {
    console.error('Error loading species cache:', error);
  }
  return null;
}

function saveCache(cache) {
  try {
    writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 2));
  } catch (error) {
    console.error('Error saving species cache:', error);
  }
}

/** Species seen within the radius in the last 30 days (one record per species). */
async function fetchRecentObservations() {
  const apiKey = process.env.EBIRD_API_KEY;
  if (!apiKey) {
    console.warn('EBIRD_API_KEY not set - no eBird feed');
    return null;
  }
  try {
    const url = `https://api.ebird.org/v2/data/obs/geo/recent?lat=${LOCATION.lat}&lng=${LOCATION.lng}&dist=${LOCATION.radiusKm}&back=30`;
    const response = await fetch(url, {
      signal: AbortSignal.timeout(EXTERNAL_API_TIMEOUT_MS),
      headers: { 'X-eBirdApiToken': apiKey },
    });
    if (!response.ok) {
      console.error('eBird API error:', response.status, await response.text());
      return null;
    }
    return await response.json();
  } catch (error) {
    console.error('Error fetching eBird observations:', error);
    return null;
  }
}

function buildSpeciesMap(observations) {
  const speciesMap = {};
  for (const obs of observations) {
    const s = speciesMap[obs.sciName] ??= { commonName: obs.comName, recentCount: 0, lastSeen: null, locationName: obs.locName };
    s.recentCount++;
    if (!s.lastSeen || obs.obsDt > s.lastSeen) s.lastSeen = obs.obsDt;
  }
  return speciesMap;
}

/** Refresh the 30-day feed. An empty or failed reply keeps the old one. */
export async function refreshSpeciesCache() {
  const observations = await fetchRecentObservations();
  if (!Array.isArray(observations) || observations.length === 0) {
    console.warn('No eBird feed data - keeping existing cache');
    return false;
  }
  const speciesMap = buildSpeciesMap(observations);
  speciesCache = {
    lastUpdated: new Date().toISOString(),
    location: LOCATION,
    totalObservations: observations.length,
    uniqueSpecies: Object.keys(speciesMap).length,
    species: speciesMap,
  };
  saveCache(speciesCache);
  console.log(`eBird feed updated: ${speciesCache.uniqueSpecies} species`);
  return true;
}

export function getSpeciesCache() {
  if (!speciesCache) speciesCache = loadCache();
  return speciesCache;
}

/** 05:00 daily: the 30-day feed, then the last three days of eBird history. */
export function startCacheScheduler() {
  cron.schedule('0 5 * * *', async () => {
    await refreshSpeciesCache();
    try {
      const r = await fetchRecentDays();
      console.log(`[eBird] History top-up: ${r.requests} requests, ${r.failed} failed`);
    } catch (error) {
      console.error('[eBird] History top-up failed:', error.message);
    }
  }, { timezone: LOCAL_TZ });
  console.log('eBird scheduler started - feed and history top-up daily at 5:00 AM');
}

export async function initSpeciesFilter() {
  speciesCache = loadCache();
  const hours = speciesCache ? (Date.now() - new Date(speciesCache.lastUpdated).getTime()) / 3_600_000 : Infinity;
  if (hours > 24) await refreshSpeciesCache();
  startCacheScheduler();
}

/** For /api/health and the Held back page. */
export function getFilterStats() {
  const cache = getSpeciesCache();
  let held = null;
  try {
    const app = getAppDatabase();
    if (tableReady(app)) {
      held = app.prepare(`SELECT COUNT(*) AS speciesDays, COUNT(DISTINCT sci_name) AS species
        FROM species_day_all WHERE shown = 0`).get();
    }
  } catch {}
  return {
    rule: 'likelihood',
    feed: cache ? { lastUpdated: cache.lastUpdated, species: cache.uniqueSpecies } : null,
    history: historyStats(),
    heldBack: held,
  };
}
