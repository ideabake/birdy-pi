/**
 * The watchlist: species you want to hear about, in data/watchlist.json
 * ({ species: [{ scientificName, commonName, addedAt, notify }] }). One list for the household.
 * `notify` (default true; older entries lack it) says whether a detection makes a notification
 * (services/notifications.js).
 */

import { readFileSync, writeFileSync, renameSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const WATCHLIST_PATH = process.env.WATCHLIST_PATH || join(__dirname, '..', 'data', 'watchlist.json');

export function loadWatchlist() {
  try {
    const data = JSON.parse(readFileSync(WATCHLIST_PATH, 'utf-8'));
    const species = Array.isArray(data?.species) ? data.species : [];
    return { species: species.map((s) => ({ ...s, notify: s.notify !== false })) };
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Error loading watchlist:', error.message);
    return { species: [] };
  }
}

/** Write via a temp file and rename, so a crash never leaves half a file */
export function saveWatchlist(watchlist) {
  const tmp = `${WATCHLIST_PATH}.tmp`;
  writeFileSync(tmp, JSON.stringify(watchlist, null, 2));
  renameSync(tmp, WATCHLIST_PATH);
}

export function findWatched(watchlist, scientificName) {
  const key = scientificName.toLowerCase();
  return watchlist.species.find((s) => s.scientificName.toLowerCase() === key) || null;
}

/** Scientific names on the watchlist with notifications on */
export function notifySet() {
  return new Set(loadWatchlist().species.filter((s) => s.notify).map((s) => s.scientificName));
}
