/**
 * Derived tables in app.db, built from birds.db (which is only ever read).
 *
 *   species_day_all  one row per date and species, every species BirdNET reported: all
 *                    detections (n), those >= MIN_CONF (n_conf), best confidence, and the
 *                    likelihood score with whether it is shown (services/likelihood.js)
 *   species_day      VIEW of the shown rows of species_day_all: what every chart and page reads
 *   species_hour     detections per Monday-start week, species and clock hour (shown only)
 *   day_summary      per date: totals, dawn-chorus onset, sunrise, first voice (shown only)
 *
 * Every chart and the phenology module read these instead of scanning ~800k raw rows.
 * Past days don't change, so a refresh rebuilds only days after `built_through` plus the
 * last RECENT_DAYS (today is partial, and the sync can deliver yesterday's last minutes after
 * midnight). The first refresh, or one after DERIVED_VERSION / MIN_CONF / the likelihood key
 * changes (scoring version, config/ukStatus.json, your overrides, a completed eBird backfill),
 * rebuilds and rescores all.
 */

import { getDatabase } from '../db.js';
import { getAppDatabase } from './appDb.js';
import { localDate, addDays } from '../utils/localDate.js';
import { sunTimes } from '../utils/sun.js';
import { MIN_CONF } from './derivedConstants.js';
import { analyseSpecies, loadSeries } from './phenology.js';
import { createScorer, gardenStateFn, likelihoodKey } from './likelihood.js';

export { MIN_CONF };

// Bump when a table definition or the meaning of a column changes: forces a full rebuild
export const DERIVED_VERSION = 2;
// Days rebuilt on every refresh, ending today
const RECENT_DAYS = 2;
// Dawn chorus onset: first window of CHORUS_WINDOW_MIN minutes after 02:00 holding
// CHORUS_MIN_DETECTIONS detections
const CHORUS_WINDOW_MIN = 15;
const CHORUS_MIN_DETECTIONS = 5;
const REFRESH_MS = 60_000;

let generation = 0;

function ensureSchema(app) {
  // Version 1 had species_day as a table; it is now a view over species_day_all
  const existing = app.prepare("SELECT type FROM sqlite_master WHERE name = 'species_day'").get();
  if (existing?.type === 'table') app.exec('DROP TABLE species_day');
  app.exec(`
    CREATE TABLE IF NOT EXISTS species_day_all (
      date TEXT NOT NULL, sci_name TEXT NOT NULL, com_name TEXT NOT NULL,
      n INTEGER NOT NULL, n_conf INTEGER NOT NULL, max_conf REAL NOT NULL,
      likelihood INTEGER, shown INTEGER NOT NULL DEFAULT 1, why TEXT,
      PRIMARY KEY (date, sci_name)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS idx_species_day_all_sci ON species_day_all (sci_name, date);
    CREATE INDEX IF NOT EXISTS idx_species_day_all_held ON species_day_all (shown, date);
    CREATE VIEW IF NOT EXISTS species_day AS
      SELECT date, sci_name, com_name, n, n_conf FROM species_day_all WHERE shown = 1;
    CREATE TABLE IF NOT EXISTS species_hour (
      week_start TEXT NOT NULL, sci_name TEXT NOT NULL, hour INTEGER NOT NULL, n INTEGER NOT NULL,
      PRIMARY KEY (week_start, sci_name, hour)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS day_summary (
      date TEXT PRIMARY KEY, n INTEGER NOT NULL, species INTEGER NOT NULL,
      chorus_onset_min REAL, sunrise_min REAL, sunset_min REAL,
      first_voice TEXT, first_voice_sci TEXT
    );
    CREATE TABLE IF NOT EXISTS derived_meta (key TEXT PRIMARY KEY, value TEXT);
  `);
}

/** Monday on or before a YYYY-MM-DD date. */
export function weekStart(dateStr) {
  const dow = (new Date(`${dateStr}T12:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  return addDays(dateStr, -dow);
}

function toMinutes(time) {
  const [h, m, s] = time.split(':').map(Number);
  return h * 60 + m + (s || 0) / 60;
}

/**
 * Dawn chorus onset from one morning's detections ({ min, com, sci } sorted by time):
 * the start of the first CHORUS_WINDOW_MIN-minute window holding CHORUS_MIN_DETECTIONS.
 */
export function chorusOnset(morning) {
  const k = CHORUS_MIN_DETECTIONS - 1;
  for (let i = 0; i + k < morning.length; i++) {
    if (morning[i + k].min - morning[i].min <= CHORUS_WINDOW_MIN) return morning[i];
  }
  return null;
}

function readMeta(app) {
  return Object.fromEntries(app.prepare('SELECT key, value FROM derived_meta').all().map((r) => [r.key, r.value]));
}

/**
 * Score every row of species_day_all dated [from, to], using each species' unfiltered series
 * and spells for the garden input. Returns the Set of held-back "date|sci" keys in the range.
 */
function scoreRange(app, from, to) {
  const score = createScorer(app);
  const { dates, species } = loadSeries({ unfiltered: true, app });
  const garden = new Map();
  for (const [sci, s] of species) {
    const { spells } = analyseSpecies(dates, s.all, s.conf);
    garden.set(sci, gardenStateFn(dates, s.conf, spells));
  }
  const update = app.prepare('UPDATE species_day_all SET likelihood = ?, shown = ?, why = ? WHERE date = ? AND sci_name = ?');
  const held = new Set();
  for (const r of app.prepare('SELECT date, sci_name, com_name, n, max_conf FROM species_day_all WHERE date BETWEEN ? AND ?').all(from, to)) {
    const g = garden.get(r.sci_name)?.(r.date) ?? 'none';
    const s = score(r.sci_name, r.com_name, r.date, { n: r.n, maxConf: r.max_conf, garden: g });
    update.run(s.score, s.shown ? 1 : 0, JSON.stringify({ ...s.parts, band: s.band, reason: s.reason }), r.date, r.sci_name);
    if (!s.shown) held.add(`${r.date}|${r.sci_name}`);
  }
  return held;
}

/**
 * Bring the derived tables up to date. Returns what was rebuilt, or null if birds.db is empty.
 * Synchronous: a full rebuild takes a second or two, a routine refresh a few tens of milliseconds.
 */
export function refreshDerived({ full = false } = {}) {
  const started = Date.now();
  const birds = getDatabase();
  const app = getAppDatabase();
  ensureSchema(app);

  const meta = readMeta(app);
  const key = likelihoodKey(app);
  const stale = meta.version !== String(DERIVED_VERSION) || meta.min_conf !== String(MIN_CONF) || meta.likelihood_key !== key;
  const bounds = birds.prepare('SELECT MIN(Date) AS lo, MAX(Date) AS hi FROM detections').get();
  if (!bounds?.lo) return null;

  const today = localDate();
  const recentFrom = addDays(today, -(RECENT_DAYS - 1));
  let from = (!full && !stale && meta.built_through) ? addDays(meta.built_through, 1) : bounds.lo;
  if (from > recentFrom) from = recentFrom;
  const to = bounds.hi > today ? bounds.hi : today;
  const weekFrom = weekStart(from);
  const rebuildAll = full || stale;

  const dayRows = birds.prepare(`
    SELECT Date AS date, Sci_Name AS sci, MAX(Com_Name) AS com, COUNT(*) AS n, SUM(Confidence >= ?) AS nc,
      MAX(Confidence) AS mc
    FROM detections WHERE Date BETWEEN ? AND ?
    GROUP BY Date, Sci_Name
  `).all(MIN_CONF, from, to);

  // species_hour rows: whole weeks, so a week that started before `from` is recomputed completely.
  // Both are streamed inside the app.db transaction below (birds.db is a separate connection).
  const hourRows = () => birds.prepare(`
    SELECT Date AS date, Sci_Name AS sci, CAST(substr(Time, 1, 2) AS INTEGER) AS hour, COUNT(*) AS n
    FROM detections WHERE Date BETWEEN ? AND ?
    GROUP BY Date, Sci_Name, hour
  `).iterate(weekFrom, to);
  const morningRows = () => birds.prepare(`
    SELECT Date AS date, Time AS time, Com_Name AS com, Sci_Name AS sci FROM detections
    WHERE Date BETWEEN ? AND ? AND Time >= '02:00:00' AND Time < '12:00:00'
    ORDER BY Date, Time
  `).iterate(from, to);

  let heldCount = 0;
  const write = app.transaction(() => {
    if (rebuildAll) {
      app.exec('DELETE FROM species_day_all; DELETE FROM species_hour; DELETE FROM day_summary;');
    } else {
      app.prepare('DELETE FROM species_day_all WHERE date >= ?').run(from);
      app.prepare('DELETE FROM species_hour WHERE week_start >= ?').run(weekFrom);
      app.prepare('DELETE FROM day_summary WHERE date >= ?').run(from);
    }
    const insDay = app.prepare('INSERT INTO species_day_all (date, sci_name, com_name, n, n_conf, max_conf) VALUES (?, ?, ?, ?, ?, ?)');
    for (const r of dayRows) insDay.run(r.date, r.sci, r.com, r.n, r.nc, r.mc);

    // Likelihood for the new rows; held-back species-days are left out of everything below.
    // Weeks that began before `from` need the held flags of their earlier days too.
    const held = scoreRange(app, from, to);
    heldCount = held.size;
    if (weekFrom < from) {
      for (const r of app.prepare('SELECT date, sci_name FROM species_day_all WHERE shown = 0 AND date BETWEEN ? AND ?').iterate(weekFrom, addDays(from, -1))) {
        held.add(`${r.date}|${r.sci_name}`);
      }
    }
    const isHeld = (date, sci) => held.has(`${date}|${sci}`);

    const hourAgg = new Map();
    for (const r of hourRows()) {
      if (isHeld(r.date, r.sci)) continue;
      const k = `${weekStart(r.date)}|${r.sci}|${r.hour}`;
      hourAgg.set(k, (hourAgg.get(k) || 0) + r.n);
    }
    const insHour = app.prepare('INSERT INTO species_hour (week_start, sci_name, hour, n) VALUES (?, ?, ?, ?)');
    for (const [k, n] of hourAgg) {
      const [week, sci, hour] = k.split('|');
      insHour.run(week, sci, Number(hour), n);
    }

    const days = new Map();
    for (const r of dayRows) {
      if (isHeld(r.date, r.sci)) continue;
      const d = days.get(r.date) || { n: 0, species: 0 };
      d.n += r.n;
      d.species += 1;
      days.set(r.date, d);
    }
    let curDate = null;
    let morning = [];
    const finishMorning = () => {
      if (!curDate) return;
      const onset = chorusOnset(morning);
      const d = days.get(curDate);
      if (d && onset) Object.assign(d, { onset: onset.min, firstVoice: onset.com, firstVoiceSci: onset.sci });
    };
    for (const r of morningRows()) {
      if (r.date !== curDate) {
        finishMorning();
        curDate = r.date;
        morning = [];
      }
      if (!isHeld(r.date, r.sci)) morning.push({ min: toMinutes(r.time), com: r.com, sci: r.sci });
    }
    finishMorning();

    const insSummary = app.prepare(`INSERT INTO day_summary
      (date, n, species, chorus_onset_min, sunrise_min, sunset_min, first_voice, first_voice_sci)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const [date, d] of days) {
      const sun = sunTimes(date);
      insSummary.run(date, d.n, d.species, d.onset ?? null, sun.sunrise, sun.sunset, d.firstVoice ?? null, d.firstVoiceSci ?? null);
    }
    const setMeta = app.prepare('INSERT OR REPLACE INTO derived_meta (key, value) VALUES (?, ?)');
    const builtThrough = addDays(recentFrom, -1);
    setMeta.run('built_through', builtThrough < to ? builtThrough : addDays(to, -1));
    setMeta.run('version', String(DERIVED_VERSION));
    setMeta.run('min_conf', String(MIN_CONF));
    setMeta.run('likelihood_key', key);
    setMeta.run('refreshed_at', new Date().toISOString());
  });
  write();
  generation++;

  return { from, to, full: rebuildAll, speciesDays: dayRows.length, held: heldCount, ms: Date.now() - started };
}

/** Increments on every refresh; caches built on the derived tables compare against it. */
export function derivedGeneration() {
  return generation;
}

/**
 * Refresh now, then every minute (keeps up with the 60 s birds.db sync). `afterRefresh` runs
 * after each successful refresh (notifications, on the scheduler instance only).
 */
export function startDerivedRefresh(afterRefresh = null) {
  const run = () => {
    try {
      const r = refreshDerived();
      if (r?.full) console.log(`[Derived] Full rebuild ${r.from}..${r.to}: ${r.speciesDays} species-days (${r.held} held back) in ${r.ms} ms`);
    } catch (error) {
      console.error('[Derived] Refresh failed:', error.message);
      return;
    }
    if (!afterRefresh) return;
    try {
      afterRefresh();
    } catch (error) {
      console.error('[Derived] After-refresh hook failed:', error.message);
    }
  };
  run();
  setInterval(run, REFRESH_MS).unref();
}
