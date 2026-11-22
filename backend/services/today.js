/**
 * Today against usual (Today page). For a date (default: today in London):
 * - hours: detections per hour, with the median and quartiles of the same hour on the
 *   previous 14 days. Future hours of today are null.
 * - soFar: detections and species up to the current time, against the median of the previous
 *   14 days up to the same clock time (so a partial day is compared fairly).
 * - top: today's five commonest species, each with its hours today and its usual hours.
 * - latest: the most recent detection, how long ago, and whether it is notable.
 * - chorus: dawn-chorus onset against sunrise, today and the previous 7 days' median.
 *
 * Leaves out held-back species-days (likelihood score), like every other page, so the numbers agree.
 */

import { getDatabase } from '../db.js';
import { getAppDatabase } from './appDb.js';
import { isShownOn, likelihoodOn } from './speciesFilter.js';
import { getPhenology } from './phenology.js';
import { localDate, localTime, addDays } from '../utils/localDate.js';
import { median, quantile } from '../utils/stats.js';

const BASELINE_DAYS = 14;
const TOP_N = 5;

export function computeToday(date = localDate(), now = new Date()) {
  const isToday = date === localDate(now);
  const cutoff = isToday ? localTime(now) : '23:59:59';
  const cutoffHour = Number(cutoff.slice(0, 2));
  const from = addDays(date, -BASELINE_DAYS);

  const ok = (sci, d) => isShownOn(sci, d);

  // Per day: hourly totals, totals and species up to the cutoff, and per-species hours
  const days = new Map();
  const dayOf = (d) => {
    if (!days.has(d)) days.set(d, { hours: new Array(24).fill(0), soFar: 0, species: new Set(), bySpecies: new Map() });
    return days.get(d);
  };
  const names = new Map();
  let latest = null;
  for (const r of getDatabase().prepare(`
    SELECT Date AS date, Time AS time, Sci_Name AS sci, Com_Name AS com, Confidence AS conf, File_Name AS file
    FROM detections WHERE Date BETWEEN ? AND ?
  `).iterate(from, date)) {
    if (!ok(r.sci, r.date)) continue;
    if (r.date === date && r.time > cutoff) continue;
    const day = dayOf(r.date);
    const h = Number(r.time.slice(0, 2));
    day.hours[h]++;
    names.set(r.sci, r.com);
    let sp = day.bySpecies.get(r.sci);
    if (!sp) { sp = new Array(24).fill(0); day.bySpecies.set(r.sci, sp); }
    sp[h]++;
    if (r.time <= cutoff) {
      day.soFar++;
      day.species.add(r.sci);
    }
    if (r.date === date && (!latest || r.time > latest.time)) latest = r;
  }

  const prior = [];
  for (let d = addDays(date, -BASELINE_DAYS); d < date; d = addDays(d, 1)) if (days.has(d)) prior.push(days.get(d));
  const today = days.get(date) ?? { hours: new Array(24).fill(0), soFar: 0, species: new Set(), bySpecies: new Map() };

  const hours = today.hours.map((n, h) => {
    const vals = prior.map((p) => p.hours[h]);
    return {
      hour: h,
      today: isToday && h > cutoffHour ? null : n,
      median: median(vals),
      q1: quantile(vals, 0.25),
      q3: quantile(vals, 0.75),
    };
  });

  const soFar = {
    detections: today.soFar,
    usualDetections: median(prior.map((p) => p.soFar)),
    species: today.species.size,
    usualSpecies: median(prior.map((p) => p.species.size)),
    baselineDays: prior.length,
    cutoff: isToday ? cutoff.slice(0, 5) : null,
  };

  const top = [...today.bySpecies.entries()]
    .map(([sci, hrs]) => ({ sci, total: hrs.reduce((a, b) => a + b, 0), hrs }))
    .sort((a, b) => b.total - a.total)
    .slice(0, TOP_N)
    .map(({ sci, total, hrs }) => {
      const priorHours = prior.map((p) => p.bySpecies.get(sci) ?? new Array(24).fill(0));
      const usualTotals = priorHours.map((hh) => hh.reduce((a, b, h) => a + (!isToday || h <= cutoffHour ? b : 0), 0));
      return {
        scientificName: sci,
        commonName: names.get(sci),
        today: total,
        usualByNow: median(usualTotals),
        hours: hrs.map((n, h) => ({
          hour: h,
          today: isToday && h > cutoffHour ? null : n,
          median: median(priorHours.map((hh) => hh[h])),
        })),
      };
    });

  // Latest detection, and whether it is notable
  let latestOut = null;
  if (latest) {
    const pheno = getPhenology().species.find((s) => s.scientificName === latest.sci);
    const inSpell = pheno?.spells.some((s) => date >= s.arrival && date <= s.departure);
    const firstThisWeek = ![1, 2, 3, 4, 5, 6].some((k) => days.get(addDays(date, -k))?.bySpecies.has(latest.sci));
    let notable = null;
    if (pheno && !inSpell && pheno.status !== 'resident') notable = 'Outside its usual season: possibly a misidentification';
    else if (firstThisWeek) notable = 'First this week';
    latestOut = {
      scientificName: latest.sci,
      commonName: latest.com,
      time: latest.time.slice(0, 5),
      confidence: latest.conf,
      likelihood: likelihoodOn(date).get(latest.sci)?.score ?? null,
      likelihoodBand: likelihoodOn(date).get(latest.sci)?.band ?? null,
      fileName: latest.file,
      minutesAgo: isToday ? Math.max(0, minutesBetween(latest.time, localTime(now))) : null,
      notable,
      status: pheno?.status ?? null,
    };
  }

  // Dawn chorus against sunrise
  const app = getAppDatabase();
  const ds = app.prepare(`SELECT date, chorus_onset_min AS onset, sunrise_min AS sunrise, first_voice AS voice
    FROM day_summary WHERE date BETWEEN ? AND ? ORDER BY date`).all(addDays(date, -7), date);
  const dsToday = ds.find((d) => d.date === date);
  const prevRel = ds.filter((d) => d.date < date && d.onset != null).map((d) => d.onset - d.sunrise);
  const chorus = dsToday ? {
    onset: dsToday.onset,
    sunrise: dsToday.sunrise,
    relToSunrise: dsToday.onset != null ? dsToday.onset - dsToday.sunrise : null,
    firstVoice: dsToday.voice,
    usualRelToSunrise: median(prevRel),
  } : null;

  return { date, isToday, hours, soFar, top, latest: latestOut, chorus };
}

function minutesBetween(t1, t2) {
  const m = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return m(t2) - m(t1);
}
