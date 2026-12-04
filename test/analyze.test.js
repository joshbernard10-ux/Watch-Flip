import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setType, extractRef, ebayFee, analyze, median } from '../api/_lib/analyze.js';

test('setType parses box & papers phrasing', () => {
  assert.equal(setType('Rolex Submariner 126610LN Full Set 2022'), 'full_set');
  assert.equal(setType('Rolex 126610LN Box & Papers'), 'full_set');
  assert.equal(setType('Tudor BB58 79030N B&P'), 'full_set');
  assert.equal(setType('Omega Speedmaster watch only'), 'watch_only');
  assert.equal(setType('Rolex GMT 126710BLRO no box no papers'), 'watch_only');
  assert.equal(setType('Rolex Datejust 126300 with box, no papers'), 'box_only');
  assert.equal(setType('Rolex Datejust 126300 papers, no box'), 'papers_only');
  assert.equal(setType('Rolex Explorer 224270 2023'), 'unknown');
});

test('extractRef finds common reference formats', () => {
  assert.equal(extractRef('Rolex Submariner 126610LN 2021'), '126610LN');
  assert.equal(extractRef('Omega Seamaster 210.30.42.20.01.001 Diver 300M'), '210.30.42.20.01.001');
  assert.equal(extractRef('Patek Philippe Nautilus 5711/1A-010'), '5711/1A-010');
  assert.equal(extractRef('IWC Portugieser IW371605 Chrono'), 'IW371605');
  assert.equal(extractRef('Tudor Black Bay 58 M79030N-0001'), 'M79030N');
  assert.equal(extractRef('Nice vintage watch 40mm'), null);
});

test('ebayFee applies tiers', () => {
  // 1000*0.15 + 0.40
  assert.equal(ebayFee(1000), 150.4);
  // 150 + 6500*0.065 + 2500*0.03 + 0.40 = 150 + 422.5 + 75 + 0.4
  assert.equal(ebayFee(10000), 647.9);
});

test('median', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(median([]), null);
});

test('analyze compares within ref + set bucket and flags fakes', () => {
  const mk = (id, title, price, extra = {}) => ({ id, title, price, shipping: 0, authGuarantee: true, ...extra });
  const items = [
    mk('a', 'Rolex 126610LN Full Set', 12000),
    mk('b', 'Rolex 126610LN Full Set', 12500),
    mk('c', 'Rolex 126610LN Full Set', 13000),
    mk('d', 'Rolex 126610LN Full Set', 10500), // deal
    mk('e', 'Rolex 126610LN watch only', 10000), // different bucket, shouldn't pull comps down
    mk('f', 'Rolex 126610LN Full Set', 4000, { authGuarantee: false }), // fake bait
  ];
  const out = analyze(items, { shipOut: 50 });
  const d = out.find((r) => r.id === 'd');
  assert.equal(d.compCount, 3); // a,b,c — f excluded as a lowball outlier
  assert.equal(d.compPrice, 12500);
  assert.ok(d.netProfit > 0);
  const f = out.find((r) => r.id === 'f');
  assert.ok(f.flags.includes('too_good_to_be_true'));
  const e = out.find((r) => r.id === 'e');
  assert.ok(e.flags.includes('thin_comps'));
  assert.equal(out[0].id, 'f'); // highest "profit" but flagged — UI hides by default
});
