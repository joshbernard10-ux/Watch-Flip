import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.EBAY_CLIENT_ID = 'id';
process.env.EBAY_CLIENT_SECRET = 'secret';
const { default: handler } = await import('../api/search.js');

const titles = [
  'Rolex Submariner Date 126610LN Full Set 2022',
  'Rolex Submariner M126610LN-0001 Box & Papers',
  'Rolex Submariner 126610LN B&P 2023',
  'Rolex 126610LN watch only',
  'Rolex Submariner 126610LV Kermit Full Set',
  'Rolex Submariner 116610LN 2018 Full Set',
  'Rolex Submariner Date Black 41mm',
  'Rolex 126610LN Box Only',
];
globalThis.fetch = async (url) => {
  if (String(url).includes('oauth2')) return { ok: true, json: async () => ({ access_token: 't', expires_in: 7200 }) };
  const ag = decodeURIComponent(String(url)).includes('AUTHENTICITY_GUARANTEE');
  return { ok: true, json: async () => ({ itemSummaries: ag ? [] : titles.map((t, i) => ({ itemId: String(i), title: t, price: { value: String(12000 + i * 100), currency: 'USD' } })) }) };
};

function call(query) {
  return new Promise((resolve) => {
    const res = { setHeader() {}, status(code) { return { json: (body) => resolve({ code, body }) }; } };
    handler({ query }, res);
  });
}

test('ref from query keeps only that model and reports what was dropped', async () => {
  const { code, body } = await call({ q: 'Rolex Submariner 126610LN' });
  assert.equal(code, 200);
  assert.equal(body.targetRef, '126610LN');
  assert.deepEqual(body.results.map((r) => r.id).sort(), ['0', '1', '2', '3']);
  assert.ok(body.results.every((r) => r.ref === '126610LN'));
  assert.deepEqual(body.dropped, { otherModel: 2, noRef: 1, partsOrAccessory: 1 });
});

test('includeNoRef shows ref-less listings without pooling them', async () => {
  const { body } = await call({ q: 'Rolex Submariner 126610LN', includeNoRef: '1' });
  const noRef = body.results.find((r) => r.id === '6');
  assert.ok(noRef && noRef.ref === null && noRef.flags.includes('no_reference'));
  const full = body.results.find((r) => r.id === '0');
  assert.equal(full.compCount, 2); // ids 1,2 (same ref, full set)
});
