/**
 * Learning media: the recordings and photos the quizzes use.
 *
 * Recordings: the mirror only keeps about 33 days of audio, so the learning archive keeps up to
 * PER_SPECIES clean clips of each shown species for good, in
 *   <learning>/<Genus_species>/<File_Name>.mp3 (+ .mp3.png, the Pi's spectrogram, when there is one)
 * with <learning>/manifest.json. A clip qualifies when BirdNET was at least 90% sure (80% if a
 * species would otherwise have fewer than three), the species is shown on that day (likelihood
 * filter), and no other species was detected within six seconds of it, so the clip is not a
 * duet. Candidates come from the mirror and from the Chorus clip archive (soundscapes/clips).
 * A kept clip is never replaced by a better one: its id is what progress and flags refer to.
 * A clip someone flags as bad is deleted and remembered, so it never comes back.
 *
 * Song or call: for species the call-type worker labels (data/call_types.db), a kept clip carries
 * `type` ('song' or 'call'), and up to TYPED_EXTRA more clips of each are kept so both exist.
 *
 * Reference recordings: scripts/fetch_learning_refs.py adds a few xeno-canto clips (source
 * 'xeno-canto', with `credit`) for species the garden has under three clips of, e.g. the
 * Woodpigeon in winter. They are used only while that is still true.
 *
 * This morning's garden: dayClips(date) reads one day's clean clips straight from the mirror,
 * under the same opaque ids; nothing is copied.
 *
 * Photos: scripts/fetch_learning_photos.js stores a few Creative Commons photos per species from
 * iNaturalist in <photos>/<Genus_species>/<photoId>.jpg with <photos>/credits.json. A photo someone
 * flags as bad (a white Magpie, a nest of eggs) is deleted and remembered in the same way.
 *
 * Quiz URLs use opaque ids (/api/learning/clip/<id>, /photo/<id>): a file name would give the
 * answer away. Reads birds.db and the mirror; never writes to either.
 */

import {
  existsSync, mkdirSync, readdirSync, copyFileSync, renameSync, unlinkSync, writeFileSync, readFileSync, statSync,
} from 'node:fs';
import { join, dirname } from 'node:path';
import Database from 'better-sqlite3';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { getDatabase } from '../../db.js';
import { parseClipFilename, archivedClips, DEFAULT_ARCHIVE_DIR } from '../clipArchive.js';
import { isShownOn } from '../speciesFilter.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_LEARNING_DIR = join(__dirname, '..', '..', 'soundscapes', 'learning');
export const DEFAULT_PHOTOS_DIR = join(__dirname, '..', '..', 'data', 'learning', 'photos');
export const PER_SPECIES = 8;
const PER_DAY = 2;
const MIN_CONFIDENCE = 0.9;
const FALLBACK_CONFIDENCE = 0.8;
const FALLBACK_BELOW = 3;
const ALONE_SECONDS = 6;
const STALE_AFTER_HOURS = 48;
const TYPED_EXTRA = 2;
const TYPE_MIN_PROB = 0.8;
const REFS_BELOW = 3;
const DAY_MIN_CONFIDENCE = 0.85;
const DAY_PER_SPECIES = 2;

export const learningDir = (opts = {}) => opts.learningDir ?? process.env.LEARNING_DIR ?? DEFAULT_LEARNING_DIR;
export const photosDir = (opts = {}) => opts.photosDir ?? process.env.LEARNING_PHOTOS_DIR ?? DEFAULT_PHOTOS_DIR;
const clipArchiveDir = (opts) => opts.archiveDir ?? process.env.CLIP_ARCHIVE_DIR ?? DEFAULT_ARCHIVE_DIR;

export const folderOf = (sci) => sci.replace(/ /g, '_');
export const clipId = (fileName) => createHash('sha1').update(fileName).digest('hex').slice(0, 12);
const seconds = (time) => { const [h, m, s] = time.split(':').map(Number); return h * 3600 + m * 60 + (s || 0); };

function readJson(path, fallback) {
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return fallback; }
}
function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2));
  renameSync(tmp, path);
}
function copyInto(src, dst) {
  mkdirSync(dirname(dst), { recursive: true });
  const tmp = `${dst}.part`;
  copyFileSync(src, tmp);
  renameSync(tmp, dst);
}

/**
 * Map(File_Name → 'song' | 'call') for clips the call-type worker is sure about (flight calls
 * are calls). Empty when there is no call_types.db.
 */
export function clipTypes() {
  const path = join(process.env.CALLTYPES_DATA_DIR || join(__dirname, '..', '..', 'data'), 'call_types.db');
  const out = new Map();
  if (!existsSync(path)) return out;
  let db;
  try {
    db = new Database(path, { readonly: true, fileMustExist: true });
    db.pragma('busy_timeout = 3000');
    for (const r of db.prepare("SELECT file, type FROM clips WHERE prob >= ? AND type IN ('song', 'calls', 'flight')").iterate(TYPE_MIN_PROB)) {
      out.set(r.file, r.type === 'song' ? 'song' : 'call');
    }
  } catch (e) {
    console.warn('[Learning] Could not read call types:', e.message);
  } finally {
    db?.close();
  }
  return out;
}

export function readManifest(opts = {}) {
  const m = readJson(join(learningDir(opts), 'manifest.json'), null);
  return { updatedAt: m?.updatedAt ?? null, species: m?.species ?? {}, rejected: m?.rejected ?? [] };
}

/**
 * Pure: choose which candidates to add for one species. `kept` are the clips already archived,
 * `candidates` [{ fileName, date, time, confidence }], `alone(c)` says no other species is close,
 * `rejected` a Set of flagged file names. Best first, at most PER_DAY from one day.
 */
export function chooseClips(kept, candidates, { perSpecies = PER_SPECIES, alone = () => true, rejected = new Set() } = {}) {
  const have = new Set(kept.map((k) => k.fileName));
  const perDay = new Map();
  for (const k of kept) perDay.set(k.date, (perDay.get(k.date) ?? 0) + 1);
  const ranked = [...candidates].sort((a, b) => b.confidence - a.confidence || b.date.localeCompare(a.date) || b.time.localeCompare(a.time));
  const chosen = [];
  const pass = (min) => {
    for (const c of ranked) {
      if (kept.length + chosen.length >= perSpecies) return;
      if (c.confidence < min || have.has(c.fileName) || rejected.has(c.fileName)) continue;
      if ((perDay.get(c.date) ?? 0) >= PER_DAY || !alone(c)) continue;
      have.add(c.fileName);
      perDay.set(c.date, (perDay.get(c.date) ?? 0) + 1);
      chosen.push(c);
    }
  };
  pass(MIN_CONFIDENCE);
  if (kept.length + chosen.length < FALLBACK_BELOW) pass(FALLBACK_CONFIDENCE);
  return chosen;
}

/**
 * Nightly run (and scripts/archive_learning_clips.js): top the archive up from the mirror and the
 * Chorus clip archive. Writes manifest.json and status.json; never throws.
 */
export function archiveLearningClips(opts = {}) {
  const audioBase = opts.audioBase ?? process.env.AUDIO_BASE;
  const dir = learningDir(opts);
  const started = Date.now();
  const manifest = readManifest(opts);
  const rejected = new Set(manifest.rejected);
  const stats = { species: 0, kept: 0, copied: 0, spectrograms: 0 };
  let error = null;

  try {
    const db = getDatabase();
    const dayRows = db.prepare(`SELECT Time AS time, Sci_Name AS sci, Com_Name AS com, Confidence AS confidence, File_Name AS fileName
      FROM detections WHERE Date = ?`);
    const days = new Map();
    const rowsOn = (date) => {
      if (!days.has(date)) days.set(date, dayRows.all(date).map((r) => ({ ...r, at: seconds(r.time) })));
      return days.get(date);
    };
    const alone = (c) => !rowsOn(c.date).some((r) => r.sci !== c.sci && Math.abs(r.at - c.at) <= ALONE_SECONDS);

    // Candidates: every confident detection whose audio still exists somewhere
    const bySpecies = new Map();
    const add = (c) => {
      if (!bySpecies.has(c.sci)) bySpecies.set(c.sci, []);
      bySpecies.get(c.sci).push(c);
    };
    if (audioBase && existsSync(audioBase)) {
      for (const date of readdirSync(audioBase).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()) {
        for (const r of rowsOn(date)) {
          if (r.confidence < FALLBACK_CONFIDENCE || !r.fileName) continue;
          const p = parseClipFilename(r.fileName);
          if (!p) continue;
          add({ ...r, date, src: join(audioBase, date, p.folder, r.fileName) });
        }
      }
    }
    const clipsDir = clipArchiveDir(opts);
    if (existsSync(clipsDir)) {
      for (const month of readdirSync(clipsDir).filter((d) => /^\d{4}-\d{2}$/.test(d))) {
        for (const { scientificName, clips } of archivedClips(month, { archiveDir: clipsDir })) {
          for (const c of clips) {
            if (c.confidence < FALLBACK_CONFIDENCE) continue;
            add({ sci: scientificName, com: c.commonName, date: c.date, time: c.time, at: seconds(c.time), confidence: c.confidence, fileName: c.fileName, src: c.filePath });
          }
        }
      }
    }

    const types = opts.types ?? clipTypes();
    for (const [sci, candidates] of bySpecies) {
      const here = (manifest.species[sci] ?? []).filter((k) => existsSync(join(dir, folderOf(sci), k.fileName)));
      const refs = here.filter((k) => k.source === 'xeno-canto');
      const kept = here.filter((k) => k.source !== 'xeno-canto');
      for (const k of kept) if (!k.type && types.has(k.fileName)) k.type = types.get(k.fileName);
      const usable = candidates.filter((c) => isShownOn(sci, c.date) && existsSync(c.src));
      const perSpecies = opts.perSpecies ?? PER_SPECIES;
      const chosen = chooseClips(kept.filter((k) => !k.extra), usable, { perSpecies, alone, rejected });
      // Song or call: make sure there are a couple of each, beyond the usual eight
      for (const type of ['song', 'call']) {
        const have = [...kept, ...chosen].filter((k) => (k.type ?? types.get(k.fileName)) === type).length;
        if (have >= TYPED_EXTRA) continue;
        const taken = [...kept, ...chosen];
        const more = chooseClips(taken, usable.filter((c) => types.get(c.fileName) === type), { perSpecies: taken.length + TYPED_EXTRA - have, alone, rejected });
        chosen.push(...more.map((c) => ({ ...c, extra: true })));
      }
      for (const c of chosen) {
        const dst = join(dir, folderOf(sci), c.fileName);
        const png = existsSync(`${c.src}.png`);
        if (!opts.dryRun) {
          try {
            copyInto(c.src, dst);
            if (png) copyInto(`${c.src}.png`, `${dst}.png`);
          } catch (e) {
            // The sync may delete a file mid-copy: skip it, a later night will find another
            console.warn(`[Learning] Could not copy ${c.fileName}: ${e.message}`);
            continue;
          }
        }
        stats.copied++;
        kept.push({
          id: clipId(c.fileName), fileName: c.fileName, commonName: c.com, date: c.date, time: c.time, confidence: c.confidence, png, source: 'garden',
          ...(types.has(c.fileName) ? { type: types.get(c.fileName) } : {}), ...(c.extra ? { extra: true } : {}),
        });
      }
      if (kept.length || refs.length) manifest.species[sci] = [...kept, ...refs];
    }
    // Species with nothing new tonight keep what they have, minus files that have gone
    for (const [sci, list] of Object.entries(manifest.species)) {
      if (bySpecies.has(sci)) continue;
      manifest.species[sci] = list.filter((k) => existsSync(join(dir, folderOf(sci), k.fileName)));
      if (!manifest.species[sci].length) delete manifest.species[sci];
    }
    for (const all of Object.values(manifest.species)) {
      const list = all.filter((k) => k.source !== 'xeno-canto');
      stats.references = (stats.references ?? 0) + (all.length - list.length);
      if (!list.length) continue;
      stats.species++;
      stats.kept += list.length;
      stats.spectrograms += list.filter((k) => k.png).length;
    }
    if (!opts.dryRun) writeJson(join(dir, 'manifest.json'), { ...manifest, updatedAt: new Date().toISOString() });
  } catch (e) {
    error = e.message;
    console.error('[Learning] Archive run failed:', e.message);
  }

  if (!opts.dryRun) {
    const prev = readJson(join(dir, 'status.json'), null);
    writeJson(join(dir, 'status.json'), {
      lastRunAt: new Date().toISOString(),
      lastOkAt: error ? prev?.lastOkAt ?? null : new Date().toISOString(),
      error,
      seconds: Math.round((Date.now() - started) / 100) / 10,
      ...stats,
    });
  }
  console.log(`[Learning] ${opts.dryRun ? 'Dry run: ' : ''}${stats.species} species, ${stats.kept} clips kept, ${stats.copied} copied${error ? `; error: ${error}` : ''}`);
  return { ...stats, error };
}

/** Delete a flagged clip and remember its file name, so the archive never takes it again. */
export function rejectClip(id, opts = {}) {
  const dir = learningDir(opts);
  const manifest = readManifest(opts);
  for (const [sci, list] of Object.entries(manifest.species)) {
    const clip = list.find((k) => k.id === id);
    if (!clip) continue;
    manifest.species[sci] = list.filter((k) => k.id !== id);
    if (!manifest.species[sci].length) delete manifest.species[sci];
    if (!manifest.rejected.includes(clip.fileName)) manifest.rejected.push(clip.fileName);
    writeJson(join(dir, 'manifest.json'), manifest);
    for (const f of [clip.fileName, `${clip.fileName}.png`]) {
      try { unlinkSync(join(dir, folderOf(sci), f)); } catch { /* already gone */ }
    }
    return { scientificName: sci, fileName: clip.fileName };
  }
  return null;
}

/** Delete a flagged photo and remember its id, so the fetch script never takes it again. */
export function rejectPhoto(id, opts = {}) {
  const dir = photosDir(opts);
  const credits = readJson(join(dir, 'credits.json'), null);
  for (const [sci, list] of Object.entries(credits?.species ?? {})) {
    const photo = list.find((p) => String(p.id) === String(id));
    if (!photo) continue;
    credits.species[sci] = list.filter((p) => p !== photo);
    credits.rejected = [...new Set([...(credits.rejected ?? []), photo.id])];
    writeJson(join(dir, 'credits.json'), credits);
    try { unlinkSync(join(dir, folderOf(sci), photo.file)); } catch { /* already gone */ }
    return { scientificName: sci, id: String(photo.id) };
  }
  return null;
}

const indexCache = new Map();
function cached(path, build) {
  let mtime = 0;
  try { mtime = statSync(path).mtimeMs; } catch { /* missing: empty index */ }
  const hit = indexCache.get(path);
  if (hit?.mtime === mtime) return hit.value;
  const value = build();
  indexCache.set(path, { mtime, value });
  return value;
}

/** { bySpecies: Map(sci → [{ id, path, png, date, confidence, source }]), byId: Map(id → clip) } */
export function clipIndex(opts = {}) {
  const dir = learningDir(opts);
  return cached(join(dir, 'manifest.json'), () => {
    const bySpecies = new Map();
    const byId = new Map();
    for (const [sci, list] of Object.entries(readManifest(opts).species)) {
      const garden = list.filter((k) => k.source !== 'xeno-canto');
      // Reference recordings stand in only while the garden has too few of its own
      const use = garden.length >= REFS_BELOW ? garden : list;
      const clips = use.map((k) => {
        const path = join(dir, folderOf(sci), k.fileName);
        return {
          id: k.id, scientificName: sci, path, png: k.png ? `${path}.png` : null, date: k.date, time: k.time,
          confidence: k.confidence, source: k.source ?? 'garden', type: k.type ?? null, credit: k.credit ?? null,
        };
      });
      bySpecies.set(sci, clips);
      for (const c of clips) byId.set(c.id, c);
    }
    return { bySpecies, byId };
  });
}

const dayCache = new Map();
const dayById = new Map();
/**
 * One day's clean clips straight from the mirror: Map(sci → [{ id, path, png, ... }]), up to
 * DAY_PER_SPECIES of each shown species, best first. Cached for five minutes.
 */
export function dayClips(date, opts = {}) {
  const audioBase = opts.audioBase ?? process.env.AUDIO_BASE;
  const hit = dayCache.get(date);
  if (hit && Date.now() - hit.at < 300_000 && !opts.fresh) return hit.value;
  const value = new Map();
  if (audioBase && existsSync(join(audioBase, date))) {
    const rows = getDatabase().prepare(`SELECT Time AS time, Sci_Name AS sci, Confidence AS confidence, File_Name AS fileName
      FROM detections WHERE Date = ? ORDER BY Confidence DESC`).all(date).map((r) => ({ ...r, at: seconds(r.time) }));
    for (const r of rows) {
      if (r.confidence < DAY_MIN_CONFIDENCE) break;
      if ((value.get(r.sci)?.length ?? 0) >= DAY_PER_SPECIES || !isShownOn(r.sci, date)) continue;
      const p = parseClipFilename(r.fileName);
      if (!p || rows.some((o) => o.sci !== r.sci && Math.abs(o.at - r.at) <= ALONE_SECONDS)) continue;
      const path = join(audioBase, date, p.folder, r.fileName);
      if (!existsSync(path)) continue;
      const clip = { id: clipId(r.fileName), scientificName: r.sci, path, png: existsSync(`${path}.png`) ? `${path}.png` : null, date, time: r.time, confidence: r.confidence, source: 'garden', type: null, credit: null };
      if (!value.has(r.sci)) value.set(r.sci, []);
      value.get(r.sci).push(clip);
      if (dayById.size > 5000) dayById.clear();
      dayById.set(clip.id, clip);
    }
  }
  if (dayCache.size > 8) dayCache.clear();
  dayCache.set(date, { at: Date.now(), value });
  return value;
}

/** A clip by its id: from the learning archive, or one of a day's clips handed out by dayClips() */
export function findClip(id, opts = {}) {
  return clipIndex(opts).byId.get(id) ?? dayById.get(id) ?? null;
}

/** { bySpecies: Map(sci → [{ id, path, licence, attribution, page }]), byId } from credits.json */
export function photoIndex(opts = {}) {
  const dir = photosDir(opts);
  return cached(join(dir, 'credits.json'), () => {
    const bySpecies = new Map();
    const byId = new Map();
    for (const [sci, list] of Object.entries(readJson(join(dir, 'credits.json'), {}).species ?? {})) {
      const photos = list.map((p) => ({ ...p, id: String(p.id), scientificName: sci, path: join(dir, folderOf(sci), p.file) }));
      bySpecies.set(sci, photos);
      for (const p of photos) byId.set(p.id, p);
    }
    return { bySpecies, byId };
  });
}

/** For /api/health */
export function learningHealth(opts = {}) {
  const s = readJson(join(learningDir(opts), 'status.json'), null);
  const photos = photoIndex(opts);
  const base = { speciesWithPhotos: photos.bySpecies.size };
  if (!s) return { lastOkAt: null, stale: true, ...base };
  const ageHours = s.lastOkAt ? Math.round((Date.now() - Date.parse(s.lastOkAt)) / 360_000) / 10 : null;
  return {
    lastOkAt: s.lastOkAt, ageHours, stale: ageHours == null || ageHours > STALE_AFTER_HOURS,
    speciesWithClips: s.species, clips: s.kept, references: s.references ?? 0, ...base, error: s.error ?? undefined,
  };
}
