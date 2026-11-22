/**
 * Garden vs the county: each seasonal species' garden spells next to the spells eBird
 * reports give for the whole county over the same dates.
 *
 * The county side uses the garden's own rule (services/phenology.js analyseSpecies): a day
 * counts if the species was reported anywhere in the county (ebird_day, scope 'county'), and
 * a spell is sustained days merged across short gaps. So a difference in dates is a difference
 * in when birds were around, not in how "arrival" was defined. The 15 km 'local' scope is
 * too patchy for this (few checklists away from the lakes), so the county is used.
 *
 * Each species gets a relation:
 *   seasonal   seasonal in the county too: garden spells are paired with county spells and
 *              arrival/departure differences given in days (null where either edge falls at
 *              the edge of the data, so wasn't observed)
 *   yearRound  county spells cover at least YEAR_ROUND_SHARE of the dates (the county
 *              status alone says "resident" for a bird absent all summer)
 *   rare       hardly reported in the county (no county spell)
 *
 * compareSpecies() is pure; getCountyComparison() loads the data, cached until the derived
 * tables or the eBird history change.
 */

import { getAppDatabase } from './appDb.js';
import { analyseSpecies, dateRange, getPhenology, DEFAULT_PARAMS } from './phenology.js';
import { ensureEbirdSchema, matchEbirdName, COUNTY } from './ebirdHistory.js';
import { loadStatusConfig } from './likelihood.js';
import { derivedGeneration } from './derived.js';

export const GARDEN_STATUSES = ['summer_visitor', 'passage_migrant', 'winter_visitor', 'irregular'];
// An arrival or departure this close to the start or end of the data wasn't observed
export const EDGE_SLACK = 6;
export const YEAR_ROUND_SHARE = 0.9;

const DAY = 86_400_000;
const daysBetween = (a, b) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY;

function overlap(a, b) {
  const lo = a.arrival > b.arrival ? a.arrival : b.arrival;
  const hi = a.departure < b.departure ? a.departure : b.departure;
  return lo <= hi ? daysBetween(lo, hi) + 1 : 0;
}

/**
 * Pair each garden spell with the county spell it overlaps most (none if it overlaps none),
 * and give the differences: positive = the garden was later.
 */
export function pairSpells(gardenSpells, countySpells, range, slack = EDGE_SLACK) {
  const atStart = (d) => daysBetween(range.start, d) <= slack;
  const atEnd = (d) => daysBetween(d, range.end) <= slack;
  const matched = gardenSpells.map((g) => {
    let best = null;
    let bestDays = 0;
    for (const c of countySpells) {
      const d = overlap(g, c);
      if (d > bestDays) { best = c; bestDays = d; }
    }
    return best;
  });
  // Several garden spells inside one county spell (spring and autumn passage through a county
  // summer): only the first is compared on arrival and only the last on departure
  return gardenSpells.map((g, i) => {
    const best = matched[i];
    if (!best) return { garden: g, county: null, arrivalDays: null, departureDays: null };
    const first = matched.indexOf(best) === i;
    const last = matched.lastIndexOf(best) === i;
    return {
      garden: g,
      county: { arrival: best.arrival, departure: best.departure },
      arrivalDays: !first || atStart(g.arrival) || atStart(best.arrival) ? null : daysBetween(best.arrival, g.arrival),
      departureDays: !last || atEnd(g.departure) || atEnd(best.departure) ? null : daysBetween(best.departure, g.departure),
    };
  });
}

/**
 * One species: garden phenology entry `p`, county 0/1 reports per date.
 * @returns {{relation, county: {status, spells, daysReported}, pairs}}
 */
export function compareSpecies(p, dates, reported, range, params = DEFAULT_PARAMS) {
  const c = analyseSpecies(dates, reported, reported, params);
  const daysReported = reported.reduce((t, x) => t + (x > 0 ? 1 : 0), 0);
  const covered = c.spells.reduce((t, sp) => t + daysBetween(sp.arrival, sp.departure) + 1, 0);
  const relation = !c.spells.length ? 'rare' : covered >= YEAR_ROUND_SHARE * dates.length ? 'yearRound' : 'seasonal';
  return {
    relation,
    county: {
      status: c.status,
      statusLabel: c.statusLabel,
      spells: c.spells.map(({ arrival, departure }) => ({ arrival, departure })),
      daysReported,
    },
    pairs: relation === 'seasonal' ? pairSpells(p.spells, c.spells, range) : [],
  };
}

let cache = null;

export function getCountyComparison(app = getAppDatabase()) {
  ensureEbirdSchema(app);
  const sig = app.prepare("SELECT COUNT(*) AS n, MAX(fetched_at) AS at FROM ebird_fetched WHERE scope = 'county'").get();
  const key = `${derivedGeneration()}|${sig.n}|${sig.at}`;
  if (cache?.key === key) return cache.result;

  const pheno = getPhenology();
  const { range } = pheno;
  const result = { range, county: COUNTY, effortDays: 0, days: 0, species: [] };
  if (!range.start) return result;

  const dates = dateRange(range.start, range.end);
  const index = new Map(dates.map((d, i) => [d, i]));
  result.days = dates.length;
  result.effortDays = app.prepare("SELECT COUNT(*) AS n FROM ebird_fetched WHERE scope = 'county' AND species > 0 AND date BETWEEN ? AND ?")
    .get(range.start, range.end).n;

  const { aliases } = loadStatusConfig();
  const reportsOf = app.prepare("SELECT date FROM ebird_day WHERE scope = 'county' AND sci_name = ? AND date BETWEEN ? AND ?");
  for (const p of pheno.species) {
    if (!GARDEN_STATUSES.includes(p.status) || !p.spells.length) continue;
    const ebird = matchEbirdName(p.scientificName, p.commonName, aliases);
    if (!ebird) continue;
    const reported = new Array(dates.length).fill(0);
    for (const r of reportsOf.iterate(ebird, range.start, range.end)) reported[index.get(r.date)] = 1;
    result.species.push({
      scientificName: p.scientificName,
      commonName: p.commonName,
      status: p.status,
      statusLabel: p.statusLabel,
      detections: p.detections,
      spells: p.spells.map(({ arrival, departure }) => ({ arrival, departure })),
      ...compareSpecies(p, dates, reported, range),
    });
  }
  cache = { key, result };
  return result;
}
