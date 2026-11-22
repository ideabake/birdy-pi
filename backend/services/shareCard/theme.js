/**
 * Share-card colours, read from the app's design tokens (frontend/src/styles/tokens.css) so the
 * images stay in step with the app and no colour is written here twice.
 *
 * Two looks:
 *   field  the deep green of the hero cards, light ink, a heat ramp that glows out of the green
 *   paper  the light page: page background, ink, the light heat ramp
 */

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const TOKENS_PATH = join(__dirname, '..', '..', '..', 'frontend', 'src', 'styles', 'tokens.css');

/** Parse one theme block's `--name: r g b;` lines into { name: [r, g, b] }. */
function parseBlock(css, selector) {
  const at = css.indexOf(selector);
  if (at < 0) throw new Error(`tokens.css: no ${selector} block`);
  const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
  const out = {};
  for (const m of body.matchAll(/--([a-z0-9-]+):\s*(\d+)\s+(\d+)\s+(\d+)\s*;/g)) {
    out[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
  }
  return out;
}

export function parseTokens(css) {
  return { light: parseBlock(css, '[data-theme="light"]'), dark: parseBlock(css, '[data-theme="dark"]') };
}

export const rgb = ([r, g, b], a = 1) => (a === 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${a})`);
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

const STATUS = {
  resident: 'status-resident', summer_visitor: 'status-summer', winter_visitor: 'status-winter',
  passage_migrant: 'status-passage',
};

function build({ light, dark }, look) {
  if (look === 'field') {
    const bg = light.field;
    const glow = dark['seq-7'];
    return {
      look,
      bg: rgb(bg),
      // A soft lift in the top corner so the green has depth, not a flat fill
      bgImage: `radial-gradient(circle at 85% 0%, ${rgb(mix(bg, glow, 0.22))} 0%, ${rgb(bg)} 60%)`,
      panel: rgb(light['on-player'], 0.07),
      ink: rgb(light['on-player']),
      ink2: rgb(dark['ink-2']),
      ink3: rgb(mix(dark['ink-3'], bg, 0.1)),
      line: rgb(light['on-player'], 0.14),
      accent: rgb(dark['accent-strong']),
      sun: rgb(dark.sun),
      ring: rgb(light['on-player']),
      // Empty weeks are a faint tint; activity climbs from the green towards the ramp's brightest step
      heat: [rgb(light['on-player'], 0.06), ...[1, 2, 3, 4, 5, 6, 7].map((s) => rgb(mix(bg, glow, 0.18 + (s - 1) * (0.82 / 6))))],
      status: (s) => rgb(dark[STATUS[s] ?? 'status-other']),
    };
  }
  return {
    look: 'paper',
    bg: rgb(light.page),
    bgImage: null,
    panel: rgb(light.sunken),
    ink: rgb(light.ink),
    ink2: rgb(light['ink-2']),
    ink3: rgb(light['ink-3']),
    line: rgb(light.line),
    accent: rgb(light.accent),
    sun: rgb(light.sun),
    ring: rgb(light.surface),
    heat: [0, 1, 2, 3, 4, 5, 6, 7].map((s) => rgb(s === 0 ? light.sunken : light[`seq-${s}`])),
    status: (s) => rgb(light[STATUS[s] ?? 'status-other']),
  };
}

let cached = null;
export function getTheme(look) {
  if (!cached) cached = parseTokens(readFileSync(TOKENS_PATH, 'utf8'));
  return build(cached, look);
}
