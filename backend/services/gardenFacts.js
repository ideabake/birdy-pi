/**
 * Garden facts: short, sayable things about this garden for family and neighbours (Insights page).
 *
 * Deterministic templates over the derived tables and phenology, so every number is exact; no LLM.
 * Windows end on the last complete day (`end`), like the rest of Insights.
 *
 * Guarding against misidentifications: facts about a species only use species with a settled spell in
 * phenology (not one-off or isolated records). The eBird filter isn't used: it only knows recent weeks,
 * so it would drop the summer's Swifts in November. Counts of "species" use species heard on 3+ days.
 *
 * Supporting lines come from config/birdKnowledge.json and are attached only when the garden's own
 * status for the species matches the entry, so they back up the data and never contradict it.
 */

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAppDatabase } from './appDb.js';
import { median } from '../utils/stats.js';
import { addDays } from '../utils/localDate.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHOW = 6;
const MIN_SPECIES_DAYS = 3;
const NIGHT_END_HOUR = 4;      // 00:00–03:59
const MIN_MONTH_DAYS = 20;     // a month needs this many recorded days to be compared

const nf = (n) => Math.round(n).toLocaleString('en-GB');
/** 2.4 → "2.4 times", 15.02 → "15 times", 2 → "twice" */
export const times = (x) => (x >= 1.95 && x < 2.05 ? 'twice' : `${x >= 10 ? Math.round(x) : x.toFixed(1)} times`);
const fmtDay = (d) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const fmtDate = (d) => `${fmtDay(d)} ${d.slice(0, 4)}`;
const clock = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(Math.round(min % 60)).padStart(2, '0')}`;
const daysBetween = (a, b) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;

/** "Eurasian Blue Tit" → "Blue Tit" */
export const shortName = (n) => n.replace(/^(Eurasian|European|Common|Northern) /, '');
/** "Goldfinch" → "Goldfinches", "Swift" → "Swifts", "Greylag Goose" → "Greylag Geese" */
export function plural(name) {
  const n = shortName(name);
  if (/Goose$/.test(n)) return n.replace(/Goose$/, 'Geese');
  if (/(ch|sh|s|x)$/.test(n)) return `${n}es`;
  return `${n}s`;
}
/** "A, B and C" */
const list = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

let knowledge = null;
function supportFor(sci, status) {
  knowledge ??= (() => { try { return JSON.parse(readFileSync(join(__dirname, '..', 'config', 'birdKnowledge.json'), 'utf8')); } catch { return {}; } })();
  const k = knowledge[sci];
  return k && k.status === status ? k.fact : undefined;
}

/**
 * @param {{ end: string, pheno: object, justArrived?: Array, moversUp?: Array }} ctx
 * @returns {{ shown: Array, more: Array }}
 */
export function buildGardenFacts({ end, pheno, justArrived = [], moversUp = [] }) {
  const app = getAppDatabase();
  const bySci = new Map(pheno.species.map((p) => [p.scientificName, p]));
  const settled = (sci) => (bySci.get(sci)?.spells?.length ?? 0) > 0;

  const days = app.prepare('SELECT date, n, chorus_onset_min AS onset, sunrise_min AS sunrise FROM day_summary WHERE date <= ? ORDER BY date').all(end);
  if (!days.length) return { shown: [], more: [] };
  const start = days[0].date;
  const recordDays = days.length;

  const totals = app.prepare(`SELECT sci_name AS sci, com_name AS com, SUM(n) AS n, COUNT(*) AS days
    FROM species_day WHERE date <= ? GROUP BY sci_name`).all(end);
  const facts = [];

  // ---- the scale of it ----
  const total = days.reduce((t, d) => t + d.n, 0);
  const speciesCount = totals.filter((t) => t.days >= MIN_SPECIES_DAYS).length;
  facts.push({
    id: 'scale', kind: 'scale', score: 10,
    headline: `${nf(total)} bird calls, ${speciesCount} kinds of bird`,
    detail: `Logged by the garden microphone since ${fmtDate(start)}, counting birds heard on at least ${MIN_SPECIES_DAYS} days.`,
  });

  // ---- the loudest regular ----
  const regulars = totals.filter((t) => settled(t.sci)).sort((a, b) => b.n - a.n);
  const top = regulars[0];
  if (top) {
    const p = bySci.get(top.sci);
    facts.push({
      id: 'loudest', kind: 'loudest', score: 9, species: { scientificName: top.sci, commonName: top.com },
      headline: `${plural(top.com)} are heard about ${nf(top.n / recordDays)} times a day`,
      detail: `${nf(top.n)} times in all, on ${top.days === recordDays ? `every one of the ${recordDays}` : `${top.days} of the ${recordDays}`} days since ${fmtDate(start)}. No bird is heard more.`,
      support: supportFor(top.sci, p?.status),
    });
  }

  // ---- never missed a day ----
  let everyDay = regulars.filter((t) => t.days === recordDays);
  let nearly = false;
  if (!everyDay.length) { everyDay = regulars.filter((t) => t.days >= 0.95 * recordDays); nearly = true; }
  if (everyDay.length) {
    const names = everyDay.slice(0, 5).map((t) => shortName(t.com));
    facts.push({
      id: 'every-day', kind: 'every-day', score: 7,
      headline: everyDay.length === 1
        ? `${plural(everyDay[0].com)} have been heard ${nearly ? 'almost ' : ''}every single day`
        : `${everyDay.length} kinds of bird have been heard ${nearly ? 'almost ' : ''}every single day`,
      detail: everyDay.length === 1
        ? `On ${everyDay[0].days} of the ${recordDays} days since ${fmtDate(start)}.`
        : `${list(names)}${everyDay.length > 5 ? ' and more' : ''}: ${nearly ? 'on at least 95% of' : 'on all'} ${recordDays} days since ${fmtDate(start)}.`,
    });
  }

  // ---- a summer visitor's short stay ----
  const sumSpecies = app.prepare('SELECT COALESCE(SUM(n), 0) AS n FROM species_day WHERE sci_name = ? AND date BETWEEN ? AND ?');
  const summer = pheno.species
    .filter((p) => p.status === 'summer_visitor' && p.spells.length)
    .map((p) => ({ p, spell: [...p.spells].sort((a, b) => daysBetween(b.arrival, b.departure) - daysBetween(a.arrival, a.departure))[0] }))
    .filter(({ spell }) => daysBetween(spell.departure, end) > 7)   // the stay is over
    .sort((a, b) => b.p.detections - a.p.detections)[0];
  if (summer) {
    const { p, spell } = summer;
    const stay = daysBetween(spell.arrival, spell.departure) + 1;
    const n = sumSpecies.get(p.scientificName, spell.arrival, spell.departure).n;
    facts.push({
      id: 'summer-stay', kind: 'summer-stay', score: 9, species: { scientificName: p.scientificName, commonName: p.commonName },
      headline: `${plural(p.commonName)} stayed for just ${stay} days`,
      detail: `They arrived on ${fmtDay(spell.arrival)} and were gone after ${fmtDay(spell.departure)}, calling ${nf(n)} times in between.`,
      support: supportFor(p.scientificName, p.status),
    });
  }

  // ---- winter visitors back this season ----
  const winter = pheno.species
    .filter((p) => p.status === 'winter_visitor')
    .map((p) => ({ p, spell: p.spells.find((s) => daysBetween(s.arrival, end) <= 120 && daysBetween(s.departure, end) <= 7 && [8, 9, 10, 11, 12].includes(Number(s.arrival.slice(5, 7)))) }))
    .filter((x) => x.spell)
    .sort((a, b) => b.p.detections - a.p.detections);
  if (winter.length) {
    const lead = winter[0];
    const others = winter.slice(1, 4).map((w) => plural(w.p.commonName));
    facts.push({
      id: 'winter-back', kind: 'winter-back', score: daysBetween(lead.spell.arrival, end) <= 60 ? 9 : 6,
      species: { scientificName: lead.p.scientificName, commonName: lead.p.commonName },
      headline: `${plural(lead.p.commonName)} are back for the winter`,
      detail: `Settled in since ${fmtDay(lead.spell.arrival)}${others.length ? `, along with ${list(others)}` : ''}.`,
      support: supportFor(lead.p.scientificName, lead.p.status),
    });
  }

  // ---- the record day ----
  const record = days.reduce((a, b) => (b.n > a.n ? b : a));
  facts.push({
    id: 'record-day', kind: 'record-day', score: 8.5,
    headline: `${nf(record.n)} calls in a single day`,
    detail: `The record, on ${fmtDate(record.date)}: one every ${Math.round(86_400 / record.n)} seconds, around the clock.`,
  });

  // ---- busiest month against the quietest ----
  const months = new Map();
  for (const d of days) {
    const m = d.date.slice(0, 7);
    const v = months.get(m) ?? { days: 0, n: 0 };
    v.days++; v.n += d.n;
    months.set(m, v);
  }
  const full = [...months].filter(([, v]) => v.days >= MIN_MONTH_DAYS).map(([m, v]) => ({ m, perDay: v.n / v.days }));
  if (full.length >= 2) {
    const busy = full.reduce((a, b) => (b.perDay > a.perDay ? b : a));
    const quiet = full.reduce((a, b) => (b.perDay < a.perDay ? b : a));
    const name = (m) => MONTHS[Number(m.slice(5)) - 1];
    facts.push({
      id: 'busiest-month', kind: 'busiest-month', score: 7,
      headline: `In ${name(busy.m)}, a bird was heard every ${Math.round(86_400 / busy.perDay)} seconds`,
      detail: `${name(busy.m)} averaged ${nf(busy.perDay)} calls a day, ${(busy.perDay / quiet.perDay).toFixed(1)} times as many as ${name(quiet.m)} (${nf(quiet.perDay)}).`,
    });
  }

  // ---- the night shift ----
  const night = app.prepare(`SELECT sci_name AS sci, SUM(n) AS n FROM species_hour WHERE hour < ? AND week_start <= ? GROUP BY sci_name`)
    .all(NIGHT_END_HOUR, end)
    .filter((r) => settled(r.sci) && r.n >= 3)
    .sort((a, b) => b.n - a.n);
  if (night.length >= 3) {
    const lead = night[0];
    const p = bySci.get(lead.sci);
    facts.push({
      id: 'night', kind: 'night', score: 7, species: { scientificName: lead.sci, commonName: p.commonName },
      headline: `${night.length} kinds of bird call in the middle of the night`,
      detail: `Heard between midnight and 4 am. ${plural(p.commonName)} are the night owls here, with ${nf(lead.n)} night-time calls.`,
      support: supportFor(lead.sci, p.status),
    });
  }

  // ---- the most varied day ----
  const varied = app.prepare(`SELECT date, sci_name AS sci FROM species_day WHERE date <= ?`).all(end)
    .filter((r) => settled(r.sci))
    .reduce((m, r) => m.set(r.date, (m.get(r.date) ?? 0) + 1), new Map());
  const bestVaried = [...varied].reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0]);
  if (bestVaried[1]) {
    facts.push({
      id: 'varied-day', kind: 'varied-day', score: 6,
      headline: `${bestVaried[1]} different birds in one day`,
      detail: `The most varied day so far was ${fmtDate(bestVaried[0])}.`,
    });
  }

  // ---- the earliest dawn chorus (a 7-day median, so one night call can't set it) ----
  const onsets = days.filter((d) => d.onset != null);
  let earliest = null;
  for (let i = 0; i + 7 <= onsets.length; i++) {
    const win = onsets.slice(i, i + 7);
    if (daysBetween(win[0].date, win[6].date) > 10) continue;
    const m = median(win.map((d) => d.onset));
    if (!earliest || m < earliest.m) earliest = { m, date: win[3].date, sunrise: median(win.map((d) => d.sunrise)) };
  }
  if (earliest) {
    facts.push({
      id: 'earliest-chorus', kind: 'earliest-chorus', score: 6,
      headline: `The dawn chorus starts as early as ${clock(earliest.m)}`,
      detail: `Typical start in the week around ${fmtDay(earliest.date)}, about ${Math.round(earliest.sunrise - earliest.m)} minutes before sunrise.`,
    });
  }

  // ---- something fresh this fortnight ----
  const shownSpecies = new Set(facts.map((f) => f.species?.scientificName).filter(Boolean));
  const arrival = justArrived.find((a) => daysBetween(a.date, end) <= 14 && !shownSpecies.has(a.scientificName) && settled(a.scientificName));
  const mover = moversUp.find((m) => !m.nearZeroBase && m.log2 >= 1 && !shownSpecies.has(m.scientificName) && settled(m.scientificName));
  if (arrival) {
    facts.push({
      id: 'fresh', kind: 'fresh', score: 0, fresh: true, species: { scientificName: arrival.scientificName, commonName: arrival.commonName },
      headline: `New this fortnight: ${plural(arrival.commonName)}`,
      detail: `Settled in from ${fmtDay(arrival.date)}.`,
      support: supportFor(arrival.scientificName, arrival.status),
    });
  } else if (mover) {
    facts.push({
      id: 'fresh', kind: 'fresh', score: 0, fresh: true, species: { scientificName: mover.scientificName, commonName: mover.commonName },
      headline: `${plural(mover.commonName)} are ${times(2 ** mover.log2)} as busy as usual`,
      detail: `${nf(mover.recent)} calls a week over the last fortnight, against a usual ${nf(mover.base)}.`,
    });
  }

  // One per kind (they already are), best first, the fresh one last among those shown
  const ranked = facts.filter((f) => !f.fresh).sort((a, b) => b.score - a.score);
  const fresh = facts.find((f) => f.fresh);
  const shown = fresh ? [...ranked.slice(0, SHOW - 1), fresh] : ranked.slice(0, SHOW);
  const more = ranked.filter((f) => !shown.includes(f));
  const clean = ({ score, fresh: _f, ...f }) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined));
  return { shown: shown.map(clean), more: more.map(clean) };
}
