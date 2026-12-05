import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, quantile, profitAt } from '../api/_lib/analyze.js';

test('quantile interpolates', () => {
  assert.equal(quantile([10, 20, 30, 40, 50], 0.25), 20);
  assert.equal(quantile([10, 20, 30, 40], 0.25), 17.5);
  assert.equal(quantile([5], 0.75), 5);
  assert.equal(quantile([], 0.5), null);
});

test('resale and profit come back as a range around the median', () => {
  const mk = (id, price) => ({ id, title: 'Rolex 126610LN Full Set', price, shipping: 0, conditionId: 3000, authGuarantee: true, ref: '126610LN' });
  const items = [mk('t', 11000), mk('a', 12000), mk('b', 12400), mk('c', 12800), mk('d', 13200), mk('e', 13600)];
  const t = analyze(items, { shipOut: 35 }).find((r) => r.id === 't');
  assert.equal(t.compLow, 12400);
  assert.equal(t.compPrice, 12800);
  assert.equal(t.compHigh, 13200);
  assert.ok(t.profitLow < t.netProfit && t.netProfit < t.profitHigh);
  assert.equal(t.profitLow, profitAt(12400, 11000, 35));
  assert.equal(t.profitHigh, profitAt(13200, 11000, 35));
});
