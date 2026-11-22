/**
 * Insights (Insights page), from the derived tables and phenology. Windows end on the last
 * complete day (yesterday), so a partial today never reads as a collapse.
 *
 * - tiles: last 7 days against the week before and the 8-week median; species likewise;
 *   dawn chorus clock time against last week and against sunrise; newest arrival.
 * - movers: last 14 days (per week) against the previous 8 weeks; shown only when outside that
 *   8-week range and at least 10 a week on one side; bar = log2 ratio (docs/REVIEW.md, Part 2).
 * - lists: just arrived, gone quiet, due back.
 * - volume: detections per day with a centred 7-day median.
 * - chorus: onset against sunrise per day, a 15-day median, and first voice by month.
 * - facts: sayable facts about the garden for family and neighbours (services/gardenFacts.js).
 * - weather: daily total against the median of the surrounding 15 days (removes season), by wind
 *   and rain band, with bootstrap 95% intervals and day counts.
 */

import { getAppDatabase } from './appDb.js';
import { getPhenology } from './phenology.js';
import { localDate, addDays } from '../utils/localDate.js';
import { median, bootstrapMedianCI, spearman } from '../utils/stats.js';
import { buildGardenFacts } from './gardenFacts.js';

const MOVER_MIN_WEEKLY = 10;
const ARRIVED_WITHIN = 45;
const QUIET_AFTER = 14;
const WIND_BANDS = [[0, 20, 'Under 20 km/h'], [20, 30, '20–30 km/h'], [30, 40, '30–40 km/h'], [40, Infinity, '40 km/h or more']];
const RAIN_BANDS = [[0, 0.2, 'Dry'], [0.2, 5, 'Light rain (0.2–5 mm)'], [5, Infinity, 'Wet (5 mm or more)']];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const daysBetween = (a, b) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;

// Windows end yesterday, so the result only changes with the date; recompute at most every 15 min
const CACHE_MS = 15 * 60_000;
let cache = null;

export function computeInsights(asOf = localDate()) {
  if (cache?.asOf === asOf && Date.now() - cache.at < CACHE_MS) return cache.value;

  const app = getAppDatabase();
  const end = addDays(asOf, -1);                    // last complete day
  const pheno = getPhenology();
  const status = new Map(pheno.species.map((s) => [s.scientificName, s]));

  // ---- per-species daily totals (last 70 complete days) ----
  const windowStart = addDays(end, -69);
  const bySp = new Map();
  for (const r of app.prepare('SELECT date, sci_name, com_name, n FROM species_day WHERE date BETWEEN ? AND ?').iterate(windowStart, end)) {
    let s = bySp.get(r.sci_name);
    if (!s) { s = { com: r.com_name, byDate: new Map() }; bySp.set(r.sci_name, s); }
    s.byDate.set(r.date, r.n);
  }
  const sumRange = (s, a, b) => { let t = 0; for (let d = a; d <= b; d = addDays(d, 1)) t += s.byDate.get(d) || 0; return t; };

  // ---- movers: last 14 days vs the 8 weeks before ----
  const recentStart = addDays(end, -13);
  const movers = [];
  let steady = 0;
  for (const [sci, s] of bySp) {
    const recent = sumRange(s, recentStart, end) / 2;
    const weeks = [];
    for (let k = 0; k < 8; k++) {
      const b = addDays(recentStart, -1 - 7 * k);
      weeks.push(sumRange(s, addDays(b, -6), b));
    }
    const base = median(weeks);
    if (Math.max(recent, base) < MOVER_MIN_WEEKLY) continue;
    const lo = Math.min(...weeks);
    const hi = Math.max(...weeks);
    if (recent >= lo && recent <= hi) { steady++; continue; }
    movers.push({
      scientificName: sci, commonName: s.com, status: status.get(sci)?.status ?? null,
      recent: Math.round(recent), base: Math.round(base), lo, hi,
      log2: Math.log2((recent + 1) / (base + 1)),
      nearZeroBase: base < 2,
    });
  }
  const up = movers.filter((m) => m.log2 > 0).sort((a, b) => b.log2 - a.log2).slice(0, 8);
  const down = movers.filter((m) => m.log2 < 0).sort((a, b) => a.log2 - b.log2).slice(0, 6);

  // ---- day summaries (all days) ----
  const days = app.prepare(`SELECT date, n, species, chorus_onset_min AS onset, sunrise_min AS sunrise, first_voice AS voice
    FROM day_summary ORDER BY date`).all();
  const complete = days.filter((d) => d.date <= end);

  // ---- tiles ----
  const weekSum = (a, b) => complete.filter((d) => d.date >= a && d.date <= b).reduce((t, d) => t + d.n, 0);
  const thisWeekStart = addDays(end, -6);
  const thisWeek = weekSum(thisWeekStart, end);
  const lastWeek = weekSum(addDays(thisWeekStart, -7), addDays(end, -7));
  const eightWeeks = Array.from({ length: 8 }, (_, k) => weekSum(addDays(thisWeekStart, -7 * (k + 1)), addDays(end, -7 * (k + 1))));
  const speciesIn = (a, b) => {
    const set = new Set();
    for (const [sci, s] of bySp) for (let d = a; d <= b; d = addDays(d, 1)) if (s.byDate.get(d)) { set.add(sci); break; }
    return set.size;
  };
  const speciesWeek = speciesIn(thisWeekStart, end);
  const speciesNorm = median(Array.from({ length: 8 }, (_, k) => speciesIn(addDays(thisWeekStart, -7 * (k + 1)), addDays(end, -7 * (k + 1)))));
  const onsetClock = (a, b) => median(complete.filter((d) => d.date >= a && d.date <= b && d.onset != null).map((d) => d.onset));
  const onsetRel = (a, b) => median(complete.filter((d) => d.date >= a && d.date <= b && d.onset != null).map((d) => d.onset - d.sunrise));
  const sunriseOn = (d) => complete.find((x) => x.date === d)?.sunrise ?? null;

  // ---- phenology lists ----
  const arrivals = [];
  for (const p of pheno.species) {
    for (const s of p.spells) {
      const ago = daysBetween(s.arrival, asOf);
      if (ago <= ARRIVED_WITHIN && daysBetween(pheno.range.start, s.arrival) > 6) arrivals.push({ p, date: s.arrival, kind: 'sustained' });
    }
    for (const m of p.mainSeasons) {
      const ago = daysBetween(m.start, asOf);
      if (ago <= ARRIVED_WITHIN && !p.spells.some((s) => s.arrival === m.start)) arrivals.push({ p, date: m.start, kind: 'main' });
    }
  }
  const seen = new Set();
  const justArrived = arrivals.sort((a, b) => b.date.localeCompare(a.date))
    .filter((a) => !seen.has(a.p.scientificName) && seen.add(a.p.scientificName))
    .slice(0, 6)
    .map(({ p, date, kind }) => ({ scientificName: p.scientificName, commonName: p.commonName, status: p.status, date, kind }));

  const silent = pheno.species
    .filter((p) => p.status === 'resident' && daysBetween(p.lastRecord, asOf) >= QUIET_AFTER)
    .map((p) => ({ scientificName: p.scientificName, commonName: p.commonName, status: p.status, lastRecord: p.lastRecord, daysSilent: daysBetween(p.lastRecord, asOf), detections: p.detections, kind: 'silent' }));
  const falling = down
    .filter((m) => m.status === 'resident' && m.log2 <= -1 && !silent.some((s) => s.scientificName === m.scientificName))
    .map((m) => ({ scientificName: m.scientificName, commonName: m.commonName, status: m.status, recent: m.recent, base: m.base, kind: 'falling' }));
  const goneQuiet = [...silent.sort((a, b) => b.detections - a.detections), ...falling].slice(0, 6);

  const dueBack = pheno.species
    .filter((p) => ['winter_visitor', 'passage_migrant', 'irregular'].includes(p.status))
    .map((p) => {
      const earlier = p.spells.filter((s) => {
        const m = Number(s.arrival.slice(5, 7));
        const md = Number(s.departure.slice(5, 7));
        return [12, 1, 2, 3].includes(m) || [12, 1, 2, 3].includes(md);
      });
      const active = p.spells.some((s) => daysBetween(s.departure, end) <= 7);
      return earlier.length && !active ? { scientificName: p.scientificName, commonName: p.commonName, status: p.status, from: earlier[0].arrival, to: earlier[earlier.length - 1].departure } : null;
    })
    .filter(Boolean)
    .slice(0, 6);

  // ---- volume: daily totals with a centred 7-day median ----
  const volume = days.map((d, i) => ({
    date: d.date,
    n: d.n,
    partial: d.date > end,
    median7: d.date > end ? null : median(complete.slice(Math.max(0, i - 3), Math.min(complete.length, i + 4)).map((x) => x.n)),
  }));

  // ---- dawn chorus: onset against sunrise ----
  const chorusDays = complete.map((d, i) => {
    const win = complete.slice(Math.max(0, i - 7), i + 8).filter((x) => x.onset != null).map((x) => x.onset - x.sunrise);
    return {
      date: d.date,
      rel: d.onset != null ? Math.round(d.onset - d.sunrise) : null,
      sunrise: Math.round(d.sunrise),
      median15: win.length >= 5 ? median(win) : null,
    };
  });
  const firstVoice = {};
  for (const d of complete) {
    if (!d.voice) continue;
    const m = d.date.slice(0, 7);
    firstVoice[m] ??= {};
    firstVoice[m][d.voice] = (firstVoice[m][d.voice] || 0) + 1;
  }
  const firstVoiceByMonth = Object.entries(firstVoice).map(([month, counts]) => {
    const [name, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    return { month, label: MONTHS[Number(month.slice(5)) - 1], species: name, days: n, of: total };
  });

  // ---- weather: deseasonalised daily totals by band ----
  const wx = new Map(app.prepare('SELECT date, precipitation_mm AS rain, wind_speed_max AS wind FROM daily_weather WHERE temp_high IS NOT NULL').all().map((w) => [w.date, w]));
  const wrows = [];
  complete.forEach((d, i) => {
    const w = wx.get(d.date);
    if (!w || w.rain == null || w.wind == null) return;
    const base = median(complete.slice(Math.max(0, i - 7), i + 8).map((x) => x.n));
    if (!base) return;
    wrows.push({ date: d.date, rain: w.rain, wind: w.wind, ratio: d.n / base });
  });
  const band = (rows, key, bands) => bands.map(([lo, hi, label], k) => {
    const v = rows.filter((r) => r[key] >= lo && r[key] < hi).map((r) => Math.log2(r.ratio));
    const [ciLo, ciHi] = bootstrapMedianCI(v, { seed: 17 + k });
    return { label, days: v.length, median: v.length ? 2 ** median(v) : null, low: ciLo == null ? null : 2 ** ciLo, high: ciHi == null ? null : 2 ** ciHi };
  });
  const weather = {
    days: wrows.length,
    wind: band(wrows, 'wind', WIND_BANDS),
    rain: band(wrows, 'rain', RAIN_BANDS),
    windRho: wrows.length > 10 ? spearman(wrows.map((r) => r.wind), wrows.map((r) => r.ratio)) : null,
    rainRho: wrows.length > 10 ? spearman(wrows.map((r) => r.rain), wrows.map((r) => r.ratio)) : null,
  };

  const value = {
    asOf, end, range: pheno.range,
    tiles: {
      week: { value: thisWeek, lastWeek, norm: median(eightWeeks) },
      species: { value: speciesWeek, norm: speciesNorm },
      chorus: {
        clock: onsetClock(thisWeekStart, end),
        lastWeekClock: onsetClock(addDays(thisWeekStart, -7), addDays(end, -7)),
        relToSunrise: onsetRel(thisWeekStart, end),
        sunriseShift: sunriseOn(end) != null && sunriseOn(addDays(end, -7)) != null ? sunriseOn(end) - sunriseOn(addDays(end, -7)) : null,
      },
      newestArrival: justArrived[0] ?? null,
    },
    movers: { up, down, steady },
    lists: { justArrived, goneQuiet, dueBack },
    volume,
    chorus: { days: chorusDays, firstVoiceByMonth },
    weather,
    // Sayable facts about the garden (services/gardenFacts.js); a failure never breaks the page
    facts: (() => {
      try { return buildGardenFacts({ end, pheno, justArrived, moversUp: up }); } catch (e) {
        console.error('[Insights] Garden facts failed:', e.message);
        return { shown: [], more: [] };
      }
    })(),
  };
  cache = { asOf, at: Date.now(), value };
  return value;
}
