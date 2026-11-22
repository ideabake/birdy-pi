/**
 * Catch-up selection: which past days are missing weather.
 * (Only the selection; filling them calls Open-Meteo.)
 */

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { setupFixtures } from './fixtures.js';

const days = ['2026-09-01', '2026-09-02', '2026-09-03', '2026-09-04', '2026-09-05', '2026-09-06'];
const fx = setupFixtures({
  detectionDates: days,
  weatherDates: ['2026-09-01', '2026-09-03', '2026-09-04', '2026-09-06'],
});
const { findMissingWeatherDates } = await import('../scheduler.js');

after(() => rmSync(fx.dir, { recursive: true, force: true }));

test('missing weather: past detection days with no usable row', () => {
  assert.deepEqual(findMissingWeatherDates(), ['2026-09-02', '2026-09-05']);
});
