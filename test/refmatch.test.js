import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refMatcher, canonRef, isNotAWatch } from '../api/_lib/analyze.js';

test('canonRef', () => {
  assert.equal(canonRef('M126610LN-0001'), '126610LN-0001');
  assert.equal(canonRef('5711/1A-010'), '5711-1A-010');
  assert.equal(canonRef('210.30.42.20.01.001'), '210-30-42-20-01-001');
});

test('126610LN: exact model only', () => {
  const m = refMatcher('126610LN');
  assert.equal(m('Rolex Submariner Date 126610LN Full Set 2022'), '126610LN');
  assert.equal(m('Rolex M126610LN-0001 Submariner'), '126610LN');
  assert.equal(m('rolex 126610ln black'), '126610LN');
  assert.equal(m('Rolex Submariner 126610LV Kermit'), null);
  assert.equal(m('Rolex Submariner 116610LN 2019'), null);
  assert.equal(m('Rolex Submariner 1126610LN'), null);
  assert.equal(m('Rolex Submariner Date black'), null);
});

test('126610 (no suffix): matches each variant as its own group', () => {
  const m = refMatcher('126610');
  assert.equal(m('Rolex 126610LN'), '126610LN');
  assert.equal(m('Rolex 126610LV Starbucks'), '126610LV');
  assert.equal(m('Rolex 1266100'), null);
  assert.equal(m('Rolex 116610LN'), null);
});

test('Omega / Patek / Tudor / IWC separators', () => {
  assert.equal(refMatcher('210.30.42.20.01.001')('Omega Seamaster 210.30.42.20.01.001 Blue'), '210-30-42-20-01-001');
  assert.equal(refMatcher('210.30.42.20.01.001')('Omega Seamaster 210.30.42.20.03.001'), null);
  assert.equal(refMatcher('5711/1A')('Patek Nautilus 5711/1A-010 Blue'), '5711-1A');
  assert.equal(refMatcher('5711/1A')('Patek Nautilus 5711 1A'), '5711-1A');
  assert.equal(refMatcher('5711/1A')('Patek Nautilus 5712/1A'), null);
  assert.equal(refMatcher('79030N')('Tudor Black Bay 58 M79030N-0001'), '79030N');
  assert.equal(refMatcher('79030N')('Tudor Black Bay 58 79030B Blue'), null);
  assert.equal(refMatcher('IW371605')('IWC Portugieser IW371605'), 'IW371605');
});

test('isNotAWatch drops parts and accessories, keeps full sets', () => {
  assert.ok(isNotAWatch('Rolex 126610LN Box Only'));
  assert.ok(isNotAWatch('Rolex 126610LN bezel insert'));
  assert.ok(isNotAWatch('Rolex 126610LN Oyster bracelet only'));
  assert.ok(isNotAWatch('Submariner 126610LN homage automatic'));
  assert.ok(isNotAWatch('Rolex 126610LN for parts / repair'));
  assert.ok(!isNotAWatch('Rolex 126610LN Full Set Box Papers Booklets'));
  assert.ok(!isNotAWatch('Rolex 126610LN with extra links'));
});
