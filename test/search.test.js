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
// getItem mock: id 0 has the guarantee, id 1 errors, everything else doesn't.
globalThis.itemHandler = (url) => {
  const id = decodeURIComponent(url.split('/item/')[1]);
  if (id === '1') return { ok: false, status: 500, text: async () => 'boom' };
  return { ok: true, json: async () => (id === '0' ? { itemId: id, authenticityGuarantee: { description: 'x' }, localizedAspects: [{ name: 'Year Manufactured', value: '2021' }] } : { itemId: id }) };
};
globalThis.fetch = async (url) => {
  if (String(url).includes('oauth2')) return { ok: true, json: async () => ({ access_token: 't', expires_in: 7200 }) };
    if (String(url).includes('/buy/browse/v1/item/')) return globalThis.itemHandler(String(url));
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

test('Authenticity Guarantee comes from getItem; failures are marked unverified', async () => {
  const { body } = await call({ q: 'Rolex Submariner 126610LN' });
  const by = Object.fromEntries(body.results.map((r) => [r.id, r]));
  assert.equal(by['0'].authGuarantee, true);
  assert.equal(by['0'].authSource, 'item');
  assert.equal(by['2'].authGuarantee, false);
  assert.equal(by['1'].authSource, 'search');
  assert.equal(body.authCheck, 'partial');
  assert.equal(body.authUnverified, 1);
});

test('year comes from item specifics, else the title', async () => {
  const { body } = await call({ q: 'Rolex Submariner 126610LN' });
  const by = Object.fromEntries(body.results.map((r) => [r.id, r]));
  assert.equal(by['0'].year, 2021);          // item specific wins over "2022" in title
  assert.equal(by['0'].yearSource, 'details');
  assert.equal(by['2'].year, 2023);          // "B&P 2023" in title
  assert.equal(by['2'].yearSource, 'title');
  assert.equal(by['3'].year, null);
});
