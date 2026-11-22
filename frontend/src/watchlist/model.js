/**
 * Sentences for the Watchlist page, from /api/watchlist/summary.
 */

import { formatDate, formatTime } from '../charts/format';

const DAY = 86_400_000;

/** Whole days between two YYYY-MM-DD dates (b - a) */
export function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / DAY);
}

/** "today at 07:41", "yesterday at 18:02", "on 12 Nov", or null when never heard */
export function lastHeardPhrase(lastHeard, today) {
  if (!lastHeard?.date) return null;
  const ago = daysBetween(lastHeard.date, today);
  if (ago <= 0) return `today at ${formatTime(lastHeard.time)}`;
  if (ago === 1) return `yesterday at ${formatTime(lastHeard.time)}`;
  return `on ${formatDate(lastHeard.date, { today })}`;
}

/** The metadata line under a watched species */
export function watchedLine(s, today) {
  const heard = lastHeardPhrase(s.lastHeard, today);
  if (!heard) return 'Not heard in the garden yet';
  const days = s.days30 > 0 ? ` · ${s.days30} of the last 30 days` : '';
  return `Last heard ${heard}${days}`;
}

/** The page's takeaway: how many watched birds were heard in the last 7 days */
export function watchlistTakeaway(species, today) {
  if (!species?.length) return 'Nothing on your watchlist yet';
  const n = species.length;
  const heard = species.filter((s) => s.lastHeard && daysBetween(s.lastHeard.date, today) < 7).length;
  const birds = n === 1 ? 'bird' : 'birds';
  if (heard === 0) return n === 1 ? "Your watched bird hasn't been heard this week" : `None of your ${n} watched ${birds} heard this week`;
  if (heard === n) return n === 1 ? 'Your watched bird was heard this week' : `All ${n} watched birds heard this week`;
  return `${heard} of your ${n} watched birds heard this week`;
}
