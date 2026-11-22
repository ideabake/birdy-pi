/**
 * Render every share-card template in both shapes and both looks from the test fixtures, for
 * eyeballing a design change. Fetches real bird photos (cached in data/share-photos/).
 *   node scripts/render_share_samples.js [outDir] [--no-photos]
 */

import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { renderCard } from '../services/shareCard/render.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const out = process.argv.slice(2).find((a) => !a.startsWith('--')) || join(__dirname, '..', 'data', 'share-samples');
const noPhotos = process.argv.includes('--no-photos');
const fx = JSON.parse(readFileSync(join(__dirname, '..', 'test', 'fixtures', 'shareCards.json'), 'utf8'));
mkdirSync(out, { recursive: true });

const jobs = [
  ...fx.fact.map((data, i) => ['fact', data, `fact${i + 1}`]),
  ['gardenYear', fx.gardenYear, 'gardenYear'],
  ['today', fx.today, 'today'],
];
for (const [kind, data, name] of jobs) {
  for (const shape of ['portrait', 'story']) {
    for (const look of ['field', 'paper']) {
      const t0 = Date.now();
      const png = await renderCard({ kind, shape, look, data }, noPhotos ? { loadPhoto: async () => null } : {});
      const file = join(out, `${name}-${shape}-${look}.png`);
      writeFileSync(file, png);
      console.log(`${file}  ${Date.now() - t0} ms`);
    }
  }
}
