/**
 * Sightings: birds one of you saw with your own eyes (/api/sightings, backend/services/sightings.js).
 * API calls and the sentences the Spotted button and the species log use. After any write a
 * `birdy:sightings` event goes out on window, so every log on the page reloads.
 */

import { formatDate, formatTime } from '../charts/format';

export const SIGHTINGS_EVENT = 'birdy:sightings';

const SPOTTER_TOKENS = ['above-3', 'status-passage', 'sun', 'live', 'accent-strong', 'status-summer'];
/** Token colour for a spotter without an avatar image, stable by their place in the list. */
export function spotterToken(spotters, id) {
  const i = Math.max(0, spotters.findIndex((s) => s.id === id));
  return SPOTTER_TOKENS[i % SPOTTER_TOKENS.length];
}

/** "Alex", "Alex and Kit", "Alex, Sam and Kit" */
export function namesOf(ids, spotters) {
  const names = ids.map((id) => spotters.find((s) => s.id === id)?.name ?? id);
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Add a spotter to a sighting's list, or take them off (never leaves it empty: returns null). */
export function toggleSpotter(ids, id) {
  const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
  return next.length ? next : null;
}

/** "Seen 4 times, last by Kit on 18 Nov at 07:42" / "Not seen yet" */
export function logTitle(data, spotters) {
  if (!data?.total) return 'Not seen with our own eyes yet';
  const last = data.sightings[0];
  const times = data.total === 1 ? 'once' : `${data.total} times`;
  return `Seen ${times}, last by ${namesOf(last.spotters, spotters)} on ${formatDate(last.date)} at ${formatTime(last.time)}`;
}

/** Who saw it most: "Kit 3 · Alex 1", most first. */
export function tally(sightings, spotters) {
  const n = new Map();
  for (const s of sightings) for (const id of s.spotters) n.set(id, (n.get(id) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([id, count]) => ({ id, name: namesOf([id], spotters), count }));
}

export const LEAGUE_PERIODS = [
  { key: 'month', label: 'Month', phrase: 'this month' },
  { key: 'year', label: 'Year', phrase: 'this year' },
  { key: 'all', label: 'All time', phrase: 'so far' },
];

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Takeaway for the family league: who leads, a tie, or nobody yet. */
export function leagueTitle(league) {
  const phrase = LEAGUE_PERIODS.find((p) => p.key === league?.period)?.phrase ?? 'so far';
  const rows = league?.spotters ?? [];
  if (!rows.length || !rows[0].sightings) return `No spots yet ${phrase === 'so far' ? '' : phrase}`.trim();
  const leaders = rows.filter((r) => r.rank === 1);
  const top = leaders[0];
  if (leaders.length > 1) {
    return `${namesOf(leaders.map((r) => r.id), rows)} are level on ${plural(top.species, 'species', 'species')} ${phrase}`;
  }
  return `${top.name} leads with ${plural(top.species, 'species', 'species')} ${phrase}`;
}

/** "12 species · 30 spots · 3 firsts" */
export function leagueLine(r) {
  return [plural(r.species, 'species', 'species'), plural(r.sightings, 'spot'), plural(r.firsts, 'first')].join(' · ');
}

async function send(method, path, body) {
  const r = await fetch(`/api/sightings${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(json.error || `Request failed (${r.status})`);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SIGHTINGS_EVENT));
  return json;
}

export const logSighting = (body) => send('POST', '', body).then((j) => j.sighting);
export const updateSighting = (id, body) => send('PATCH', `/${id}`, body).then((j) => j.sighting);
export const removeSighting = (id) => send('DELETE', `/${id}`);

let spottersPromise = null;
/** The people list, fetched once per page load. */
export function loadSpotters() {
  if (!spottersPromise) {
    spottersPromise = fetch('/api/sightings/spotters')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((j) => j.spotters ?? [])
      .catch((e) => { spottersPromise = null; throw e; });
  }
  return spottersPromise;
}
