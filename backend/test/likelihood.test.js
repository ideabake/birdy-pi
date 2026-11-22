/**
 * Likelihood score: the pure scoring rule (services/likelihood.js) on hand-made inputs, and the
 * garden state helper. The shown/held-back thresholds and caps are the documented ones.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupFixtures } from './fixtures.js';

setupFixtures();
const { scoreSpeciesDay, gardenStateFn, bandOf, PARAMS } = await import('../services/likelihood.js');

const reg = (freq, { local = { hits: 5, days: 50 }, county = { hits: 5, days: 50 }, recentFeed = false, matched = true } = {}) =>
  ({ freq, local, county, recentFeed, matched });

test('a common local bird is expected, whatever the garden says', () => {
  const s = scoreSpeciesDay({ regional: reg(0.8), garden: 'none', dayCount: 1, dayMaxConf: 0.71 });
  assert.equal(s.score, 70);
  assert.equal(s.band, 'expected');
  assert.equal(s.shown, true);
});

test('a common bird heard in a settled spell scores 100', () => {
  assert.equal(scoreSpeciesDay({ regional: reg(0.5), garden: 'spell' }).score, 100);
});

test('a bird eBird never records here is held back even after months of detections', () => {
  // Short-toed Treecreeper: settled spells in the garden, but no local records
  const s = scoreSpeciesDay({ regional: reg(0, { local: { hits: 0, days: 80 }, county: { hits: 0, days: 80 } }), garden: 'spell', dayCount: 6, dayMaxConf: 0.9 });
  assert.equal(s.score, 0);
  assert.equal(s.shown, false);
  assert.equal(s.parts.trust, 0);
  assert.match(s.reason, /0 of 80 days/);
});

test('a scarce bird is shown only when that day backs it up', () => {
  // freq 0.06 → R 0.24 → 17: "Unlikely" band
  const one = scoreSpeciesDay({ regional: reg(0.06), garden: 'none', dayCount: 1, dayMaxConf: 0.72 });
  assert.equal(one.band, 'unlikely');
  assert.equal(one.shown, false);
  assert.match(one.reason, /single low-confidence detection/);
  assert.equal(scoreSpeciesDay({ regional: reg(0.06), garden: 'none', dayCount: 2, dayMaxConf: 0.72 }).shown, true);
  assert.equal(scoreSpeciesDay({ regional: reg(0.06), garden: 'none', dayCount: 1, dayMaxConf: PARAMS.CORROB_CONF }).shown, true);
});

test('curated status caps the score; allow always shows', () => {
  assert.equal(scoreSpeciesDay({ regional: reg(0.9), garden: 'spell', status: 'not_british', dayCount: 50 }).score, PARAMS.CAP_NOT_BRITISH);
  const vag = scoreSpeciesDay({ regional: reg(0.9), garden: 'spell', status: 'vagrant', dayCount: 50, dayMaxConf: 0.99 });
  assert.equal(vag.score, PARAMS.CAP_VAGRANT);
  assert.equal(vag.band, 'very_unlikely');
  assert.equal(vag.shown, false, 'a vagrant is held for review however many detections that day');
  assert.equal(scoreSpeciesDay({ regional: reg(0), garden: 'none', status: 'allow' }).score, 100);
});

test('a coastal bird is halved unless the nearby reserves report it', () => {
  const away = scoreSpeciesDay({ regional: reg(0.2, { local: { hits: 0, days: 60 } }), garden: 'none', status: 'coastal' });
  const here = scoreSpeciesDay({ regional: reg(0.2, { local: { hits: 3, days: 60 } }), garden: 'none', status: 'coastal' });
  assert.equal(away.score * 2, here.score);
  assert.equal(away.parts.cappedBy, 'coastal');
});

test('your verdict wins over everything', () => {
  const acc = scoreSpeciesDay({ regional: reg(0), garden: 'none', status: 'not_british', override: 'accept' });
  assert.equal(acc.score, 100);
  assert.equal(acc.shown, true);
  const rej = scoreSpeciesDay({ regional: reg(0.9), garden: 'spell', override: 'reject', dayCount: 99 });
  assert.equal(rej.score, 0);
  assert.equal(rej.shown, false);
});

test('a sighting shows that day, even over a Reject or a cap', () => {
  const low = scoreSpeciesDay({ regional: reg(0), garden: 'none', status: 'not_british', sighted: true });
  assert.equal(low.score, 100);
  assert.equal(low.shown, true);
  assert.equal(low.reason, 'You saw it that day');
  assert.equal(low.parts.sighted, true);
  const rej = scoreSpeciesDay({ regional: reg(0.9), garden: 'spell', override: 'reject', sighted: true });
  assert.equal(rej.shown, true);
  assert.equal(scoreSpeciesDay({ regional: reg(0.9), garden: 'spell' }).parts.sighted, false);
});

test('no history or no eBird name never hides a bird on regional grounds alone', () => {
  const none = scoreSpeciesDay({ regional: { freq: null, local: null, county: null, matched: true }, garden: 'none' });
  assert.equal(none.shown, true);
  assert.match(none.reason, /Not enough eBird history/);
  const unmatched = scoreSpeciesDay({ regional: { freq: null, local: null, county: null, matched: false }, garden: 'none' });
  assert.equal(unmatched.shown, true);
  assert.match(unmatched.reason, /Not matched/);
});

test('the recent eBird feed lifts a bird that is about now', () => {
  const s = scoreSpeciesDay({ regional: reg(0, { recentFeed: true }), garden: 'none' });
  assert.equal(s.score, Math.round(100 * PARAMS.W_R * PARAMS.RECENT_FEED_R));
  assert.equal(s.shown, true);
});

test('bands', () => {
  assert.equal(bandOf(100).key, 'expected');
  assert.equal(bandOf(60).key, 'expected');
  assert.equal(bandOf(59).key, 'possible');
  assert.equal(bandOf(10).key, 'unlikely');
  assert.equal(bandOf(9).key, 'very_unlikely');
});

test('garden state: in a spell, near qualifying days, or neither', () => {
  const ds = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2026, 2, 1 + i)).toISOString().slice(0, 10));
  const conf = ds.map((_, i) => (i === 5 || i === 7 || i === 9 ? 1 : 0));
  const state = gardenStateFn(ds, conf, [{ arrival: ds[40], departure: ds[50] }]);
  assert.equal(state(ds[45]), 'spell');
  assert.equal(state(ds[7]), 'near');
  assert.equal(state(ds[25]), 'near', 'three qualifying days within 21 days');
  assert.equal(state(ds[31]), 'none');
  assert.equal(state('2025-01-01'), 'none');
});
