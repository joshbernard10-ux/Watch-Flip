import { test } from 'node:test';
import assert from 'node:assert/strict';
import { condTier, analyze } from '../api/_lib/analyze.js';

test('condTier: conditionId base, title refines', () => {
  assert.equal(condTier({ conditionId: 1000, title: 'Rolex 126610LN' }), 'new');
  assert.equal(condTier({ conditionId: 3000, title: 'Rolex 126610LN unworn 2024' }), 'new');
  assert.equal(condTier({ conditionId: 3000, title: 'Rolex 126610LN BNIB stickers on' }), 'new');
  assert.equal(condTier({ conditionId: 3000, title: 'Rolex 126610LN excellent condition' }), 'excellent');
  assert.equal(condTier({ conditionId: 2990, title: 'Rolex 126610LN' }), 'excellent');
  assert.equal(condTier({ conditionId: 3000, title: 'Rolex 126610LN Full Set' }), 'preowned');
  assert.equal(condTier({ conditionId: 3000, title: 'Rolex 126610LN mint but needs service' }), 'fair');
  assert.equal(condTier({ conditionId: 3000, title: 'Rolex 126610LN heavy wear' }), 'fair');
  assert.equal(condTier({ conditionId: 7000, title: 'Rolex 126610LN' }), 'parts');
  assert.equal(condTier({ condition: 'Pre-owned', title: 'Rolex 126610LN' }), 'preowned');
  assert.equal(condTier({ condition: 'New with tags', title: 'Rolex 126610LN' }), 'new');
});

const mk = (id, title, price, conditionId = 3000) => ({ id, title, price, shipping: 0, conditionId, authGuarantee: true, ref: '126610LN' });

test('comps prefer same condition when there are enough', () => {
  const items = [
    mk('t', 'Rolex 126610LN Full Set', 10000),
    mk('p1', 'Rolex 126610LN Full Set', 11000), mk('p2', 'Rolex 126610LN Full Set', 11200), mk('p3', 'Rolex 126610LN Full Set', 11400),
    mk('n1', 'Rolex 126610LN Full Set', 14000, 1000), mk('n2', 'Rolex 126610LN Full Set', 14200, 1000), mk('n3', 'Rolex 126610LN Full Set', 14400, 1000),
  ];
  const t = analyze(items).find((r) => r.id === 't');
  assert.equal(t.cond, 'preowned');
  assert.equal(t.compBasis, 'same');
  assert.equal(t.compPrice, 11200); // unworn listings at $14k are ignored
});

test('falls back to similar condition, then any (flagged)', () => {
  const items = [
    mk('t', 'Rolex 126610LN Full Set excellent', 10000),
    mk('x1', 'Rolex 126610LN Full Set mint', 11500),
    mk('p1', 'Rolex 126610LN Full Set', 11000), mk('p2', 'Rolex 126610LN Full Set', 11200),
    mk('n1', 'Rolex 126610LN Full Set', 14000, 1000),
  ];
  const out = analyze(items);
  const t = out.find((r) => r.id === 't');
  assert.equal(t.compBasis, 'similar'); // excellent + pre-owned, not the unworn one
  assert.equal(t.compCount, 3);
  const n = out.find((r) => r.id === 'n1');
  assert.equal(n.compBasis, 'any');
  assert.ok(n.flags.includes('condition_mixed'));
});
