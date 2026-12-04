import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.EBAY_CLIENT_ID = 'id';
process.env.EBAY_CLIENT_SECRET = 'secret';
const { searchWatches } = await import('../api/_lib/ebay.js');

const item = (id, extra = {}) => ({ itemId: id, title: `Rolex 126610LN ${id}`, price: { value: '12000', currency: 'USD' }, ...extra });

test('marks listings returned by the Authenticity Guarantee filtered search', async () => {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('oauth2')) return { ok: true, json: async () => ({ access_token: 't', expires_in: 7200 }) };
    const ag = decodeURIComponent(String(url)).includes('AUTHENTICITY_GUARANTEE');
    const items = ag ? [item('b')] : [item('a'), item('b'), item('c', { qualifiedPrograms: ['AUTHENTICITY_GUARANTEE'] })];
    return { ok: true, json: async () => ({ itemSummaries: items }) };
  };
  const out = await searchWatches({ q: 'rolex', buyItNowOnly: true });
  const byId = Object.fromEntries(out.map((i) => [i.id, i.authGuarantee]));
  assert.deepEqual(byId, { a: false, b: true, c: true });
  assert.ok(calls.some((u) => decodeURIComponent(u).includes('buyingOptions:{FIXED_PRICE},qualifiedPrograms:{AUTHENTICITY_GUARANTEE}')));
});

test('still returns results if the filtered search fails', async () => {
  globalThis.fetch = async (url) => {
    if (String(url).includes('oauth2')) return { ok: true, json: async () => ({ access_token: 't', expires_in: 7200 }) };
    if (decodeURIComponent(String(url)).includes('AUTHENTICITY_GUARANTEE')) return { ok: false, status: 400, text: async () => 'bad filter' };
    return { ok: true, json: async () => ({ itemSummaries: [item('a')] }) };
  };
  const out = await searchWatches({ q: 'rolex' });
  assert.equal(out.length, 1);
  assert.equal(out[0].authCheck, 'fallback');
});
