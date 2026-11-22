/**
 * Share-card payloads: what a card says, built from the data the page already shows.
 * The server (POST /api/share/card) only lays these out; the words come from the same
 * model functions as the page, so the image says what the card says. Pure, tested.
 */

import { todayHoursTitle, shortName, nf } from '../overview/model';
import { formatDelta } from '../charts/format';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const parts = (iso) => iso.slice(0, 10).split('-').map(Number);

/** "Nov 2026" */
export const monthYear = (iso) => { const [y, m] = parts(iso); return `${SHORT[m - 1]} ${y}`; };
/** "18 Nov 2026" */
export const dayMonthYear = (iso) => { const [y, m, d] = parts(iso); return `${d} ${SHORT[m - 1]} ${y}`; };
/** "18 November" */
export const dayMonth = (iso) => { const [, m, d] = parts(iso); return `${d} ${MONTHS[m - 1]}`; };
/** "Dec 2025 – Nov 2026", or "Nov 2026" for one month */
export function monthRange(start, end) {
  const a = monthYear(start);
  const b = monthYear(end);
  return a === b ? a : `${a} – ${b}`;
}

// Words that read well under a big number ("109 days"); anything else stays in the sentence only
const UNITS = new Set(['days', 'day', 'times', 'calls', 'seconds', 'minutes', 'hours', 'weeks', 'months', 'species', 'kinds', 'detections']);

/** The headline's first number, and its unit when there is a natural one: "Swifts stayed 109 days" → 109, days. */
export function bigNumber(headline) {
  const m = /(\d(?:[\d,.:]*\d)?)(?:\s+([a-z]+))?/i.exec(headline || '');
  if (!m || m[1].length > 9 || m[1].includes(':')) return {};
  const unit = m[2] && UNITS.has(m[2].toLowerCase()) ? m[2] : undefined;
  return { big: m[1], unit };
}

/** One Garden fact (services/gardenFacts.js on the server). */
export function factPayload(fact, { range } = {}) {
  return {
    eyebrow: 'Garden facts',
    ...bigNumber(fact.headline),
    headline: fact.headline,
    detail: fact.detail,
    support: fact.support,
    scientificName: fact.species?.scientificName,
    footerRight: range ? monthRange(range.start, range.end) : undefined,
  };
}

/** The line a StatTile shows under its value, as words: "+12% on its 8-week norm". */
export function tileComparison({ delta, against, note }) {
  if (delta == null || Number.isNaN(delta)) return note ?? undefined;
  if (Math.abs(delta) <= 0.02) return against ? `About the same as ${against}` : 'About the same';
  return `${formatDelta(delta)}${against ? ` on ${against}` : ''}`;
}

/** A stat tile as a one-number slide. */
export function tilePayload({ label, value, delta, against, note }, { eyebrow, footerRight } = {}) {
  const shown = typeof value === 'number' ? value.toLocaleString('en-GB') : String(value ?? '–');
  const short = shown.length <= 9;
  return {
    eyebrow,
    big: short ? shown : undefined,
    headline: short ? label : `${label}: ${shown}`,
    detail: tileComparison({ delta, against, note }),
    footerRight,
  };
}

export const GARDEN_YEAR_SIZES = [12, 18, 30];

/**
 * The garden year (buildGardenYear in seasons/model.js) as a poster: the `top` species by
 * detections, kept in the page's group order. Steps are the page's heat steps; -1 marks a
 * week with only isolated records (the hollow ring on the page).
 */
export function gardenYearPayload(model, range, { top = 12 } = {}) {
  const rows = model.groups.flatMap((g) => g.rows);
  const keep = new Set([...rows].sort((a, b) => b.detections - a.detections).slice(0, top).map((r) => r.scientificName));
  return {
    eyebrow: `The garden year · ${range.end.slice(0, 4)}`,
    title: model.title,
    subtitle: model.subtitle || undefined,
    weeks: model.weeks,
    rows: rows.filter((r) => keep.has(r.scientificName)).map((r) => ({
      name: shortName(r.commonName),
      status: r.status,
      steps: r.cells.map((c) => (c.perDay > 0 && !c.inSpell ? -1 : c.step)),
    })),
    footerRight: monthRange(range.start, range.end),
  };
}

/** Today (or a past day) from /api/today: the takeaway, two numbers, the hours and the top five. */
export function todayPayload(t) {
  const s = t.soFar;
  const cutoffHour = t.isToday && s.cutoff ? Number(s.cutoff.slice(0, 2)) : 23;
  return {
    eyebrow: `${t.isToday ? 'Today' : 'A day in the garden'} · ${dayMonth(t.date)}`,
    title: todayHoursTitle(t),
    isToday: !!t.isToday,
    stats: [
      { label: t.isToday ? 'species so far' : 'species', value: nf(s.species), note: s.baselineDays ? `usually ${nf(s.usualSpecies)}` : undefined },
      { label: 'detections', value: nf(s.detections), note: s.baselineDays ? `usually ${nf(s.usualDetections)}` : undefined },
    ],
    hours: t.hours.map((h) => ({ today: h.hour > cutoffHour ? null : h.today, median: h.median ?? 0 })),
    top: t.top.slice(0, 5).map((b) => ({ scientificName: b.scientificName, name: shortName(b.commonName), count: b.today })),
    footerRight: dayMonthYear(t.date),
  };
}
