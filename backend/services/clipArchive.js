/**
 * Clip keeper: the dashboard's own copy of the best recordings, before the Pi deletes them.
 *
 * BirdNET-Pi purges audio after about a month and the mirror (~/birdnet-mirror/By_Date) follows
 * with --delete-after. The Chorus needs a month's best clips long after that (and the print
 * renderer may need them years later), so every night this keeps, for each month and species,
 * the PER_SPECIES highest-confidence clips that still exist anywhere (archive or mirror).
 *
 * - Plain copies (Node can't clone on macOS): ~128 KB a clip, ~20 MB a month, ~250 MB a year.
 * - Each run re-ranks every month the mirror still has, so a missed night (Wi-Fi, sync paused)
 *   is caught up. Older months can't change (their audio is gone) and are left alone.
 * - A clip is removed from the archive only after its replacement is safely copied.
 * - Every species is kept, not just plausible ones: slots are per species, so a misidentified
 *   species never takes another's place, and the eBird filter only knows recent weeks.
 *
 * Layout: <archive>/YYYY-MM/<Species_Folder>/<File_Name>, plus YYYY-MM/manifest.json, and
 * <archive>/status.json for /api/health. Reads birds.db and the mirror; never writes to either.
 */

import {
  existsSync, mkdirSync, readdirSync, copyFileSync, renameSync, unlinkSync, rmdirSync,
  writeFileSync, readFileSync, statSync,
} from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDatabase } from '../db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ARCHIVE_DIR = join(__dirname, '..', 'soundscapes', 'clips');
export const PER_SPECIES = 3;
const STALE_AFTER_HOURS = 48;

/** Species_Name-77-2026-11-15-birdnet-15:45:16.mp3 → its folder in By_Date ("Species_Name") */
export function parseClipFilename(fileName) {
  const m = /^(.+?)-(\d+)-(\d{4}-\d{2}-\d{2})-birdnet-(.+)\.mp3$/.exec(fileName ?? '');
  return m ? { folder: m[1], confidence: Number(m[2]), date: m[3], time: m[4] } : null;
}

const archiveDirFor = (opts) => opts.archiveDir ?? process.env.CLIP_ARCHIVE_DIR ?? DEFAULT_ARCHIVE_DIR;
const monthBounds = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${ym}-01`, `${ym}-${String(last).padStart(2, '0')}`];
};

/** Months the mirror still holds at least one day of */
function mirrorMonths(audioBase) {
  if (!audioBase || !existsSync(audioBase)) return [];
  return [...new Set(readdirSync(audioBase).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).map((d) => d.slice(0, 7)))].sort();
}

function cloneInto(src, dst) {
  mkdirSync(dirname(dst), { recursive: true });
  const tmp = `${dst}.part`;
  copyFileSync(src, tmp);
  renameSync(tmp, dst);
}

/**
 * Keep the best clips for one month. Returns { month, species, kept, copied, removed, lost }.
 */
export function archiveMonth(month, { audioBase = process.env.AUDIO_BASE, perSpecies = PER_SPECIES, dryRun = false, ...opts } = {}) {
  const root = join(archiveDirFor(opts), month);
  const [start, end] = monthBounds(month);
  const rows = getDatabase().prepare(`
    SELECT Date AS date, Time AS time, Sci_Name AS sci, Com_Name AS com, Confidence AS confidence, File_Name AS fileName
    FROM detections
    WHERE Date BETWEEN ? AND ? AND File_Name IS NOT NULL AND File_Name != ''
    ORDER BY Sci_Name, Confidence DESC, Date, Time
  `).all(start, end);

  const bySpecies = new Map();
  for (const r of rows) {
    if (!bySpecies.has(r.sci)) bySpecies.set(r.sci, []);
    bySpecies.get(r.sci).push(r);
  }

  const stats = { month, species: 0, kept: 0, copied: 0, removed: 0, lost: 0 };
  const manifest = { month, updatedAt: new Date().toISOString(), perSpecies, species: {} };

  for (const [sci, list] of bySpecies) {
    const keep = [];
    let ok = true;
    for (const r of list) {
      if (keep.length >= perSpecies) break;
      const p = parseClipFilename(r.fileName);
      if (!p) continue;
      const rel = join(p.folder, r.fileName);
      const archived = join(root, rel);
      const source = audioBase ? join(audioBase, r.date, p.folder, r.fileName) : null;
      if (existsSync(archived)) {
        keep.push({ ...r, rel });
      } else if (source && existsSync(source)) {
        if (!dryRun) {
          try { cloneInto(source, archived); } catch (e) {
            // The sync may delete a file mid-copy; try the next candidate, and remove nothing this run
            console.warn(`[Clips] Could not copy ${r.fileName}: ${e.message}`);
            ok = false;
            continue;
          }
        }
        stats.copied++;
        keep.push({ ...r, rel });
      } else {
        stats.lost++;
      }
    }
    if (!keep.length) continue;
    stats.species++;
    stats.kept += keep.length;
    manifest.species[sci] = keep.map(({ date, time, com, confidence, fileName, rel }) => ({ date, time, commonName: com, confidence, fileName, path: rel }));

    // Anything else archived for this species has been displaced by a better clip
    const folder = join(root, parseClipFilename(keep[0].fileName).folder);
    if (ok && !dryRun && existsSync(folder)) {
      const wanted = new Set(keep.map((k) => k.fileName));
      for (const f of readdirSync(folder)) {
        if (!wanted.has(f) && (f.endsWith('.mp3') || f.endsWith('.part'))) {
          unlinkSync(join(folder, f));
          stats.removed++;
        }
      }
    }
  }

  if (!dryRun && stats.kept) {
    mkdirSync(root, { recursive: true });
    writeFileSync(join(root, 'manifest.json'), JSON.stringify(manifest, null, 2));
    // Empty species folders left by removals
    for (const f of readdirSync(root)) {
      const d = join(root, f);
      if (statSync(d).isDirectory() && readdirSync(d).length === 0) rmdirSync(d);
    }
  }
  return stats;
}

/**
 * Nightly run: every month the mirror still holds. Writes status.json; never throws.
 */
export function archiveClips(opts = {}) {
  const audioBase = opts.audioBase ?? process.env.AUDIO_BASE;
  const dir = archiveDirFor(opts);
  const months = opts.months ?? mirrorMonths(audioBase);
  const started = Date.now();
  const results = [];
  let error = null;
  try {
    if (!audioBase || !existsSync(audioBase)) throw new Error(`Audio mirror not found (AUDIO_BASE=${audioBase})`);
    for (const m of months) results.push(archiveMonth(m, { ...opts, audioBase }));
  } catch (e) {
    error = e.message;
    console.error('[Clips] Archive run failed:', e.message);
  }
  if (!opts.dryRun) {
    const prev = readStatus(opts);
    const status = {
      lastRunAt: new Date().toISOString(),
      lastOkAt: error ? prev?.lastOkAt ?? null : new Date().toISOString(),
      error,
      seconds: Math.round((Date.now() - started) / 100) / 10,
      months: results,
    };
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'status.json'), JSON.stringify(status, null, 2));
  }
  const total = results.reduce((s, r) => ({ copied: s.copied + r.copied, removed: s.removed + r.removed, kept: s.kept + r.kept }), { copied: 0, removed: 0, kept: 0 });
  console.log(`[Clips] ${opts.dryRun ? 'Dry run: ' : ''}${months.length} months, ${total.kept} clips kept, ${total.copied} copied, ${total.removed} removed${error ? `; error: ${error}` : ''}`);
  return { months: results, error, ...total };
}

export function readStatus(opts = {}) {
  try { return JSON.parse(readFileSync(join(archiveDirFor(opts), 'status.json'), 'utf8')); } catch { return null; }
}

/** For /api/health */
export function clipArchiveHealth(opts = {}) {
  const s = readStatus(opts);
  if (!s) return { lastOkAt: null, stale: true };
  const ageHours = s.lastOkAt ? Math.round((Date.now() - Date.parse(s.lastOkAt)) / 360_000) / 10 : null;
  return { lastOkAt: s.lastOkAt, ageHours, stale: ageHours == null || ageHours > STALE_AFTER_HOURS, error: s.error ?? undefined };
}

/** Archived clips for a month, best first per species (for the Chorus) */
export function archivedClips(month, opts = {}) {
  const root = join(archiveDirFor(opts), month);
  try {
    const m = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
    return Object.entries(m.species).map(([scientificName, clips]) => ({
      scientificName,
      clips: clips.map((c) => ({ ...c, filePath: join(root, c.path) })).filter((c) => existsSync(c.filePath)),
    }));
  } catch {
    return [];
  }
}
