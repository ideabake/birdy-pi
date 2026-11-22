/**
 * What the setup wizard and the Settings page need: finding BirdNET-Pi on this machine, checking
 * an eBird key, and turning a submitted form into config.json, spotters.json and avatar files.
 * Nothing here loads the dashboard's modules, so it runs before there are any settings.
 */

import Database from 'better-sqlite3';
import webpush from 'web-push';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'fs';
import { homedir } from 'os';
import { dirname, join } from 'path';
import { DATA_DIR, saveSiteConfig, loadSiteConfig } from '../config/site.js';
import { EXTERNAL_API_TIMEOUT_MS } from '../config/http.js';

const CONF_PATH = () => process.env.BIRDNET_CONF || '/etc/birdnet/birdnet.conf';
const SPOTTERS_PATH = () => process.env.SPOTTERS_PATH || join(DATA_DIR, 'spotters.json');
const AVATARS_DIR = () => process.env.AVATARS_DIR || join(DATA_DIR, 'avatars');
const EBIRD_RADIUS_KM = 15;
const MAX_SPOTTERS = 12;
const MAX_AVATAR_BYTES = 1_500_000;

export class SetupInputError extends Error {}
const fail = (message) => { throw new SetupInputError(message); };

/** birdnet.conf is KEY=value lines, values sometimes quoted. */
export function parseBirdnetConf(text) {
  const out = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return out;
}

/**
 * Look for BirdNET-Pi on this machine. Returns what was found plus a list of checks
 * ({ id, ok, level: 'error' | 'warn', message }); any failed 'error' check blocks setup.
 */
export function detectBirdnet({ confPath = CONF_PATH(), home = homedir() } = {}) {
  const checks = [];
  const check = (id, ok, level, message) => { checks.push({ id, ok, level, message }); return ok; };

  let conf = {};
  let installDir = join(home, 'BirdNET-Pi');
  if (existsSync(confPath)) {
    try {
      conf = parseBirdnetConf(readFileSync(confPath, 'utf8'));
      const real = dirname(realpathSync(confPath)); // /etc/birdnet/birdnet.conf links into the install
      if (existsSync(join(real, 'scripts'))) installDir = real;
    } catch { /* unreadable: fall through to the defaults */ }
  }
  check('conf', Object.keys(conf).length > 0, 'warn',
    Object.keys(conf).length > 0 ? `Read BirdNET-Pi's settings from ${confPath}` : `Could not read ${confPath}, so the location below needs filling in by hand`);

  const dbPath = join(installDir, 'scripts', 'birds.db');
  const result = {
    dbPath,
    audioBase: join(conf.EXTRACTED || join(home, 'BirdSongs', 'Extracted'), 'By_Date'),
    streamUrl: 'http://localhost/stream',
    siteName: conf.SITE_NAME || '',
    lat: Number.parseFloat(conf.LATITUDE),
    lng: Number.parseFloat(conf.LONGITUDE),
    detections: null, firstDate: null, lastDate: null,
  };
  if (!Number.isFinite(result.lat)) result.lat = null;
  if (!Number.isFinite(result.lng)) result.lng = null;

  if (check('db', existsSync(dbPath), 'error', existsSync(dbPath) ? `Found BirdNET-Pi's database at ${dbPath}` : `No BirdNET-Pi database at ${dbPath}. Is BirdNET-Pi installed for this user?`)) {
    try {
      const db = new Database(dbPath, { readonly: true, fileMustExist: true, timeout: 5000 });
      const row = db.prepare('SELECT COUNT(*) AS n, MIN(Date) AS first, MAX(Date) AS last FROM detections').get();
      db.close();
      Object.assign(result, { detections: row.n, firstDate: row.first, lastDate: row.last });
      check('detections', row.n > 0, 'warn', row.n > 0
        ? `${row.n.toLocaleString('en-GB')} detections since ${row.first}`
        : 'No detections yet. Birdy will fill in as BirdNET-Pi hears birds.');
    } catch (error) {
      check('db-read', false, 'error', `Could not read the database: ${error.message}`);
    }
  }

  check('audio', existsSync(result.audioBase), 'error', existsSync(result.audioBase)
    ? `Recordings are in ${result.audioBase}` : `No recordings folder at ${result.audioBase}`);
  const fmt = (conf.AUDIOFMT || 'mp3').toLowerCase();
  check('audiofmt', fmt === 'mp3', 'error', fmt === 'mp3' ? 'Recordings are saved as mp3'
    : `BirdNET-Pi saves recordings as ${fmt}. Birdy needs mp3: change "Extraction audio format" in BirdNET-Pi's Advanced Settings, then run setup again.`);
  const lang = (conf.DATABASE_LANG || 'en').toLowerCase();
  check('lang', lang === 'en' || lang === 'en_uk', 'error', lang.startsWith('en') ? 'Bird names are in English'
    : `BirdNET-Pi's database language is "${lang}". Birdy needs English names: change "Database Language" in BirdNET-Pi's settings, then run setup again.`);
  if (result.lat === 0 && result.lng === 0) { result.lat = null; result.lng = null; }
  check('location', result.lat !== null && result.lng !== null, 'warn', result.lat !== null
    ? `BirdNET-Pi's location is ${result.lat}, ${result.lng}` : 'BirdNET-Pi has no location set, so enter it below');
  if (conf.CADDY_PWD) check('stream', false, 'warn', 'BirdNET-Pi has a password set, so "Listen live" may not work in Birdy');

  result.checks = checks;
  result.ok = checks.every((c) => c.ok || c.level !== 'error');
  return result;
}

/**
 * Check an eBird key and work out the county from the hotspots around the garden.
 * Returns { ok, error? , county, countyName, localRegion, hotspots }.
 */
export async function testEbird({ apiKey, lat, lng, fetchImpl = fetch }) {
  const get = async (path) => {
    const res = await fetchImpl(`https://api.ebird.org/v2/${path}`, {
      headers: { 'X-eBirdApiToken': apiKey }, signal: AbortSignal.timeout(EXTERNAL_API_TIMEOUT_MS),
    });
    if (res.status === 403 || res.status === 401) fail('eBird did not accept that key. Check it was copied in full.');
    if (!res.ok) throw new Error(`eBird answered ${res.status}`);
    return res.json();
  };
  try {
    const hotspots = await get(`ref/hotspot/geo?lat=${lat}&lng=${lng}&dist=${EBIRD_RADIUS_KM}&fmt=json`);
    const tally = new Map();
    for (const h of hotspots) if (h.subnational2Code) tally.set(h.subnational2Code, (tally.get(h.subnational2Code) ?? 0) + 1);
    const county = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    if (!county) return { ok: true, hotspots: hotspots.length, county: null, countyName: null, localRegion: null };
    const localRegion = hotspots.find((h) => h.subnational2Code === county)?.subnational1Code ?? county.split('-').slice(0, 2).join('-');
    let countyName = county;
    try { countyName = (await get(`ref/region/info/${county}`)).result?.split(',')[0] ?? county; } catch { /* the code will do */ }
    return { ok: true, hotspots: hotspots.length, county, countyName, localRegion, radiusKm: EBIRD_RADIUS_KM };
  } catch (error) {
    if (error instanceof SetupInputError) return { ok: false, error: error.message };
    return { ok: false, error: `Could not reach eBird (${error.message}). Check the Pi's internet connection and try again.` };
  }
}

const str = (v, max, name, { required = false } = {}) => {
  if (v === undefined || v === null || v === '') return required ? fail(`${name} is needed`) : '';
  if (typeof v !== 'string') fail(`${name} must be text`);
  const s = v.replace(/[\u0000-\u001f]/g, ' ').trim();
  if (s.length > max) fail(`${name} is longer than ${max} characters`);
  return s;
};
const coord = (v, lo, hi, name) => {
  const n = typeof v === 'string' ? Number.parseFloat(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < lo || n > hi) fail(`${name} must be a number between ${lo} and ${hi}`);
  return Math.round(n * 10000) / 10000;
};
const slug = (name) => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);

/**
 * Spotters from the form: [{ id?, name, child?, avatar? }], avatar a data: URL of a new photo,
 * an existing /avatars/ path to keep, or empty for an initial. Returns the list to store and
 * writes any new photos. Existing ids are kept so sightings and learning progress stay attached.
 */
export function saveSpotters(list) {
  if (!Array.isArray(list)) fail('People must be a list');
  if (list.length > MAX_SPOTTERS) fail(`At most ${MAX_SPOTTERS} people`);
  const dir = AVATARS_DIR();
  mkdirSync(dir, { recursive: true });
  const ids = new Set();
  const spotters = list.map((p, i) => {
    if (!p || typeof p !== 'object') fail(`Person ${i + 1} is not valid`);
    const name = str(p.name, 30, `Person ${i + 1}'s name`, { required: true });
    let id = typeof p.id === 'string' && /^[a-z0-9-]{1,24}$/.test(p.id) ? p.id : slug(name) || `person-${i + 1}`;
    while (ids.has(id)) id = `${id}-2`.slice(0, 24);
    ids.add(id);
    let avatar = null;
    if (typeof p.avatar === 'string' && p.avatar.startsWith('data:')) {
      const m = p.avatar.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!m) fail(`${name}'s photo must be a JPEG, PNG or WebP`);
      const bytes = Buffer.from(m[2], 'base64');
      if (bytes.length > MAX_AVATAR_BYTES) fail(`${name}'s photo is too large`);
      const file = `${id}-${Date.now().toString(36)}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
      writeFileSync(join(dir, file), bytes);
      avatar = `/avatars/${file}`;
    } else if (typeof p.avatar === 'string' && /^\/avatars\/[a-z0-9-]+\.(jpg|png|webp)$/.test(p.avatar)) {
      avatar = p.avatar;
    }
    return { id, name, ...(avatar ? { avatar } : {}), ...(p.child === true ? { child: true } : {}) };
  });
  const path = SPOTTERS_PATH();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, JSON.stringify({ spotters }, null, 2));
  renameSync(`${path}.tmp`, path);
  // Photos nobody uses any more
  const used = new Set(spotters.map((s) => s.avatar?.split('/').pop()).filter(Boolean));
  for (const f of readdirSync(dir)) if (!used.has(f)) rmSync(join(dir, f), { force: true });
  return spotters;
}

export function readSpotters() {
  try { return JSON.parse(readFileSync(SPOTTERS_PATH(), 'utf8')).spotters ?? []; } catch { return []; }
}

/**
 * Validate the wizard or Settings form and write config.json. `body`:
 *   { siteName, lat, lng, dbPath?, audioBase?, streamUrl?, ebird?: { apiKey?, county, countyName, localRegion } | null, shareFooter? }
 * An eBird block without apiKey keeps the stored key; ebird: null removes eBird.
 * Push keys are made once and kept. Returns the stored config.
 */
export function saveSettings(body, { existing = loadSiteConfig(), detected = null } = {}) {
  if (!body || typeof body !== 'object') fail('Nothing to save');
  const found = detected ?? (existing ? null : detectBirdnet());
  const dbPath = str(body.dbPath, 400, 'Database path') || existing?.birdnet?.dbPath || found?.dbPath;
  const audioBase = str(body.audioBase, 400, 'Recordings folder') || existing?.birdnet?.audioBase || found?.audioBase;
  if (!dbPath || !existsSync(dbPath)) fail(`No BirdNET-Pi database at ${dbPath}`);
  if (!audioBase || !existsSync(audioBase)) fail(`No recordings folder at ${audioBase}`);

  let ebird = existing?.ebird ?? null;
  if (body.ebird === null) ebird = null;
  else if (body.ebird && typeof body.ebird === 'object') {
    const apiKey = str(body.ebird.apiKey, 64, 'eBird key') || existing?.ebird?.apiKey;
    if (!apiKey) fail('The eBird key is needed');
    const county = str(body.ebird.county, 20, 'County');
    if (county && !/^[A-Z]{2}(-[A-Z0-9]{1,4}){1,2}$/.test(county)) fail('County is not an eBird region code');
    ebird = {
      apiKey, county, countyName: str(body.ebird.countyName, 60, 'County name') || county,
      localRegion: str(body.ebird.localRegion, 12, 'Region') || county.split('-').slice(0, 2).join('-'),
      radiusKm: EBIRD_RADIUS_KM,
    };
  }

  const push = existing?.push?.publicKey ? existing.push : (() => {
    const k = webpush.generateVAPIDKeys();
    return { publicKey: k.publicKey, privateKey: k.privateKey };
  })();

  const cfg = {
    siteName: str(body.siteName, 40, 'Garden name') || 'Our garden',
    location: { lat: coord(body.lat, -90, 90, 'Latitude'), lng: coord(body.lng, -180, 180, 'Longitude') },
    birdnet: { dbPath, audioBase, streamUrl: str(body.streamUrl, 200, 'Stream address') || existing?.birdnet?.streamUrl || found?.streamUrl || 'http://localhost/stream' },
    ebird, push,
    shareFooter: str(body.shareFooter, 40, 'Share card footer') || existing?.shareFooter || 'Heard in the garden',
    setupAt: existing?.setupAt ?? new Date().toISOString(),
  };
  saveSiteConfig(cfg);
  return cfg;
}

/** The settings as the Settings page may see them: no keys, only whether they are set. */
export function settingsView(cfg = loadSiteConfig()) {
  if (!cfg) return null;
  return {
    siteName: cfg.siteName, lat: cfg.location?.lat ?? null, lng: cfg.location?.lng ?? null,
    dbPath: cfg.birdnet?.dbPath, audioBase: cfg.birdnet?.audioBase, streamUrl: cfg.birdnet?.streamUrl,
    ebird: cfg.ebird ? { hasKey: Boolean(cfg.ebird.apiKey), county: cfg.ebird.county, countyName: cfg.ebird.countyName, localRegion: cfg.ebird.localRegion, radiusKm: cfg.ebird.radiusKm } : null,
    shareFooter: cfg.shareFooter, spotters: readSpotters(),
  };
}
