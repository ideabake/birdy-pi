/**
 * Bird photos for share cards, as data URIs. The page shows Wikipedia thumbnails straight from
 * Wikimedia; a card needs the bytes (and a larger size), so the server fetches them once and
 * keeps them in data/share-photos/. A miss is remembered for the life of the process.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { isScientificName } from '../../utils/validate.js';
import { EXTERNAL_API_TIMEOUT_MS } from '../../config/http.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIR = process.env.SHARE_PHOTOS_DIR || join(__dirname, '..', '..', 'data', 'share-photos');
const UA = { 'User-Agent': 'BirdNetDashboard/1.0 (share cards)' };
// Wikimedia only serves its standard thumbnail widths (250, 330, 500, 960…); others are a 400
const WIDTH = 500;
const misses = new Set();

const fileFor = (sci, ext) => join(DIR, `${sci.replace(/[^A-Za-z]+/g, '_')}.${ext}`);
const toUri = (buf, ext) => `data:image/${ext === 'png' ? 'png' : 'jpeg'};base64,${buf.toString('base64')}`;

/** A Wikimedia thumbnail URL at WIDTH px, if the original is at least that wide. */
export function sizedThumb(summary) {
  const th = summary?.thumbnail?.source;
  const orig = summary?.originalimage;
  if (!th) return null;
  if (orig?.width >= WIDTH && /\/\d+px-/.test(th)) return th.replace(/\/\d+px-/, `/${WIDTH}px-`);
  return orig?.source && /\.(jpe?g|png)$/i.test(orig.source) && orig.width <= 1600 ? orig.source : th;
}

export async function getPhoto(scientificName) {
  if (!isScientificName(scientificName) || misses.has(scientificName)) return null;
  for (const ext of ['jpg', 'png']) {
    const f = fileFor(scientificName, ext);
    if (existsSync(f)) return toUri(readFileSync(f), ext);
  }
  try {
    const sum = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(scientificName)}`,
      { headers: UA, signal: AbortSignal.timeout(EXTERNAL_API_TIMEOUT_MS) });
    const summary = sum.ok ? await sum.json() : null;
    const url = sizedThumb(summary);
    if (!url) { misses.add(scientificName); return null; }
    let img = await fetch(url, { headers: UA, signal: AbortSignal.timeout(EXTERNAL_API_TIMEOUT_MS) });
    if (!img.ok && url !== summary.thumbnail.source) {
      img = await fetch(summary.thumbnail.source, { headers: UA, signal: AbortSignal.timeout(EXTERNAL_API_TIMEOUT_MS) });
    }
    const type = img.headers.get('content-type') || '';
    const ext = type.includes('png') ? 'png' : type.includes('jpeg') ? 'jpg' : null;
    if (!img.ok || !ext) { misses.add(scientificName); return null; }
    const buf = Buffer.from(await img.arrayBuffer());
    mkdirSync(DIR, { recursive: true });
    writeFileSync(fileFor(scientificName, ext), buf);
    return toUri(buf, ext);
  } catch (err) {
    console.warn(`share photo for ${scientificName}: ${err.message}`);
    return null; // not remembered as a miss: the network may be back next time
  }
}
