import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseYearAspect, yearFromTitle, resolveYear } from '../api/_lib/analyze.js';
import { yearAspectFromItem } from '../api/_lib/ebay.js';

test('parseYearAspect', () => {
  assert.equal(parseYearAspect('2022'), 2022);
  assert.equal(parseYearAspect('2010-2019'), '2010s');
  assert.equal(parseYearAspect('1990s'), '1990s');
  assert.equal(parseYearAspect('2021-2022'), 2022);
  assert.equal(parseYearAspect('2015-2018'), '2015–2018');
  assert.equal(parseYearAspect('Unknown'), null);
  assert.equal(parseYearAspect('3000'), null);
});

test('yearFromTitle ignores reference numbers', () => {
  assert.equal(yearFromTitle('Rolex Submariner 126610LN 2022 Full Set'), 2022);
  assert.equal(yearFromTitle("Rolex Datejust 16200 '2003' box"), 2003);
  assert.equal(yearFromTitle('Rolex GMT 126710BLRO papers dated 03/2021'), 2021);
  assert.equal(yearFromTitle('Omega Seamaster 210.30.42.20.01.001'), null);
  assert.equal(yearFromTitle('Rolex Daytona 116500LN'), null);
  assert.equal(yearFromTitle('Patek 5711/1A-010'), null);
  assert.equal(yearFromTitle('Tudor M79030N-0001'), null);
  assert.equal(yearFromTitle('Rolex 1675 GMT 1972 or 1973'), null); // ambiguous
  assert.equal(yearFromTitle('Rolex 1680 Red Sub 1970'), 1970);
});

test('resolveYear prefers item specifics', () => {
  assert.deepEqual(resolveYear({ yearAspect: '2020', title: 'Rolex 126610LN 2022' }), { year: 2020, yearSource: 'details' });
  assert.deepEqual(resolveYear({ yearAspect: 'Unknown', title: 'Rolex 126610LN 2022' }), { year: 2022, yearSource: 'title' });
  assert.deepEqual(resolveYear({ title: 'Rolex 126610LN' }), { year: null, yearSource: null });
});

test('yearAspectFromItem reads localizedAspects', () => {
  assert.equal(yearAspectFromItem({ localizedAspects: [{ name: 'Brand', value: 'Rolex' }, { name: 'Year Manufactured', value: '2022' }] }), '2022');
  assert.equal(yearAspectFromItem({}), null);
});
