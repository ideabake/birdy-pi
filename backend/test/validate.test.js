import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isIsoDate, isScientificName, clampInt } from '../utils/validate.js';

test('isIsoDate accepts only real YYYY-MM-DD dates', () => {
  for (const ok of ['2026-11-16', '2024-02-29', '2025-12-27']) assert.ok(isIsoDate(ok), ok);
  for (const bad of ['2026-02-30', '2025-02-29', '2026-13-01', '2026-1-01', "2026-11-15' OR 1=1", '', null, 20261116]) {
    assert.ok(!isIsoDate(bad), String(bad));
  }
});

test('isScientificName rejects path and SQL tricks', () => {
  for (const ok of ['Turdus merula', 'Erithacus rubecula', 'Corvus corone', 'Anser anser']) assert.ok(isScientificName(ok), ok);
  for (const bad of ['../etc/passwd', '..', 'a/b', 'a\\b', '', ' Turdus', 'x'.repeat(101), "Turdus'; DROP", null]) {
    assert.ok(!isScientificName(bad), String(bad));
  }
});

test('clampInt clamps, and falls back on junk', () => {
  const o = { min: 1, max: 500, fallback: 50 };
  assert.equal(clampInt('100000', o), 500);
  assert.equal(clampInt('-5', o), 1);
  assert.equal(clampInt('abc', o), 50);
  assert.equal(clampInt(undefined, o), 50);
  assert.equal(clampInt('3', o), 3);
});
