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
