import { test } from 'node:test';
import assert from 'node:assert/strict';
import { median, quantile, bootstrapMedianCI, spearman } from '../utils/stats.js';

test('median and quantile', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(median([]), null);
  assert.equal(quantile([1, 2, 3, 4, 5], 0.25), 2);
  assert.equal(quantile([10, 20], 0.5), 15);
});

test('bootstrap interval is deterministic and contains the median', () => {
  const v = [1, 2, 2, 3, 3, 3, 4, 4, 5, 9];
  const a = bootstrapMedianCI(v, { seed: 5 });
  const b = bootstrapMedianCI(v, { seed: 5 });
  assert.deepEqual(a, b);
  assert.ok(a[0] <= median(v) && median(v) <= a[1]);
});

test('spearman: perfect, inverse, and ties', () => {
  assert.equal(spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1);
  assert.equal(spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1);
  assert.ok(Math.abs(spearman([1, 1, 2, 2], [1, 2, 1, 2])) < 1e-9);
});
