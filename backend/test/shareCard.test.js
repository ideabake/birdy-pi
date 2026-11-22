/**
 * Share cards: every template renders a PNG of the right size in both shapes and both looks,
 * the colours come from tokens.css, and bad requests are refused with a reason.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { renderCard, ShareInputError } from '../services/shareCard/render.js';
import { validateShareRequest } from '../services/shareCard/validate.js';
import { parseTokens, getTheme, TOKENS_PATH } from '../services/shareCard/theme.js';
import { sizedThumb } from '../services/shareCard/photos.js';
import { emphasised } from '../services/shareCard/frame.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'shareCards.json'), 'utf8'));
// A 1×1 PNG stands in for bird photos, so the tests never touch the network
const DOT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const loadPhoto = async () => DOT;

const pngSize = (buf) => {
  assert.equal(buf.subarray(1, 4).toString(), 'PNG');
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
};

const SIZES = { portrait: [1080, 1350], story: [1080, 1920] };
const JOBS = [['fact', fx.fact[0]], ['fact', fx.fact[1]], ['gardenYear', fx.gardenYear], ['today', fx.today]];

for (const [kind, data] of JOBS) {
  for (const shape of ['portrait', 'story']) {
    for (const look of ['field', 'paper']) {
      test(`${kind} renders as a ${shape} ${look} PNG`, async () => {
        const png = await renderCard({ kind, shape, look, data }, { loadPhoto });
        assert.deepEqual(pngSize(png), SIZES[shape]);
      });
    }
  }
}

test('the same request comes back from the cache', async () => {
  const body = { kind: 'fact', shape: 'portrait', look: 'paper', data: fx.fact[2] };
  const a = await renderCard(body, { loadPhoto });
  const b = await renderCard(body, { loadPhoto });
  assert.equal(a, b);
});

test('bad requests are refused with a reason', () => {
  const ok = { kind: 'fact', shape: 'portrait', look: 'field', data: { headline: 'Hello' } };
  const bad = [
    { ...ok, kind: 'poster' },
    { ...ok, shape: 'square' },
    { ...ok, look: 'neon' },
    { ...ok, data: null },
    { ...ok, data: {} },
    { ...ok, data: { headline: 'x'.repeat(201) } },
    { ...ok, data: { headline: 'Hi', scientificName: '../../etc/passwd' } },
    { ...ok, kind: 'gardenYear', data: { ...fx.gardenYear, rows: Array(41).fill(fx.gardenYear.rows[0]) } },
    { ...ok, kind: 'gardenYear', data: { ...fx.gardenYear, rows: [{ ...fx.gardenYear.rows[0], steps: [9] }] } },
    { ...ok, kind: 'today', data: { ...fx.today, hours: fx.today.hours.slice(0, 12) } },
  ];
  for (const b of bad) assert.throws(() => validateShareRequest(b), ShareInputError, JSON.stringify(b).slice(0, 80));
  assert.equal(validateShareRequest(ok).data.headline, 'Hello');
});

test('colours come from tokens.css, in both looks', () => {
  const tokens = parseTokens(readFileSync(TOKENS_PATH, 'utf8'));
  assert.deepEqual(tokens.light.field, [31, 61, 43]);
  assert.equal(tokens.dark['seq-7'].length, 3);
  const field = getTheme('field');
  const paper = getTheme('paper');
  assert.equal(field.bg, 'rgb(31, 61, 43)');
  assert.equal(paper.bg, `rgb(${tokens.light.page.join(', ')})`);
  assert.equal(field.heat.length, 8);
  assert.equal(paper.heat[7], `rgb(${tokens.light['seq-7'].join(', ')})`);
});

test('numbers are picked out without trailing punctuation', () => {
  const parts = emphasised('648 detections by 09:45, against 1,234.', 'X');
  const nums = parts.filter((p) => typeof p !== 'string').map((p) => p.props.children);
  assert.deepEqual(nums, ['648', '09:45', '1,234']);
});

test('photos ask Wikimedia for a standard thumbnail width', () => {
  const thumb = 'https://thumb.wikimedia.org/x/thumb/a/ab/Bird.jpg/330px-Bird.jpg';
  assert.equal(sizedThumb({ thumbnail: { source: thumb }, originalimage: { width: 2000 } }), thumb.replace('330px', '500px'));
  assert.equal(sizedThumb({ thumbnail: { source: thumb }, originalimage: { width: 400, source: 'https://u/Bird.jpg' } }), 'https://u/Bird.jpg');
  assert.equal(sizedThumb({}), null);
});
