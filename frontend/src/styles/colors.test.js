/**
 * Guard for the design system (DESIGN_SYSTEM.md, section 8): no raw hex colours and no
 * Tailwind default-palette classes in src/. Colours come from tokens (tokens.css,
 * tailwind.config.js), so dark mode and contrast stay correct everywhere.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC = new URL('..', import.meta.url).pathname;
// The token source itself
const ALLOWED = new Set(['styles/tokens.css', 'styles/colors.test.js']);

const OLD_PALETTES = 'forest|bark|sky|gray|slate|zinc|neutral|stone|red|rose|orange|amber|yellow|lime|green|emerald|teal|cyan|blue|indigo|violet|purple|fuchsia|pink';
const PALETTE_CLASS = new RegExp(`(?<![\\w-])(?:bg|text|border(?:-[trblxy])?|ring|fill|stroke|divide|placeholder|from|via|to|outline|decoration)-(?:${OLD_PALETTES})-\\d{2,3}\\b`, 'g');
const OLD_INK = /(?<![\w-])(?:bg|text|border|ring|divide|placeholder)-ink-\d{2,3}\b/g;
const HEX = /#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b(?![\w-])/g;

function files(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(jsx?|css)$/.test(n) ? [p] : [];
  });
}

describe('design tokens only', () => {
  const problems = [];
  for (const f of files(SRC)) {
    const rel = relative(SRC, f);
    if (ALLOWED.has(rel)) continue;
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      for (const re of [PALETTE_CLASS, OLD_INK, HEX]) {
        for (const m of line.matchAll(re)) problems.push(`${rel}:${i + 1}  ${m[0]}`);
      }
    });
  }

  it('has no raw hex colours or non-token colour classes in src/', () => {
    expect(problems).toEqual([]);
  });
});
