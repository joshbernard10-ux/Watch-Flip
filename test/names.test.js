import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameFromAspects } from '../api/_lib/names.js';

const A = (name, ...vals) => ({ localizedAspectName: name, aspectValueDistributions: vals.map(([v, n]) => ({ localizedAspectValue: v, matchCount: n })) });

test('builds a name from dominant brand and model', () => {
  const r = nameFromAspects([
    A('Brand', ['Rolex', 140], ['Unbranded', 3]),
    A('Model', ['Rolex Submariner Date', 60], ['Submariner', 40], ['Sub', 5]),
    A('Dial Color', ['Black', 120], ['Green', 6]),
    A('Case Size', ['41 mm', 110], ['40 mm', 10]),
  ]);
  assert.equal(r.name, 'Rolex Submariner Date'); // no "Rolex Rolex"
  assert.deepEqual(r.details, ['black dial', '41mm']);
  assert.equal(r.brand, 'Rolex');
});

test('skips weak or junk values', () => {
  const r = nameFromAspects([
    A('Brand', ['Omega', 30]),
    A('Model', ['Seamaster', 8], ['Speedmaster', 7], ['Constellation', 7], ['De Ville', 6]), // no model has 30%
    A('Dial Color', ['Blue', 5], ['Black', 5]),
  ]);
  assert.equal(r.name, 'Omega');
  assert.deepEqual(r.details, []);
  assert.equal(nameFromAspects([A('Brand', ['Does Not Apply', 10])]), null);
  assert.equal(nameFromAspects([]), null);
});

import { brandIn, brandFromTitles, withBrand } from '../api/_lib/names.js';

test('brand fallback from titles and query', () => {
  assert.equal(brandIn('GRAND SEIKO SBGA211 Snowflake'), 'Grand Seiko');
  assert.equal(brandIn('Seiko SPB143'), 'Seiko');
  assert.equal(brandIn('tag heuer carrera cbn2a1b'), 'TAG Heuer');
  assert.equal(brandIn('A. Lange & Söhne 191.032'), 'A. Lange & Sohne');
  assert.equal(brandIn('126610LN'), null);
  assert.equal(brandFromTitles(['Rolex 126610LN', 'Rolex Sub 126610LN', 'Submariner 126610LN']), 'Rolex');
  assert.equal(brandFromTitles(['126610LN', 'Sub 126610LN', 'Rolex 126610LN']), null); // not a majority
});

test('withBrand fills a missing brand without clobbering a good name', () => {
  assert.deepEqual(withBrand(null, { titles: ['Rolex 126610LN', 'Rolex 126610LN'] }).name, 'Rolex');
  const keep = withBrand({ name: 'Rolex Submariner Date', brand: 'Rolex', model: 'Submariner Date', details: [] });
  assert.equal(keep.name, 'Rolex Submariner Date');
  const modelOnly = withBrand({ name: 'Submariner Date', brand: null, model: 'Submariner Date', details: [] }, { query: 'rolex 126610ln' });
  assert.equal(modelOnly.name, 'Rolex Submariner Date');
  assert.equal(withBrand(null, { titles: ['126610LN'] }), null);
});
