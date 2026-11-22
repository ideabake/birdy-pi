/**
 * Takeaway sentences for the Today and Insights pages, from /api/today and /api/insights.
 * Every title is a finding generated from the data; when nothing clears the threshold the
 * title says so. Pure functions, tested against real responses (__fixtures__).
 */

import { formatTime } from '../charts/format';

// A change smaller than this is "about usual"
export const USUAL_BAND = 0.15;

export const shortName = (n = '') => n.replace(/^(Eurasian|European|Common|Northern) /, '');
export const nf = (n) => (n == null ? '–' : Math.round(n).toLocaleString('en-GB'));
export function listJoin(items) {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Fractional change, or null when there is no baseline. */
export function change(value, base) {
  if (value == null || base == null || base === 0) return null;
  return value / base - 1;
}

function compareWord(r) {
  if (r == null) return null;
  if (r > USUAL_BAND) return 'busier';
  if (r < -USUAL_BAND) return 'quieter';
  return 'usual';
}

// ---------- Today ----------

export function todayHoursTitle(t) {
  const { detections, usualDetections, cutoff, baselineDays } = t.soFar;
  if (!baselineDays) return 'No earlier days to compare with yet';
  const w = compareWord(change(detections, usualDetections));
  if (t.isToday) {
    const by = cutoff ? ` by ${cutoff}` : '';
    if (w === 'usual') return `About a usual day so far: ${nf(detections)} detections${by}, against a typical ${nf(usualDetections)}`;
    return `${w === 'busier' ? 'Busier' : 'Quieter'} than usual so far: ${nf(detections)} detections${by}, against a typical ${nf(usualDetections)}`;
  }
  if (w === 'usual') return `A typical day: ${nf(detections)} detections, against ${nf(usualDetections)} on a usual day that fortnight`;
  return `A ${w} day than the fortnight before: ${nf(detections)} detections, against a typical ${nf(usualDetections)}`;
}

export function topFiveTitle(t) {
  const big = t.top
    .filter((s) => s.today >= 20 && s.usualByNow != null)
    .map((s) => ({ ...s, r: change(s.today, Math.max(1, s.usualByNow)) }))
    .filter((s) => Math.abs(s.r) > 0.4)
    .sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
  const when = t.isToday ? 'by now' : 'that fortnight';
  if (!big.length) return t.top.length ? `Today's five commonest species are close to their usual ${t.isToday ? 'for this time' : ''}`.trim() : 'Nothing detected yet';
  const s = big[0];
  return `${shortName(s.commonName)} is ${s.r > 0 ? 'well above' : 'well below'} its usual: ${nf(s.today)} ${t.isToday ? 'so far' : 'that day'}, against a typical ${nf(s.usualByNow)} ${when}`;
}

export function latestLine(latest) {
  if (!latest) return null;
  const parts = [];
  if (latest.minutesAgo != null) parts.push(latest.minutesAgo < 1 ? 'just now' : latest.minutesAgo < 60 ? `${latest.minutesAgo} min ago` : `at ${latest.time}`);
  else parts.push(`at ${latest.time}`);
  parts.push(`${Math.round(latest.confidence * 100)}% confidence`);
  return parts.join(' · ');
}

/** "06:35, 50 min before sunrise" */
export function chorusPhrase(onset, rel) {
  if (onset == null) return null;
  const mins = Math.round(Math.abs(rel));
  return `${formatTime(onset)}, ${mins} min ${rel <= 0 ? 'before' : 'after'} sunrise`;
}

// ---------- Insights ----------

export function moversTitle(m) {
  const tu = [...m.up].filter((x) => x.log2 >= 1 && !x.nearZeroBase).sort((a, b) => (b.recent - b.base) - (a.recent - a.base)).slice(0, 3);
  const td = [...m.down].filter((x) => x.log2 <= -0.7).sort((a, b) => (a.recent - a.base) - (b.recent - b.base)).slice(0, 2);
  const u = tu.map((x) => shortName(x.commonName));
  const d = td.map((x) => shortName(x.commonName));
  if (u.length && d.length) return `${listJoin(u)} ${u.length > 1 ? 'have' : 'has'} surged; ${listJoin(d)} ${d.length > 1 ? 'have' : 'has'} fallen back`;
  if (u.length) return `${listJoin(u)} ${u.length > 1 ? 'have' : 'has'} surged; nothing has fallen far`;
  if (d.length) return `${listJoin(d)} ${d.length > 1 ? 'have' : 'has'} fallen back; nothing has surged`;
  return 'Nothing outside its usual range this fortnight';
}

export function weekTitle(w) {
  const r = change(w.value, w.norm);
  const word = compareWord(r);
  const pct = r == null ? '' : `${Math.abs(Math.round(r * 100))}%`;
  if (word === 'usual' || word == null) return `About ${nf(w.value)} detections this week, in line with the last 8 weeks`;
  return `${nf(w.value)} detections this week, ${pct} ${word === 'busier' ? 'above' : 'below'} the 8-week norm`;
}

export function chorusTitle(c) {
  if (c.clock == null) return 'Not enough mornings this week to time the dawn chorus';
  const mins = Math.round(Math.abs(c.relToSunrise));
  return `This week the dawn chorus starts about ${formatTime(c.clock)}, ${mins} minutes before sunrise`;
}

export function chorusShift(c) {
  if (c.clock == null || c.lastWeekClock == null) return null;
  const d = Math.round(c.clock - c.lastWeekClock);
  const s = c.sunriseShift == null ? null : Math.round(c.sunriseShift);
  const move = d === 0 ? 'Same time as last week' : `${Math.abs(d)} min ${d > 0 ? 'later' : 'earlier'} than last week`;
  return s == null ? move : `${move}, while sunrise moved ${Math.abs(s)} min ${s > 0 ? 'later' : 'earlier'}`;
}

/** Does an interval clearly exclude "same as usual" (ratio 1)? */
const clear = (b) => b.days >= 10 && b.low != null && (b.high < 1 || b.low > 1);

export function weatherTitle(w) {
  const windClear = w.wind.filter(clear);
  const rainClear = w.rain.filter(clear);
  const windPart = windClear.length || (w.windRho != null && w.windRho <= -0.2)
    ? 'Detections fall a little as the wind rises'
    : 'Wind makes no clear difference';
  const rainPart = rainClear.length ? 'rain has a measurable effect' : 'rain shows no clear effect';
  return `${windPart}; ${rainPart}`;
}

/** "×2", "÷4", "same" for a log2 value. */
export function ratioLabel(k) {
  if (k === 0) return 'same';
  return `${k > 0 ? '×' : '÷'}${2 ** Math.abs(k)}`;
}
