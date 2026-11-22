/**
 * The Learning curriculum: config/learning.json (units, the child's units, and each species' UK
 * name, sound line, two things to look for and confusion species), narrowed to the species this
 * garden has actually recorded. Fixed, hand-written text: nothing is generated at runtime.
 */

import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { getAppDatabase } from '../appDb.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = join(__dirname, '..', '..', 'config', 'learning.json');

export const SKILLS = ['sound', 'sight'];

let cache = null;
/** { units, childUnits, species: Map(sci → { sci, name, sound, features, confusedWith }) }, re-read when the file changes. */
export function loadCurriculum(path = process.env.LEARNING_CONFIG ?? CONFIG_PATH) {
  const mtime = statSync(path).mtimeMs;
  if (cache?.path === path && cache.mtime === mtime) return cache.value;
  const raw = JSON.parse(readFileSync(path, 'utf-8'));
  const species = new Map(Object.entries(raw.species ?? {}).map(([sci, s]) => [sci, {
    sci,
    name: s.name,
    sound: s.sound ?? null,
    features: Array.isArray(s.features) ? s.features : [],
    confusedWith: (s.confusedWith ?? []).filter((c) => raw.species[c]),
    inat: s.inat ?? sci,
  }]));
  const unitsOf = (list) => (list ?? [])
    .map((u) => ({ id: u.id, title: u.title, blurb: u.blurb ?? null, season: u.season ?? null, species: u.species.filter((sci) => species.has(sci)) }))
    .filter((u) => u.species.length > 0);
  const value = { units: unitsOf(raw.units), childUnits: unitsOf(raw.childUnits), species };
  cache = { path, mtime, value };
  return value;
}

/**
 * What the garden knows about each species it has shown: days heard and the hour it is heard
 * most, and the last day it was heard. Map(sci → { days, peakHour, last }). Empty before the derived tables exist.
 */
export function gardenStats(app = getAppDatabase()) {
  const out = new Map();
  try {
    for (const r of app.prepare('SELECT sci_name AS sci, COUNT(*) AS days, MAX(date) AS last FROM species_day GROUP BY sci_name').all()) {
      out.set(r.sci, { days: r.days, peakHour: null, last: r.last });
    }
    const best = new Map();
    for (const r of app.prepare('SELECT sci_name AS sci, hour, SUM(n) AS n FROM species_hour GROUP BY sci_name, hour').all()) {
      const b = best.get(r.sci);
      if (!b || r.n > b.n) best.set(r.sci, r);
    }
    for (const [sci, b] of best) if (out.has(sci)) out.get(sci).peakHour = b.hour;
  } catch { /* no derived tables yet */ }
  return out;
}

/**
 * The units one person follows, without species the garden has never recorded (when the garden
 * has any data at all). A unit left with fewer than two species is dropped.
 */
export function unitsFor({ child = false } = {}, garden = gardenStats(), curriculum = loadCurriculum()) {
  const list = child ? curriculum.childUnits : curriculum.units;
  if (!garden.size) return list;
  return list
    .map((u) => ({ ...u, species: u.species.filter((sci) => garden.has(sci)) }))
    .filter((u) => u.species.length >= 2);
}
