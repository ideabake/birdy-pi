/**
 * Phenology: when each species is here, and what kind of visitor it is.
 * Definitions and the checks against known species are in docs/REVIEW.md, Part 2.
 *
 * analyseSpecies() is pure (arrays in, result out) so it can be tested on fixed series.
 * getPhenology() runs it for every species from the species_day table, cached.
 *
 * Terms:
 * - qualifying day: >= MIN_DET_PER_DAY detections at confidence >= MIN_CONF (the n_conf column)
 * - sustained day: a qualifying day inside some WINDOW-day window holding >= MIN_DAYS qualifying days
 * - spell: sustained days merged across gaps <= GAP_MERGE, with >= MIN_SPELL_QDAYS qualifying days;
 *   arrival and departure are its first and last days. Smaller groups are "clusters".
 * - main season: days in a spell whose centred 7-day total is >= CORE_FRAC of the species' peak
 * - isolated record: a day with any detection outside every spell (never moves a date)
 * - occasional: fewer than MIN_QDAYS_TO_CHART qualifying days, or no spell
 */

import { getAppDatabase } from './appDb.js';
import { addDays } from '../utils/localDate.js';
import { derivedGeneration } from './derived.js';
import { MIN_CONF } from './derivedConstants.js';

export const DEFAULT_PARAMS = Object.freeze({
  MIN_CONF,                // fixed by the n_conf column in species_day
  MIN_DET_PER_DAY: 1,
  WINDOW: 7,
  MIN_DAYS: 3,
  GAP_MERGE: 21,
  MIN_SPELL_QDAYS: 5,
  CORE_FRAC: 0.10,
  MIN_QDAYS_TO_CHART: 10,
});

export const STATUS_LABELS = Object.freeze({
  resident: 'Resident',
  summer_visitor: 'Summer visitor',
  winter_visitor: 'Winter visitor',
  passage_migrant: 'Passage migrant',
  irregular: 'Part-year, pattern unclear',
  occasional: 'Occasional',
});

const SEASON_OF_MONTH = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer',
  'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];

/** Every date from start to end inclusive. */
export function dateRange(start, end) {
  const out = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Trailing window sum: out[i] = a[i-w+1] + ... + a[i]. */
function trailingSum(a, w) {
  const out = new Array(a.length);
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    s += a[i];
    if (i >= w) s -= a[i - w];
    out[i] = s;
  }
  return out;
}

/** Merge sorted day indexes into [start, end] runs where gaps are <= gap. */
function mergeRuns(indexes, gap) {
  const runs = [];
  for (const i of indexes) {
    const last = runs[runs.length - 1];
    if (last && i - last[1] <= gap) last[1] = i;
    else runs.push([i, i]);
  }
  return runs;
}

/**
 * Analyse one species.
 * @param {string[]} dates   consecutive YYYY-MM-DD dates
 * @param {number[]} all     detections per date
 * @param {number[]} conf    detections >= MIN_CONF per date
 */
export function analyseSpecies(dates, all, conf, params = DEFAULT_PARAMS) {
  const P = { ...DEFAULT_PARAMS, ...params };
  const N = dates.length;
  const qd = conf.map((c) => (c >= P.MIN_DET_PER_DAY ? 1 : 0));
  const rs = trailingSum(qd, P.WINDOW);

  const sustained = [];
  for (let i = 0; i < N; i++) {
    if (!qd[i]) continue;
    for (let e = i; e < Math.min(N, i + P.WINDOW); e++) {
      if (rs[e] >= P.MIN_DAYS) { sustained.push(i); break; }
    }
  }

  const spells = [];
  const clusters = [];
  for (const [s, e] of mergeRuns(sustained, P.GAP_MERGE)) {
    let nq = 0;
    for (let i = s; i <= e; i++) nq += qd[i];
    (nq >= P.MIN_SPELL_QDAYS ? spells : clusters).push({ s, e, nq });
  }
  const inSpell = new Array(N).fill(false);
  for (const { s, e } of spells) for (let i = s; i <= e; i++) inSpell[i] = true;

  // centred 7-day total; peak is the first maximum
  const r7 = new Array(N);
  let peakI = 0;
  for (let i = 0; i < N; i++) {
    let t = 0;
    for (let j = Math.max(0, i - 3); j <= Math.min(N - 1, i + 3); j++) t += all[j];
    r7[i] = t;
    if (t > r7[peakI]) peakI = i;
  }
  const peakV = r7[peakI] || 0;
  const coreIdx = [];
  if (peakV > 0) for (let i = 0; i < N; i++) if (inSpell[i] && r7[i] >= P.CORE_FRAC * peakV) coreIdx.push(i);
  const cores = mergeRuns(coreIdx, P.GAP_MERGE);

  // share of each season's days inside a spell and within a week after a qualifying day
  const near = trailingSum(qd, 7).map((v) => v > 0);
  const tally = { winter: [0, 0], spring: [0, 0], summer: [0, 0], autumn: [0, 0], midsummer: [0, 0], late: [0, 0] };
  for (let i = 0; i < N; i++) {
    const month = Number(dates[i].slice(5, 7));
    const hit = inSpell[i] && near[i] ? 1 : 0;
    const buckets = [SEASON_OF_MONTH[month - 1]];
    if (month === 6 || month === 7) buckets.push('midsummer');
    if (month === 10 || month === 11) buckets.push('late');
    for (const b of buckets) { tally[b][0] += hit; tally[b][1] += 1; }
  }
  const share = (b) => (tally[b][1] ? tally[b][0] / tally[b][1] : 0);
  const occupancy = { winter: share('winter'), spring: share('spring'), summer: share('summer'), autumn: share('autumn') };

  const qDays = qd.reduce((a, b) => a + b, 0);
  let status;
  if (qDays < P.MIN_QDAYS_TO_CHART || spells.length === 0) {
    status = 'occasional';
  } else {
    const { winter: w, spring: sp, summer: su, autumn: au } = occupancy;
    const midsummer = share('midsummer');
    const late = share('late');
    if (Math.min(w, sp, su, au) >= 0.5) status = 'resident';
    else if (w < 0.15 && midsummer >= 0.5 && late < 0.1) status = 'summer_visitor';
    else if (w >= 0.4 && su < 0.15) status = 'winter_visitor';
    else if (w < 0.15 && midsummer < 0.5 && Math.max(sp, au, su) >= 0.2) status = 'passage_migrant';
    else if ([w, sp, su, au].filter((x) => x >= 0.25).length >= 3) status = 'resident'; // heard in 3+ seasons
    else status = 'irregular';
  }

  const present = [];
  let total = 0;
  for (let i = 0; i < N; i++) if (all[i] > 0) { present.push(i); total += all[i]; }
  const isolated = present.filter((i) => !inSpell[i]);

  return {
    status,
    statusLabel: STATUS_LABELS[status],
    detections: total,
    daysHeard: present.length,
    qualifyingDays: qDays,
    firstRecord: present.length ? dates[present[0]] : null,
    lastRecord: present.length ? dates[present[present.length - 1]] : null,
    spells: spells.map(({ s, e, nq }) => ({ arrival: dates[s], departure: dates[e], qualifyingDays: nq })),
    mainSeasons: cores.map(([s, e]) => ({ start: dates[s], end: dates[e] })),
    peak: peakV > 0 ? { date: dates[peakI], sevenDayTotal: peakV } : null,
    isolatedRecords: isolated.map((i) => ({ date: dates[i], detections: all[i] })),
    strayClusters: clusters.map(({ s, e, nq }) => ({ start: dates[s], end: dates[e], qualifyingDays: nq })),
    occupancy,
  };
}

/**
 * Daily series for every species from species_day (shown species-days), over [start, end]
 * (default: all data). `unfiltered` reads species_day_all instead, which includes held-back
 * days: the likelihood score's garden input uses it, so the filter never feeds on itself.
 * Returns { dates, species: Map(sci -> { com, all, conf }) }.
 */
export function loadSeries({ start, end, sciName, unfiltered = false, app = getAppDatabase() } = {}) {
  const table = unfiltered ? 'species_day_all' : 'species_day';
  const bounds = app.prepare(`SELECT MIN(date) AS lo, MAX(date) AS hi FROM ${table}`).get();
  if (!bounds?.lo) return { dates: [], species: new Map() };
  const lo = start && start > bounds.lo ? start : bounds.lo;
  const hi = end && end < bounds.hi ? end : bounds.hi;
  const dates = dateRange(lo, hi);
  const index = new Map(dates.map((d, i) => [d, i]));
  const species = new Map();
  const rows = sciName
    ? app.prepare(`SELECT date, sci_name, com_name, n, n_conf FROM ${table} WHERE sci_name = ? AND date BETWEEN ? AND ?`).iterate(sciName, lo, hi)
    : app.prepare(`SELECT date, sci_name, com_name, n, n_conf FROM ${table} WHERE date BETWEEN ? AND ?`).iterate(lo, hi);
  for (const r of rows) {
    let s = species.get(r.sci_name);
    if (!s) {
      s = { com: r.com_name, all: new Array(dates.length).fill(0), conf: new Array(dates.length).fill(0) };
      species.set(r.sci_name, s);
    }
    const i = index.get(r.date);
    s.all[i] = r.n;
    s.conf[i] = r.n_conf;
  }
  return { dates, species };
}

let cache = null;

/**
 * Phenology for every species, most-detected first. Cached until the derived tables change.
 * Thresholds other than the defaults bypass the cache.
 */
export function getPhenology(params = {}) {
  const custom = Object.keys(params).length > 0;
  if (!custom && cache && cache.generation === derivedGeneration()) return cache.result;

  const { dates, species } = loadSeries();
  const out = [];
  for (const [sci, s] of species) {
    out.push({ scientificName: sci, commonName: s.com, ...analyseSpecies(dates, s.all, s.conf, params) });
  }
  out.sort((a, b) => b.detections - a.detections);
  const result = {
    params: { ...DEFAULT_PARAMS, ...params },
    range: { start: dates[0] ?? null, end: dates[dates.length - 1] ?? null },
    species: out,
  };
  if (!custom) cache = { generation: derivedGeneration(), result };
  return result;
}
