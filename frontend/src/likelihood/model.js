/**
 * Likelihood: labels and sentences for the score the backend gives each species-day
 * (backend/services/likelihood.js). Kept pure so it can be tested.
 *
 * Confidence is BirdNET's: how sure the model is about the sound. Likelihood is ours: how
 * plausible that bird is in this garden at this time of year (eBird records nearby and in the
 * county, the garden's own record, a short list of known rarities, and your verdicts).
 */

export const BANDS = {
  expected: { label: 'Expected', bars: 3 },
  possible: { label: 'Possible', bars: 2 },
  unlikely: { label: 'Unlikely', bars: 1 },
  very_unlikely: { label: 'Very unlikely', bars: 0 },
};

export function bandOf(score) {
  if (score == null) return null;
  if (score >= 60) return 'expected';
  if (score >= 30) return 'possible';
  if (score >= 10) return 'unlikely';
  return 'very_unlikely';
}

export function bandLabel(band) {
  return BANDS[band]?.label ?? null;
}

/** "Likelihood 86 of 100: Expected" for tooltips and screen readers. */
export function likelihoodTitle(score, band = bandOf(score)) {
  if (score == null) return null;
  return `Likelihood ${score} of 100: ${bandLabel(band)}`;
}

const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

/** Subtitle for the Held back page. */
export function heldSummary(data) {
  if (!data) return 'Detections the likelihood check thinks are probably misidentifications.';
  if (!data.totalSpecies) return `Nothing held back in the last ${plural(data.days, 'day')}.`;
  return `${plural(data.totalSpecies, 'species', 'species')} (${plural(data.totalDetections, 'detection')}) held back in the last ${plural(data.days, 'day')}. They are left out of every page, count and chart until you accept them.`;
}

/** The line on Today that links to the Held back page, or null when nothing is held back. */
export function heldTodayLine(data, { isToday = true } = {}) {
  if (!data?.totalSpecies) return null;
  const names = data.species.slice(0, 2).map((s) => s.commonName);
  const more = data.totalSpecies - names.length;
  const list = more > 0 ? `${names.join(', ')} and ${more} more` : names.join(' and ');
  return `Held back ${isToday ? 'today' : 'that day'} as likely misidentifications: ${list}.`;
}

/** "Last 17 Nov · 3 days · 4 detections · best 82%" */
export function heldFacts(s, formatDate = (d) => d) {
  const bits = [
    `Last ${formatDate(s.lastDate)}`,
    plural(s.days, 'day'),
    plural(s.detections, 'detection'),
    `best ${Math.round(s.bestConfidence * 100)}%`,
  ];
  return bits.join(' · ');
}

export const VERDICT_LABEL = { accept: 'Accepted', reject: 'Rejected' };
