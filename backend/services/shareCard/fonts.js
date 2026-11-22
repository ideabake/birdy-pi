/**
 * Fonts for share cards: the app's Figtree and Source Serif 4, as static .woff files from the
 * @fontsource packages (satori reads ttf/otf/woff, not the variable woff2 the frontend uses).
 */

import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { dirname, join } from 'path';

const require = createRequire(import.meta.url);
const dir = (pkg) => join(dirname(require.resolve(`${pkg}/package.json`)), 'files');

const FILES = [
  ['Figtree', '@fontsource/figtree', 'figtree-latin-400-normal.woff', 400, 'normal'],
  ['Figtree', '@fontsource/figtree', 'figtree-latin-600-normal.woff', 600, 'normal'],
  ['Figtree', '@fontsource/figtree', 'figtree-latin-700-normal.woff', 700, 'normal'],
  ['Serif', '@fontsource/source-serif-4', 'source-serif-4-latin-400-normal.woff', 400, 'normal'],
  ['Serif', '@fontsource/source-serif-4', 'source-serif-4-latin-600-normal.woff', 600, 'normal'],
  ['Serif', '@fontsource/source-serif-4', 'source-serif-4-latin-600-italic.woff', 600, 'italic'],
];

let fonts = null;
export function getFonts() {
  if (!fonts) {
    fonts = FILES.map(([name, pkg, file, weight, style]) => ({
      name, weight, style, data: readFileSync(join(dir(pkg), file)),
    }));
  }
  return fonts;
}
