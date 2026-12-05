import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, profitAt, resaleFee, ebayFee } from '../api/_lib/analyze.js';

test('resale fee is charged on sale price plus buyer sales tax', () => {
  assert.equal(resaleFee(1000, undefined, 0), ebayFee(1000));
  assert.equal(resaleFee(10000, undefined, 0.06), ebayFee(10600));
  assert.ok(resaleFee(10000, undefined, 0.06) > ebayFee(10000));
});

test('purchase cost includes sales tax on price + shipping', () => {
  const mk = (id, price, shipping = 0) => ({ id, title: 'Rolex 126610LN Full Set', price, shipping, conditionId: 3000, authGuarantee: true, ref: '126610LN' });
  const items = [mk('t', 11000, 100), mk('a', 12400), mk('b', 12800), mk('c', 13200)];
  const t = analyze(items, { shipOut: 35, taxRate: 0.06 }).find((r) => r.id === 't');
  assert.equal(t.subtotal, 11100);
  assert.equal(t.tax, 666);
  assert.equal(t.cost, 11766);
  assert.equal(t.netProfit, profitAt(12800, 11766, 35, undefined, 0.06));
  // Tax turns this from a clear profit into a much thinner one
  const noTax = analyze(items, { shipOut: 35, taxRate: 0 }).find((r) => r.id === 't');
  assert.ok(noTax.netProfit - t.netProfit > 666);
});
