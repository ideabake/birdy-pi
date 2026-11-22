/**
 * Seasons model: turns /api/phenology and /api/series/weekly into what the Seasons charts
 * draw, plus their takeaway sentences. Pure functions, unit tested (model.test.js).
 * Definitions: docs/REVIEW.md, Part 2.
 */

import { heatStep } from '../charts/heat';
import { formatDate } from '../charts/format';

export const GROUPS = [
  ['resident', 'Residents', 'heard in three or four seasons'],
  ['summer_visitor', 'Summer visitors', ''],
  ['passage_migrant', 'Passage migrants', ''],
  ['winter_visitor', 'Winter visitors', ''],
  ['irregular', 'Part-year, pattern unclear', 'charted, but fits none of the patterns above'],
];
export const MIGRANTS = ['summer_visitor', 'passage_migrant', 'winter_visitor'];

const DAY = 86_400_000;
const dnum = (d) => Date.parse(`${d}T00:00:00Z`) / DAY;
export const addDays = (d, n) => new Date((dnum(d) + n) * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => dnum(b) - dnum(a);

/** Drop a leading "Eurasian/European/Common/Northern" for compact labels. */
export const shortName = (n) => n.replace(/^(Eurasian|European|Common|Northern) /, '');

export function listJoin(items) {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Is any day of [start, end] inside one of the species' spells? */
function overlapsSpell(spells, start, end) {
  return spells.some((s) => s.arrival <= end && s.departure >= start);
}

/**
 * Garden-year rows: per charted species, one cell per week with its detections per day,
 * whether the week touches a sustained spell, and the ramp step (square-root, against the
 * species' own busiest in-spell week). Weeks with detections but no spell are "isolated".
 */
export function buildGardenYear(pheno, weekly) {
  const { start, end } = pheno.range;
  const weekDays = weekly.weeks.map((w) => {
    const a = w < start ? start : w;
    const e6 = addDays(w, 6);
    const b = e6 > end ? end : e6;
    return Math.max(1, daysBetween(a, b) + 1);
  });
  const totals = new Map(weekly.species.map((s) => [s.scientificName, s.totals]));

  const groups = GROUPS.map(([status, title, note]) => {
    let members = pheno.species.filter((p) => p.status === status);
    members = status === 'resident'
      ? members.sort((a, b) => b.detections - a.detections)
      : members.sort((a, b) => (a.peak?.date ?? '').localeCompare(b.peak?.date ?? ''));
    const rows = members.map((p) => {
      const t = totals.get(p.scientificName) ?? [];
      const cells = weekly.weeks.map((w, i) => {
        const perDay = (t[i] ?? 0) / weekDays[i];
        const inSpell = perDay > 0 && overlapsSpell(p.spells, w, addDays(w, 6));
        return { week: w, total: t[i] ?? 0, perDay, inSpell };
      });
      const max = Math.max(0, ...cells.filter((c) => c.inSpell).map((c) => c.perDay));
      for (const c of cells) c.step = c.inSpell ? heatStep(c.perDay, max) : 0;
      return { ...p, cells };
    });
    return { status, title, note, rows };
  }).filter((g) => g.rows.length > 0);

  const count = (s) => pheno.species.filter((p) => p.status === s).length;
  const title = `${count('resident')} species are heard most of the year; ${count('summer_visitor')} come for summer, `
    + `${count('winter_visitor')} for winter and ${count('passage_migrant')} pass through`;

  const sharpest = pheno.species
    .filter((p) => p.status === 'summer_visitor')
    .sort((a, b) => b.detections - a.detections)[0];
  const subtitle = sharpest
    ? `${shortName(sharpest.commonName)} has the sharpest season: first heard ${formatDate(sharpest.firstRecord)}, `
      + `${sharpest.detections.toLocaleString('en-GB')} detections, last heard ${formatDate(sharpest.lastRecord)}.`
    : '';

  const occasional = pheno.species.filter((p) => p.status === 'occasional');
  return { groups, weeks: weekly.weeks, weekDays, title, subtitle, occasional };
}

/** Is the edge of the data inside this spell? (Arrival or departure not observed.) */
export function spellEdges(spell, range, slack = 6) {
  return {
    sinceStart: daysBetween(range.start, spell.arrival) <= slack,
    stillHere: daysBetween(spell.departure, range.end) <= slack,
  };
}

/**
 * Arrivals timeline: summer visitors, passage migrants and winter visitors, ordered by when
 * their first spell began. Title names the first summer visitor to settle and the longest stay.
 */
export function buildTimeline(pheno) {
  const rows = pheno.species
    .filter((p) => MIGRANTS.includes(p.status) && p.spells.length > 0)
    .sort((a, b) => a.spells[0].arrival.localeCompare(b.spells[0].arrival) || (a.peak?.date ?? '').localeCompare(b.peak?.date ?? ''));

  const stay = (p) => p.spells.reduce((t, s) => t + daysBetween(s.arrival, s.departure) + 1, 0);
  const summer = rows.filter((p) => p.status === 'summer_visitor' && !spellEdges(p.spells[0], pheno.range).sinceStart);
  let title = 'Seasonal visitors this year';
  if (summer.length) {
    const first = [...summer].sort((a, b) => a.spells[0].arrival.localeCompare(b.spells[0].arrival))[0];
    const longest = [...summer].sort((a, b) => stay(b) - stay(a))[0];
    title = `${shortName(first.commonName)} was the first summer visitor to settle (${formatDate(first.spells[0].arrival)}); `
      + `${shortName(longest.commonName)} stayed longest, ${stay(longest)} days`;
  }
  return { rows: rows.map((p) => ({ ...p, stay: stay(p) })), title };
}

/**
 * Sentence and facts for one species' seasonal profile.
 */
export function profileFacts(p, range) {
  if (!p.spells.length) {
    return {
      title: `${shortName(p.commonName)}: too few records to chart a season`,
      tiles: [],
      lowData: `${p.detections.toLocaleString('en-GB')} detection${p.detections === 1 ? '' : 's'} on ${p.daysHeard} day${p.daysHeard === 1 ? '' : 's'}. Listed, not plotted.`,
    };
  }
  const first = p.spells[0];
  const last = p.spells[p.spells.length - 1];
  const a = spellEdges(first, range);
  const z = spellEdges(last, range);
  const name = shortName(p.commonName);

  let title;
  if (p.status === 'resident') {
    title = z.stillHere
      ? `${name} is heard all year, busiest around ${formatDate(p.peak.date)}`
      : `${name} is a resident that has gone quiet: last heard ${formatDate(p.lastRecord)}`;
  } else if (p.status === 'winter_visitor' && p.mainSeasons.length > 1) {
    title = `${name} wintered until ${formatDate(first.departure)} and is back: main season since ${formatDate(p.mainSeasons[p.mainSeasons.length - 1].start)}`;
  } else {
    title = `${name}: sustained from ${formatDate(first.arrival)} to ${z.stillHere ? 'now' : formatDate(last.departure)}, peaking around ${formatDate(p.peak.date)}`;
  }

  const daysEarlier = daysBetween(p.firstRecord, first.arrival);
  const tiles = [
    a.sinceStart
      ? { label: 'Present since', value: 'records began', note: `${formatDate(range.start)}; arrival not observed` }
      : { label: 'Sustained from', value: formatDate(first.arrival), note: daysEarlier > 0 ? `first record ${formatDate(p.firstRecord)}, ${daysEarlier} days earlier` : 'also the first record' },
    { label: 'Peak week', value: formatDate(p.peak.date), note: `${Math.round(p.peak.sevenDayTotal / 7).toLocaleString('en-GB')} detections a day` },
    z.stillHere
      ? { label: 'Still here', value: formatDate(range.end), note: 'departure not yet observed' }
      : { label: 'Sustained until', value: formatDate(last.departure), note: p.lastRecord > last.departure ? `last record ${formatDate(p.lastRecord)}` : 'also the last record' },
    { label: 'Isolated records', value: String(p.isolatedRecords.length), note: p.isolatedRecords.length ? 'outside any sustained spell; possible misidentifications' : 'every record is inside a sustained spell' },
  ];

  const lowTail = p.mainSeasons.some((m) => p.spells.some((s) => m.start >= s.arrival && m.end <= s.departure
    && (daysBetween(s.arrival, m.start) > 21 || daysBetween(m.end, s.departure) > 21)));
  return { title, tiles, lowTail, smallSample: p.detections < 300 };
}

/**
 * Garden vs the county (/api/phenology/county): seasonal species grouped by how the county
 * sees them, ordered by first garden arrival. Each row gets its clearest difference in days:
 * `arrival` / `departure` (positive = later here), from the first pair that has one.
 * Title: the two biggest arrival differences among summer and winter visitors (passage and
 * part-year birds are often flyovers, whose dates say little about the season).
 */
export const COUNTY_GROUPS = [
  ['seasonal', 'Seasonal in the county too'],
  ['yearRound', 'Reported all year in the county'],
  ['rare', 'Hardly reported in the county'],
];

const days = (n) => `${Math.abs(n)} day${Math.abs(n) === 1 ? '' : 's'}`;
export const signedDays = (n) => (n === 0 ? '0 d' : `${n > 0 ? '+' : '−'}${Math.abs(n)} d`);

export function buildCountyCompare(data) {
  const rows = data.species.map((s) => {
    const arrival = s.pairs.find((p) => p.arrivalDays != null)?.arrivalDays ?? null;
    const departure = [...s.pairs].reverse().find((p) => p.departureDays != null)?.departureDays ?? null;
    return { ...s, arrival, departure };
  });
  const byArrival = (a, b) => a.spells[0].arrival.localeCompare(b.spells[0].arrival);
  const groups = COUNTY_GROUPS
    .map(([relation, title]) => ({ relation, title, rows: rows.filter((r) => r.relation === relation).sort(byArrival) }))
    .filter((g) => g.rows.length > 0);

  const timed = rows.filter((r) => ['summer_visitor', 'winter_visitor'].includes(r.status) && r.arrival != null && r.arrival !== 0)
    .sort((a, b) => Math.abs(b.arrival) - Math.abs(a.arrival));
  const yearRound = rows.filter((r) => r.relation === 'yearRound');
  let title = 'How the garden’s seasons line up with the county’s';
  if (timed.length) {
    const [a, b] = timed;
    const word = (r) => (r.arrival > 0 ? 'after' : 'before');
    if (b && word(a) === word(b)) {
      title = `${shortName(a.commonName)} and ${shortName(b.commonName)} settled here ${Math.abs(a.arrival)} and ${days(b.arrival)} ${word(a)} they were regular in the county`;
    } else {
      title = `${shortName(a.commonName)} settled here ${days(a.arrival)} ${word(a)} it was regular in the county`;
    }
  } else if (yearRound.length) {
    title = `${yearRound.length} of the garden’s seasonal birds are reported in the county all year`;
  }
  return { groups, title };
}
