/**
 * Likelihood: how plausible a species is in this garden on a given date, 0-100.
 * Separate from BirdNET's confidence (how sure the model is about the sound); this asks
 * whether the bird is one you would expect here, now.
 *
 * Per species and date, from:
 *   R regional (0-1)  how often eBird records it around this date (±WINDOW_DAYS, every year
 *                     stored): the higher of the nearby hotspots and the county, scaled so being
 *                     reported on R_FULL of days counts as 1 (services/ebirdHistory.js)
 *   G garden (0-1)    the garden's own record, from unfiltered phenology: 1 inside a settled
 *                     spell, NEAR_VALUE with NEAR_QDAYS qualifying days within ±NEAR_DAYS, else 0
 *   score = 100 · (W_R·R + gWeight·G), where G counts in full only once eBird records the
 *           species at least occasionally (G_TRUST_LO..G_TRUST_HI): a systematic confusion
 *           (Short-toed Treecreeper for Treecreeper) can't vouch for itself by repetition
 *   status            config/ukStatus.json: allow → 100, not_british → ≤ 2, vagrant → ≤ 9 (held),
 *                     coastal → halved unless the local hotspots report it around this date
 *   override          your own verdict (species_override in app.db): accept → 100, reject → 0
 *   sighted           one of you saw it that day (sightings in app.db, services/sightings.js):
 *                     100 and shown that day, even over a Reject
 *
 * Shown when score ≥ SHOW_AT, or ≥ CORROBORATE_AT with CORROB_N detections that day or one at
 * confidence ≥ CORROB_CONF. Everything else is held back (listed on /held-back, never deleted).
 * With no eBird history stored (fresh install, tests) or no eBird name match, R is UNKNOWN_R,
 * so nothing is hidden on regional grounds alone.
 *
 * services/derived.js scores every species-day into species_day_all; species_day is the view
 * of shown rows that every chart and page reads.
 */

import { readFileSync, statSync, existsSync } from 'fs';
import { createHash } from 'crypto';
import { sightedDays, sightedKey } from './sightings.js';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { getAppDatabase } from './appDb.js';
import { ensureEbirdSchema, matchEbirdName, getEbirdMeta, loadRecentFeed } from './ebirdHistory.js';
import { addDays } from '../utils/localDate.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const STATUS_PATH = process.env.UK_STATUS_PATH || join(__dirname, '..', 'config', 'ukStatus.json');

// Bump when the scoring changes meaning: every past day is rescored
export const LIKELIHOOD_VERSION = 1;

export const PARAMS = Object.freeze({
  WINDOW_DAYS: 10,      // ±10 days around the date, every year of history (about week ±1)
  MIN_EFFORT_DAYS: 10,  // a scope with fewer eBird days than this in the window counts as unknown
  R_FULL: 0.25,         // reported on a quarter of days → regional 1
  W_R: 0.7,
  W_G: 0.3,
  G_TRUST_LO: 0.01,     // raw eBird frequency below which the garden record counts for nothing
  G_TRUST_HI: 0.05,     // ...and above which it counts in full
  NEAR_DAYS: 21,
  NEAR_QDAYS: 3,
  NEAR_VALUE: 0.6,
  RECENT_FEED_R: 0.5,   // in eBird's last-30-days feed → regional at least this
  UNKNOWN_R: 0.5,       // no history or no name match: don't hide on regional grounds
  CAP_NOT_BRITISH: 2,
  CAP_VAGRANT: 9,       // below CORROBORATE_AT: a curated rarity waits for your Accept
  SHOW_AT: 30,
  CORROBORATE_AT: 10,
  CORROB_N: 2,
  CORROB_CONF: 0.85,
});

export const BANDS = Object.freeze([
  { min: 60, key: 'expected', label: 'Expected' },
  { min: 30, key: 'possible', label: 'Possible' },
  { min: 10, key: 'unlikely', label: 'Unlikely' },
  { min: 0, key: 'very_unlikely', label: 'Very unlikely' },
]);

export function bandOf(score) {
  return BANDS.find((b) => score >= b.min) ?? BANDS[BANDS.length - 1];
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));

/**
 * Score one species on one day. Pure: everything it needs is passed in.
 * @param {object} p
 * @param {{freq:number|null, local:{hits:number,days:number}|null, county:{hits:number,days:number}|null, recentFeed:boolean, matched:boolean}} p.regional
 *        freq: raw share of days reported (max of the two scopes), null when unknown
 * @param {'spell'|'near'|'none'} p.garden
 * @param {string|null} p.status       allow | not_british | vagrant | coastal | null
 * @param {string|null} p.override     accept | reject | null
 * @param {boolean} p.sighted         someone saw it that day (services/sightings.js)
 * @param {number} p.dayCount          detections that day
 * @param {number} p.dayMaxConf        best confidence that day
 */
export function scoreSpeciesDay({ regional, garden, status = null, override = null, sighted = false, dayCount = 0, dayMaxConf = 0 }, P = PARAMS) {
  const known = regional?.matched && regional.freq != null;
  let r = known ? clamp01(regional.freq / P.R_FULL) : P.UNKNOWN_R;
  if (regional?.recentFeed) r = Math.max(r, P.RECENT_FEED_R);
  const g = garden === 'spell' ? 1 : garden === 'near' ? P.NEAR_VALUE : 0;
  const trust = known && !regional.recentFeed
    ? clamp01((regional.freq - P.G_TRUST_LO) / (P.G_TRUST_HI - P.G_TRUST_LO))
    : 1;
  let score = 100 * (P.W_R * r + P.W_G * trust * g);

  let cappedBy = null;
  if (status === 'allow') score = 100;
  else if (status === 'not_british') { score = Math.min(score, P.CAP_NOT_BRITISH); cappedBy = status; }
  else if (status === 'vagrant') { score = Math.min(score, P.CAP_VAGRANT); cappedBy = status; }
  else if (status === 'coastal' && !(regional?.local?.hits > 0)) { score /= 2; cappedBy = status; }
  if (override === 'accept') score = 100;
  if (override === 'reject') score = 0;
  if (sighted) score = 100;
  score = Math.round(score);

  const corroborated = dayCount >= P.CORROB_N || dayMaxConf >= P.CORROB_CONF;
  const shown = sighted || override === 'accept' || (override !== 'reject' &&
    (score >= P.SHOW_AT || (score >= P.CORROBORATE_AT && corroborated)));

  const band = bandOf(score);
  return {
    score,
    band: band.key,
    shown,
    parts: {
      r: Math.round(r * 100) / 100,
      g,
      trust: Math.round(trust * 100) / 100,
      local: regional?.local ?? null,
      county: regional?.county ?? null,
      recentFeed: !!regional?.recentFeed,
      matched: !!regional?.matched,
      status,
      cappedBy,
      override,
      sighted,
      corroborated,
    },
    reason: reasonText({ score, shown, status, cappedBy, override, sighted, regional, known, g, trust, corroborated }, P),
  };
}

/** One plain sentence on why a species-day scored as it did. */
function reasonText({ score, shown, status, cappedBy, override, sighted, regional, known, g, trust, corroborated }, P) {
  if (sighted) return 'You saw it that day';
  if (override === 'accept') return 'You accepted this species';
  if (override === 'reject') return 'You rejected this species';
  if (status === 'allow') return 'Always shown: a bird eBird under-reports';
  if (cappedBy === 'not_british') return 'Not on the British list';
  if (cappedBy === 'vagrant') return 'A rarity in Britain, far out of its usual range here';
  const bits = [];
  if (cappedBy === 'coastal') bits.push('A coastal bird, not reported at the nearby reserves around this date');
  if (!regional?.matched) bits.push('Not matched to an eBird name, so not checked against local records');
  else if (!known) bits.push('Not enough eBird history around this date');
  else {
    const usable = (x) => (x && x.days >= P.MIN_EFFORT_DAYS ? x : null);
    const l = usable(regional.local);
    const c = usable(regional.county);
    const rate = (x) => (x ? x.hits / x.days : -1);
    const best = rate(c) > rate(l) || !l ? ['in the county', c] : ['at the nearby reserves', l];
    if (best[1]) bits.push(`Reported ${best[0]} on ${best[1].hits} of ${best[1].days} days around this date`);
    if (regional.recentFeed) bits.push('seen nearby in the last 30 days');
  }
  if (g === 1) bits.push(trust < 1 ? 'heard here in a settled spell, but eBird barely records it' : 'heard here in a settled spell');
  else if (g > 0) bits.push('heard here on several days around this date');
  if (!shown && score >= P.CORROBORATE_AT && !corroborated) bits.push('a single low-confidence detection');
  const s = bits.join('; ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// --- inputs -----------------------------------------------------------------------------

let statusCache = null;
/** config/ukStatus.json, reloaded when the file changes. { species, aliases, hash } */
export function loadStatusConfig() {
  let mtime = 0;
  try { mtime = statSync(STATUS_PATH).mtimeMs; } catch {}
  if (statusCache && statusCache.mtime === mtime) return statusCache.value;
  let raw = '{}';
  try { if (existsSync(STATUS_PATH)) raw = readFileSync(STATUS_PATH, 'utf-8'); } catch {}
  let parsed = {};
  try { parsed = JSON.parse(raw); } catch (error) { console.error('[Likelihood] ukStatus.json is not valid JSON:', error.message); }
  const value = {
    species: parsed.species ?? {},
    aliases: parsed.aliases ?? {},
    hash: createHash('sha1').update(raw).digest('hex').slice(0, 12),
  };
  statusCache = { mtime, value };
  return value;
}

export function ensureOverrideSchema(app = getAppDatabase()) {
  app.exec(`CREATE TABLE IF NOT EXISTS species_override (
    sci_name TEXT PRIMARY KEY, com_name TEXT, verdict TEXT NOT NULL CHECK (verdict IN ('accept', 'reject')),
    updated_at TEXT NOT NULL
  )`);
}

export function getOverrides(app = getAppDatabase()) {
  ensureOverrideSchema(app);
  return new Map(app.prepare('SELECT sci_name, verdict FROM species_override').all().map((r) => [r.sci_name, r.verdict]));
}

/** Set or clear your verdict on a species. verdict: accept | reject | clear. */
export function setOverride(sci, com, verdict, app = getAppDatabase()) {
  ensureOverrideSchema(app);
  if (verdict === 'clear') app.prepare('DELETE FROM species_override WHERE sci_name = ?').run(sci);
  else {
    app.prepare('INSERT OR REPLACE INTO species_override (sci_name, com_name, verdict, updated_at) VALUES (?, ?, ?, ?)')
      .run(sci, com ?? null, verdict, new Date().toISOString());
  }
}

/**
 * Everything that, when it changes, should rescore past days too: the scoring version, the
 * status file, your overrides, your sightings, and the eBird history epoch (bumped when a backfill completes,
 * not by the daily top-up, so past days don't drift).
 */
export function likelihoodKey(app = getAppDatabase()) {
  const overrides = [...getOverrides(app)].sort().map((e) => e.join('=')).join(',');
  const parts = [LIKELIHOOD_VERSION, loadStatusConfig().hash, overrides, getEbirdMeta('epoch') ?? 'none', sightedKey(app)];
  return createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 16);
}

// Calendar position ignoring the year (leap-year calendar, so 29 Feb has its own slot)
const DAY_INDEX = (() => {
  const m = new Map();
  let i = 0;
  for (let d = '2024-01-01'; d <= '2024-12-31'; d = addDays(d, 1)) m.set(d.slice(5), i++);
  return m;
})();
const CAL_DAYS = 366;
const dayIndex = (date) => DAY_INDEX.get(date.slice(5));

let modelCache = null;
/**
 * Regional model from the stored eBird history: per calendar day and scope, how many years
 * had records at all and how many reported each species. Cached until the history changes.
 */
export function loadRegionalModel(app = getAppDatabase()) {
  ensureEbirdSchema(app);
  const sig = app.prepare('SELECT COUNT(*) AS n, MAX(fetched_at) AS at FROM ebird_fetched').get();
  const key = `${sig.n}|${sig.at}`;
  if (modelCache?.key === key) return modelCache.model;

  const effort = { local: new Int32Array(CAL_DAYS), county: new Int32Array(CAL_DAYS) };
  for (const r of app.prepare('SELECT date, scope FROM ebird_fetched WHERE species > 0').iterate()) {
    if (effort[r.scope]) effort[r.scope][dayIndex(r.date)]++;
  }
  const bySpecies = new Map();
  for (const r of app.prepare('SELECT date, scope, sci_name FROM ebird_day').iterate()) {
    let s = bySpecies.get(r.sci_name);
    if (!s) { s = { local: new Int32Array(CAL_DAYS), county: new Int32Array(CAL_DAYS) }; bySpecies.set(r.sci_name, s); }
    if (s[r.scope]) s[r.scope][dayIndex(r.date)]++;
  }
  const hasHistory = sig.n > 0;

  const windowSum = (arr, centre, w) => {
    let t = 0;
    for (let k = -w; k <= w; k++) t += arr[(centre + k + CAL_DAYS) % CAL_DAYS];
    return t;
  };

  const model = {
    hasHistory,
    /** Records of an eBird species around a date: { local, county, freq } (freq null if no effort). */
    at(ebirdSci, date, P = PARAMS) {
      if (!hasHistory) return { local: null, county: null, freq: null };
      const c = dayIndex(date);
      const s = bySpecies.get(ebirdSci);
      const scope = (name) => {
        const days = windowSum(effort[name], c, P.WINDOW_DAYS);
        const hits = s ? windowSum(s[name], c, P.WINDOW_DAYS) : 0;
        return { hits, days };
      };
      const local = scope('local');
      const county = scope('county');
      const f = (x) => (x.days >= P.MIN_EFFORT_DAYS ? x.hits / x.days : null);
      const fl = f(local);
      const fc = f(county);
      const freq = fl == null && fc == null ? null : Math.max(fl ?? 0, fc ?? 0);
      return { local, county, freq };
    },
  };
  modelCache = { key, model };
  return model;
}

/**
 * A scorer bound to the current inputs (model, names, status, overrides, recent feed).
 * score(sci, com, date, { n, maxConf, garden }) → scoreSpeciesDay result.
 */
export function createScorer(app = getAppDatabase(), P = PARAMS) {
  const model = loadRegionalModel(app);
  const { species: statuses, aliases } = loadStatusConfig();
  const overrides = getOverrides(app);
  const sighted = sightedDays(app);
  const feed = loadRecentFeed();
  const names = new Map();
  const ebirdName = (sci, com) => {
    if (!names.has(sci)) names.set(sci, matchEbirdName(sci, com, aliases));
    return names.get(sci);
  };
  return function score(sci, com, date, { n = 0, maxConf = 0, garden = 'none' } = {}) {
    const e = ebirdName(sci, com);
    const at = e ? model.at(e, date, P) : { local: null, county: null, freq: null };
    const inFeed = !!(e && feed && date >= feed.from && date <= feed.to && feed.species.has(e));
    return scoreSpeciesDay({
      regional: { ...at, recentFeed: inFeed, matched: !!e },
      garden,
      status: statuses[sci]?.status ?? null,
      override: overrides.get(sci) ?? null,
      sighted: sighted.has(`${date}|${sci}`),
      dayCount: n,
      dayMaxConf: maxConf,
    }, P);
  };
}

/**
 * Garden state of a species on each date, from its unfiltered daily series and phenology spells:
 * 'spell' inside a settled spell, 'near' with NEAR_QDAYS qualifying days within ±NEAR_DAYS.
 * @param {string[]} dates  consecutive dates
 * @param {number[]} conf   qualifying detections per date
 * @param {{arrival:string, departure:string}[]} spells
 * @returns {(date:string) => 'spell'|'near'|'none'}
 */
export function gardenStateFn(dates, conf, spells, P = PARAMS) {
  const index = new Map(dates.map((d, i) => [d, i]));
  const prefix = new Int32Array(dates.length + 1);
  for (let i = 0; i < dates.length; i++) prefix[i + 1] = prefix[i] + (conf[i] > 0 ? 1 : 0);
  return (date) => {
    if (spells.some((s) => date >= s.arrival && date <= s.departure)) return 'spell';
    const i = index.get(date);
    if (i == null) return 'none';
    const lo = Math.max(0, i - P.NEAR_DAYS);
    const hi = Math.min(dates.length - 1, i + P.NEAR_DAYS);
    return prefix[hi + 1] - prefix[lo] >= P.NEAR_QDAYS ? 'near' : 'none';
  };
}
