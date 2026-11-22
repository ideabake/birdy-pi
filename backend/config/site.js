/**
 * The site's settings and where Birdy keeps its files.
 *
 * Everything a household sets lives in one file, <data dir>/config.json, written by the setup
 * wizard and the Settings page (services/setup.js). Importing this module loads it and fills in
 * process.env for anything not already set there, so the rest of the backend keeps reading
 * process.env and a .env file or the tests can still override any value.
 *
 * Import it first (server.js and the scripts do): other modules read these values when they load.
 *
 * config.json:
 *   { version, siteName, location: { lat, lng },
 *     birdnet: { dbPath, audioBase, streamUrl },
 *     ebird:   { apiKey, county, countyName, localRegion, radiusKm },
 *     push:    { publicKey, privateKey, subject },
 *     shareFooter }
 */

import dotenv from 'dotenv';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Birdy's own state: config.json, app.db, the detections copy, kept clips, photos. */
export const DATA_DIR = resolve(process.env.BIRDY_DATA_DIR || join(__dirname, '..', 'data'));
export const CONFIG_PATH = join(DATA_DIR, 'config.json');
export const CONFIG_VERSION = 1;

/** Where each piece of state lives under the data dir (env name → path). */
const PATHS = {
  BIRDNET_DB_PATH: 'detections.db',
  APP_DB_PATH: 'app.db',
  SPOTTERS_PATH: 'spotters.json',
  AVATARS_DIR: 'avatars',
  WATCHLIST_PATH: 'watchlist.json',
  SPECIES_CACHE_PATH: 'speciesCache.json',
  CLIP_ARCHIVE_DIR: 'clips',
  LEARNING_DIR: join('learning', 'clips'),
  LEARNING_PHOTOS_DIR: join('learning', 'photos'),
  SHARE_PHOTOS_DIR: 'share-photos',
};

let current = null;

/** The stored settings, or null before setup. */
export function loadSiteConfig() {
  if (!existsSync(CONFIG_PATH)) return null;
  try {
    const parsed = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (error) {
    console.error(`[Site] ${CONFIG_PATH} is not valid JSON: ${error.message}`);
    return null;
  }
}

const setDefault = (key, value) => {
  if (value === undefined || value === null || value === '') return;
  if (process.env[key] === undefined || process.env[key] === '') process.env[key] = String(value);
};

/** Fill process.env from the settings (never replacing a value that is already set). */
export function applySiteConfig(cfg) {
  for (const [key, rel] of Object.entries(PATHS)) setDefault(key, join(DATA_DIR, rel));
  if (!cfg) return;
  setDefault('BIRDNET_SOURCE_DB', cfg.birdnet?.dbPath);
  setDefault('AUDIO_BASE', cfg.birdnet?.audioBase);
  setDefault('BIRDNET_STREAM_URL', cfg.birdnet?.streamUrl);
  setDefault('LOCATION_LAT', cfg.location?.lat);
  setDefault('LOCATION_LNG', cfg.location?.lng);
  setDefault('EBIRD_API_KEY', cfg.ebird?.apiKey);
  setDefault('EBIRD_COUNTY', cfg.ebird?.county);
  setDefault('EBIRD_LOCAL_REGION', cfg.ebird?.localRegion);
  setDefault('LOCATION_RADIUS_KM', cfg.ebird?.radiusKm);
  setDefault('VAPID_PUBLIC_KEY', cfg.push?.publicKey);
  setDefault('VAPID_PRIVATE_KEY', cfg.push?.privateKey);
  setDefault('VAPID_SUBJECT', cfg.push?.subject);
  setDefault('SHARE_FOOTER', cfg.shareFooter);
}

/** The settings as loaded at startup (changes take effect after a restart). */
export function getSiteConfig() {
  return current;
}

/** True once the wizard has run: there is a config and it names a BirdNET-Pi database. */
export function isConfigured() {
  return Boolean(current?.birdnet?.dbPath || (process.env.BIRDNET_SOURCE_DB && process.env.AUDIO_BASE));
}

/** Write the settings (owner-only: the file holds the eBird key and the push private key). */
export function saveSiteConfig(cfg) {
  mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${CONFIG_PATH}.tmp`;
  writeFileSync(tmp, JSON.stringify({ ...cfg, version: CONFIG_VERSION }, null, 2), { mode: 0o600 });
  renameSync(tmp, CONFIG_PATH);
}

/** Load config.json again (the setup wizard calls this after writing it, before the app starts). */
export function reloadSiteConfig() {
  current = loadSiteConfig();
  applySiteConfig(current);
  return current;
}

mkdirSync(DATA_DIR, { recursive: true });
reloadSiteConfig();
