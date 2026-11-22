/**
 * Your own sightings: a bird one of the family saw with their own eyes, logged from the
 * "Spotted" button (Today hero card, species page). Stored in app.db `sightings`; birds.db is
 * never touched. A sighting also counts for the likelihood filter: a species seen on a day is
 * shown that day (services/likelihood.js, createScorer).
 *
 * Who can spot is spotters.json in the data folder (written by the setup wizard and Settings): { spotters: [{ id, name, avatar, child? }] }, avatar a path
 * under frontend/public (e.g. "/avatars/kit.jpg") or null for an initial. "child": true gives
 * that person the picture-only Learning rounds (services/learning).
 */

import { readFileSync, statSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { createHash } from 'crypto';
import { getAppDatabase } from './appDb.js';
import { localDate, localTime } from '../utils/localDate.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SPOTTERS_PATH = process.env.SPOTTERS_PATH || join(__dirname, '..', 'data', 'spotters.json');

let spottersCache = null;
/** The people who can log a sighting, re-read when the file changes. */
export function getSpotters() {
  let mtime = 0;
  try { mtime = statSync(SPOTTERS_PATH).mtimeMs; } catch { return []; }
  if (spottersCache?.mtime === mtime) return spottersCache.value;
  let value = [];
  try {
    const parsed = JSON.parse(readFileSync(SPOTTERS_PATH, 'utf-8'));
    value = (parsed.spotters ?? []).filter((s) => s && typeof s.id === 'string' && typeof s.name === 'string')
      .map((s) => ({ id: s.id, name: s.name, avatar: typeof s.avatar === 'string' ? s.avatar : null, child: s.child === true }));
  } catch (error) {
    console.error('[Sightings] spotters.json is not valid JSON:', error.message);
  }
  spottersCache = { mtime, value };
  return value;
}

export function ensureSightingsSchema(app = getAppDatabase()) {
  app.exec(`CREATE TABLE IF NOT EXISTS sightings (
      id INTEGER PRIMARY KEY, sci_name TEXT NOT NULL, com_name TEXT,
      date TEXT NOT NULL, time TEXT NOT NULL, spotters TEXT NOT NULL,
      note TEXT, count INTEGER, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sightings_sci ON sightings (sci_name, date);`);
}

const toApi = (r) => {
  let spotters = [];
  try { spotters = JSON.parse(r.spotters); } catch { /* keep empty */ }
  return {
    id: r.id,
    scientificName: r.sci_name,
    commonName: r.com_name,
    date: r.date,
    time: r.time,
    spotters,
    note: r.note,
    count: r.count,
    createdAt: r.created_at,
  };
};

export function getSighting(id, app = getAppDatabase()) {
  ensureSightingsSchema(app);
  const r = app.prepare('SELECT * FROM sightings WHERE id = ?').get(id);
  return r ? toApi(r) : null;
}

/** Log a sighting; date and time default to now (local). Returns the stored row. */
export function addSighting({ scientificName, commonName = null, spotters, date, time, note = null, count = null }, app = getAppDatabase()) {
  ensureSightingsSchema(app);
  const now = new Date();
  const info = app.prepare(`INSERT INTO sightings (sci_name, com_name, date, time, spotters, note, count, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
    scientificName, commonName, date ?? localDate(now), time ?? localTime(now).slice(0, 5),
    JSON.stringify(spotters), note, count, now.toISOString(),
  );
  return getSighting(info.lastInsertRowid, app);
}

/** Change some fields of a sighting. Returns the updated row, or null if there is none. */
export function updateSighting(id, fields, app = getAppDatabase()) {
  ensureSightingsSchema(app);
  const cols = { spotters: 'spotters', note: 'note', count: 'count', date: 'date', time: 'time' };
  const sets = [];
  const values = [];
  for (const [key, col] of Object.entries(cols)) {
    if (fields[key] === undefined) continue;
    sets.push(`${col} = ?`);
    values.push(key === 'spotters' ? JSON.stringify(fields[key]) : fields[key]);
  }
  if (sets.length) app.prepare(`UPDATE sightings SET ${sets.join(', ')} WHERE id = ?`).run(...values, id);
  return getSighting(id, app);
}

export function deleteSighting(id, app = getAppDatabase()) {
  ensureSightingsSchema(app);
  return app.prepare('DELETE FROM sightings WHERE id = ?').run(id).changes > 0;
}

/** One species' sightings, newest first (or every species' when sci is null). */
export function listSightings(sci = null, { limit = 500 } = {}, app = getAppDatabase()) {
  ensureSightingsSchema(app);
  const rows = sci
    ? app.prepare('SELECT * FROM sightings WHERE sci_name = ? ORDER BY date DESC, time DESC, id DESC LIMIT ?').all(sci, limit)
    : app.prepare('SELECT * FROM sightings ORDER BY date DESC, time DESC, id DESC LIMIT ?').all(limit);
  return rows.map(toApi);
}

/** Every species-day someone saw, as a Set of "date|sci". */
export function sightedDays(app = getAppDatabase()) {
  ensureSightingsSchema(app);
  return new Set(app.prepare('SELECT DISTINCT date, sci_name FROM sightings').all().map((r) => `${r.date}|${r.sci_name}`));
}

/** Short hash of the sighted species-days, part of the likelihood key. */
export function sightedKey(app = getAppDatabase()) {
  const days = [...sightedDays(app)].sort().join(',');
  return days ? createHash('sha1').update(days).digest('hex').slice(0, 12) : 'none';
}

/**
 * The family league: per spotter, how many sightings they were part of, how many species, and
 * how many species they were first in the family to see (a first counts in the period it
 * happened; a shared first counts for everyone on it). `from` is the first date counted, or null
 * for all time. Ranked by species, then sightings; ties share a rank. Everyone in spotters.json
 * is listed, with zeros if they haven't spotted anything yet.
 */
export function leagueOf(sightings, spotters, { from = null } = {}) {
  const chrono = [...sightings].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) || a.id - b.id);
  const firstOf = new Map();
  for (const s of chrono) if (!firstOf.has(s.scientificName)) firstOf.set(s.scientificName, s);

  const rows = new Map(spotters.map((p) => [p.id, {
    id: p.id, name: p.name, avatar: p.avatar, sightings: 0, species: new Set(), firsts: [], latest: null,
  }]));
  for (const s of chrono) {
    if (from && s.date < from) continue;
    const isFirst = firstOf.get(s.scientificName) === s;
    for (const id of s.spotters) {
      const r = rows.get(id);
      if (!r) continue;
      r.sightings++;
      r.species.add(s.scientificName);
      if (isFirst) r.firsts.push({ scientificName: s.scientificName, commonName: s.commonName, date: s.date });
      r.latest = { scientificName: s.scientificName, commonName: s.commonName, date: s.date, time: s.time };
    }
  }

  const list = [...rows.values()].map((r) => ({ ...r, species: r.species.size, firsts: r.firsts.length, firstSpecies: r.firsts.slice(-3).reverse() }));
  list.sort((a, b) => b.species - a.species || b.sightings - a.sightings || b.firsts - a.firsts);
  let rank = 0;
  list.forEach((r, i) => {
    const prev = list[i - 1];
    if (!prev || prev.species !== r.species || prev.sightings !== r.sightings || prev.firsts !== r.firsts) rank = i + 1;
    r.rank = rank;
  });

  const inPeriod = sightings.filter((s) => !from || s.date >= from);
  return {
    from,
    totals: { sightings: inPeriod.length, species: new Set(inPeriod.map((s) => s.scientificName)).size },
    spotters: list,
  };
}
