#!/usr/bin/env node
/**
 * Fetch a few Creative Commons photos of each curriculum species from iNaturalist, for Learning's
 * sight questions (one Wikipedia photo per bird teaches the photo, not the bird).
 *
 *   node scripts/fetch_learning_photos.js --dry-run     list what would be fetched
 *   node scripts/fetch_learning_photos.js               fetch what is missing (resumable)
 *   node scripts/fetch_learning_photos.js --species "Turdus merula"
 *
 * Uses each taxon's own photos (the ones iNaturalist's curators chose to show the species), in
 * their order, keeping those with a Creative Commons licence that allows changes (no "-nd", no
 * "all rights reserved"). Stores <photos>/<Genus_species>/<photoId>.jpg (the 500 px size) and
 * <photos>/credits.json with photographer, licence and link. Polite: one request at a time with a
 * second between them, and a species that already has enough photos is not asked for again.
 * A photo someone flagged as bad (credits.json `rejected`) is never fetched again.
 */

import { existsSync, mkdirSync, writeFileSync, renameSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import '../config/site.js';


const { loadCurriculum } = await import('../services/learning/curriculum.js');
const { photosDir, folderOf } = await import('../services/learning/media.js');

const PER_SPECIES = 6;
const GAP_MS = 1000;
const API = 'https://api.inaturalist.org/v1';
const HEADERS = { 'User-Agent': 'garden-bird-dashboard/1.0 (personal, non-commercial)', Accept: 'application/json' };

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const only = args.includes('--species') ? args[args.indexOf('--species') + 1] : null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const usable = (licence) => typeof licence === 'string' && licence.startsWith('cc') && !licence.includes('nd');

async function getJson(url) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return res.json();
}

const dir = photosDir();
const creditsPath = join(dir, 'credits.json');
let credits = { source: 'iNaturalist', updatedAt: null, species: {}, rejected: [] };
try { credits = JSON.parse(readFileSync(creditsPath, 'utf8')); } catch { /* first run */ }
const save = () => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${creditsPath}.tmp`, JSON.stringify({ ...credits, updatedAt: new Date().toISOString() }, null, 2));
  renameSync(`${creditsPath}.tmp`, creditsPath);
};

const species = [...loadCurriculum().species.values()].filter((s) => !only || s.sci === only);
let fetched = 0;
let failed = 0;

for (const s of species) {
  const have = (credits.species[s.sci] ?? []).filter((p) => existsSync(join(dir, folderOf(s.sci), p.file)));
  if (have.length >= PER_SPECIES) {
    console.log(`${s.name}: has ${have.length}`);
    continue;
  }
  try {
    const found = await getJson(`${API}/taxa?q=${encodeURIComponent(s.inat)}&rank=species&is_active=true&per_page=30`);
    await sleep(GAP_MS);
    const taxon = found.results.find((t) => t.name === s.inat) ?? null;
    if (!taxon) throw new Error('no taxon with that name');
    const detail = await getJson(`${API}/taxa/${taxon.id}`);
    await sleep(GAP_MS);
    const photos = (detail.results[0]?.taxon_photos ?? []).map((tp) => tp.photo)
      .filter((p) => p && usable(p.license_code) && (p.medium_url || p.url));
    const rejected = new Set((credits.rejected ?? []).map(String));
    const wanted = photos.filter((p) => !rejected.has(String(p.id)) && !have.some((h) => String(h.id) === String(p.id))).slice(0, PER_SPECIES - have.length);
    console.log(`${s.name}: ${have.length} stored, ${photos.length} usable on iNaturalist, ${dryRun ? 'would fetch' : 'fetching'} ${wanted.length}`);
    if (dryRun) continue;

    for (const p of wanted) {
      const url = p.medium_url ?? p.url.replace('square', 'medium');
      const res = await fetch(url, { headers: { 'User-Agent': HEADERS['User-Agent'] }, signal: AbortSignal.timeout(30_000) });
      if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) {
        console.warn(`  photo ${p.id}: ${res.status}, skipped`);
        continue;
      }
      const file = `${p.id}.jpg`;
      const folder = join(dir, folderOf(s.sci));
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, `${file}.part`), Buffer.from(await res.arrayBuffer()));
      renameSync(join(folder, `${file}.part`), join(folder, file));
      have.push({ id: p.id, file, licence: p.license_code, attribution: p.attribution, page: `https://www.inaturalist.org/photos/${p.id}` });
      fetched++;
      await sleep(GAP_MS);
    }
    credits.species[s.sci] = have;
    save();
  } catch (error) {
    failed++;
    console.warn(`${s.name}: ${error.message}`);
  }
}

console.log(dryRun ? 'Dry run: nothing fetched.' : `Fetched ${fetched} photos${failed ? `, ${failed} species failed` : ''}.`);
process.exit(failed ? 1 : 0);
