/**
 * Share cards: a validated request ({kind, shape, look, data}) becomes a PNG.
 * satori lays the template out as SVG with the app's fonts; resvg rasterises it.
 * The page decides what the card says; this only draws it. Recent renders are kept in memory,
 * so toggling back and forth in the share sheet is instant.
 */

import { createHash } from 'crypto';
import { existsSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join, resolve, sep } from 'path';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { getFonts } from './fonts.js';
import { getTheme } from './theme.js';
import { SHAPES } from './frame.js';
import { validateShareRequest, ShareInputError } from './validate.js';
import { getPhoto } from './photos.js';
import { factCard } from './templates/fact.js';
import { gardenYearCard } from './templates/gardenYear.js';
import { todayCard } from './templates/today.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BACKEND = resolve(__dirname, '..', '..');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const TEMPLATES = { fact: factCard, gardenYear: gardenYearCard, today: todayCard };

/** Photos and artwork are fetched here, so templates stay pure layout. */
async function resolveAssets({ kind, data }, loadPhoto) {
  if (kind === 'fact') return { ...data, photo: data.scientificName ? await loadPhoto(data.scientificName) : null };
  if (kind === 'today') {
    const photos = await Promise.all(data.top.map((b) => loadPhoto(b.scientificName)));
    return { ...data, top: data.top.map((b, i) => ({ ...b, photo: photos[i] })) };
  }
  return data;
}

const cache = new Map();
const CACHE_MAX = 30;

export async function renderCard(body, { loadPhoto = getPhoto } = {}) {
  const req = validateShareRequest(body);
  const key = createHash('sha1').update(JSON.stringify(req)).digest('hex');
  if (cache.has(key)) {
    const png = cache.get(key);
    cache.delete(key); cache.set(key, png); // most recent last
    return png;
  }
  const s = SHAPES[req.shape];
  const t = getTheme(req.look);
  const data = await resolveAssets(req, loadPhoto);
  const tree = TEMPLATES[req.kind](data, { t, s, footerLine: process.env.SHARE_FOOTER || 'Heard in the garden' });
  const svg = await satori(tree, { width: s.w, height: s.h, fonts: getFonts() });
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: s.w }, font: { loadSystemFonts: false } }).render().asPng();
  cache.set(key, png);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return png;
}

export { ShareInputError };
