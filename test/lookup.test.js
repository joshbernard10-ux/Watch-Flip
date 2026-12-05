import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.EBAY_CLIENT_ID = 'id';
process.env.EBAY_CLIENT_SECRET = 'secret';
const { default: handler } = await import('../api/lookup.js');

const call = (query) => new Promise((resolve) => {
  handler({ query }, { setHeader() {}, status: (code) => ({ json: (body) => resolve({ code, body }) }) });
});

test('lookup returns a name for a reference in the query', async () => {
  let seen = '';
  globalThis.fetch = async (url) => {
    if (String(url).includes('oauth2')) return { ok: true, json: async () => ({ access_token: 't', expires_in: 7200 }) };
    seen = decodeURIComponent(String(url));
    return { ok: true, json: async () => ({ refinement: { aspectDistributions: [
      { localizedAspectName: 'Brand', aspectValueDistributions: [{ localizedAspectValue: 'Tudor', matchCount: 50 }] },
      { localizedAspectName: 'Model', aspectValueDistributions: [{ localizedAspectValue: 'Black Bay 58', matchCount: 40 }] },
    ] } }) };
  };
  const { body } = await call({ q: 'tudor m79030n-0001' });
  assert.equal(body.ref, '79030N');
  assert.equal(body.name, 'Tudor Black Bay 58');
  assert.ok(seen.includes('fieldgroups=ASPECT_REFINEMENTS'));
});

test('no reference, no lookup', async () => {
  globalThis.fetch = async () => { throw new Error('should not be called'); };
  const { body } = await call({ q: 'rolex submariner' });
  assert.equal(body.name, null);
});
