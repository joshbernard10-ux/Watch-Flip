// eBay Browse API client. Runs only server-side (Vercel functions), so keys never reach the browser.

const ENV = process.env.EBAY_ENV === 'sandbox' ? 'sandbox' : 'production';
const BASE = ENV === 'sandbox' ? 'https://api.sandbox.ebay.com' : 'https://api.ebay.com';
export const WATCH_CATEGORY = '31387'; // Wristwatches

let cached = { token: null, expires: 0 };

export async function getToken() {
  if (cached.token && Date.now() < cached.expires - 60_000) return cached.token;
  const id = process.env.EBAY_CLIENT_ID;
  const secret = process.env.EBAY_CLIENT_SECRET;
  if (!id || !secret) {
    const missing = [!id && 'EBAY_CLIENT_ID', !secret && 'EBAY_CLIENT_SECRET'].filter(Boolean).join(' and ');
    throw new Error(`${missing} not set in this deployment (${process.env.VERCEL_ENV || 'unknown'} env). See /api/health.`);
  }

  const res = await fetch(`${BASE}/identity/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64'),
    },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      scope: 'https://api.ebay.com/oauth/api_scope',
    }),
  });
  if (!res.ok) throw new Error(`eBay token error ${res.status}: ${await res.text()}`);
  const data = await res.json();
  cached = { token: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return cached.token;
}

// Build the Browse "filter" param.
function buildFilter({ minPrice, maxPrice, buyItNowOnly, usOnly }) {
  const parts = [];
  if (minPrice || maxPrice) {
    parts.push(`price:[${minPrice || ''}..${maxPrice || ''}]`, 'priceCurrency:USD');
  }
  if (buyItNowOnly) parts.push('buyingOptions:{FIXED_PRICE}');
  if (usOnly) parts.push('itemLocationCountry:US');
  return parts.join(',');
}

function buildAspectFilter({ brand }) {
  if (!brand) return null;
  return `categoryId:${WATCH_CATEGORY},Brand:{${brand}}`;
}

export function normalize(s) {
  const ship = s.shippingOptions?.[0]?.shippingCost?.value;
  return {
    id: s.itemId,
    title: s.title || '',
    price: Number(s.price?.value ?? NaN),
    currency: s.price?.currency,
    shipping: ship != null ? Number(ship) : 0,
    shippingKnown: ship != null,
    condition: s.condition || null,
    conditionId: s.conditionId ? Number(s.conditionId) : null,
    url: s.itemWebUrl,
    image: s.image?.imageUrl || s.thumbnailImages?.[0]?.imageUrl || null,
    authGuarantee: (s.qualifiedPrograms || []).includes('AUTHENTICITY_GUARANTEE'),
    seller: s.seller
      ? { name: s.seller.username, feedbackPct: Number(s.seller.feedbackPercentage), feedbackScore: s.seller.feedbackScore }
      : null,
    buyingOptions: s.buyingOptions || [],
    location: s.itemLocation?.country || null,
  };
}

// One paginated Browse search. extraFilter is appended to the normal filters.
async function fetchPages(token, params, max, extraFilter = null) {
  const out = [];
  let offset = 0;
  while (out.length < max) {
    const qs = new URLSearchParams({
      q: params.q,
      category_ids: WATCH_CATEGORY,
      limit: String(Math.min(200, max - out.length)),
      offset: String(offset),
    });
    const filter = [buildFilter(params), extraFilter].filter(Boolean).join(',');
    if (filter) qs.set('filter', filter);
    const aspect = buildAspectFilter(params);
    if (aspect) qs.set('aspect_filter', aspect);

    const res = await fetch(`${BASE}/buy/browse/v1/item_summary/search?${qs}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US',
      },
    });
    if (!res.ok) throw new Error(`eBay search error ${res.status}: ${await res.text()}`);
    const data = await res.json();
    const page = data.itemSummaries || [];
    out.push(...page);
    if (page.length === 0 || !data.next) break;
    offset += page.length;
  }
  return out;
}

// The per-listing qualifiedPrograms field in search results is unreliable for
// Authenticity Guarantee, but the qualifiedPrograms *filter* is supported. So we run
// the same search with that filter and mark every listing that comes back from it.
const AG_FILTER = 'qualifiedPrograms:{AUTHENTICITY_GUARANTEE}';

export async function searchWatches(params, max = 400) {
  const token = await getToken();
  const [all, agOnly] = await Promise.all([
    fetchPages(token, params, max),
    fetchPages(token, params, max, AG_FILTER).catch((err) => {
      console.error('Authenticity Guarantee lookup failed:', err.message);
      return null; // fall back to qualifiedPrograms field only
    }),
  ]);
  const agIds = new Set((agOnly || []).map((s) => s.itemId));

  return all
    .map((s) => {
      const item = normalize(s);
      if (agIds.has(item.id)) item.authGuarantee = true;
      item.authCheck = agOnly ? 'filter' : 'fallback';
      return item;
    })
    .filter((i) => Number.isFinite(i.price) && (!i.currency || i.currency === 'USD'));
}

// ---------- Per-item Authenticity Guarantee (definitive) ----------
// eBay's docs say the only reliable per-listing signal is getItem's authenticityGuarantee
// container. getItems (batch) is Limited Release, so we call getItem per listing with
// bounded concurrency and a short in-memory cache (survives warm function invocations).
const authCache = new Map(); // itemId -> { ag, at }
const AUTH_TTL_MS = 6 * 60 * 60 * 1000;

export function agFromItem(item) {
  if (!item) return false;
  if (item.authenticityGuarantee) return true;
  if ((item.qualifiedPrograms || []).includes('AUTHENTICITY_GUARANTEE')) return true;
  return (item.addonServices || []).some((s) => s.serviceType === 'AUTHENTICITY_GUARANTEE');
}

export async function fetchItem(token, itemId, { legacy = false } = {}) {
  const url = legacy
    ? `${BASE}/buy/browse/v1/item/get_item_by_legacy_id?legacy_item_id=${encodeURIComponent(itemId)}`
    : `${BASE}/buy/browse/v1/item/${encodeURIComponent(itemId)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US' },
  });
  if (!res.ok) throw new Error(`getItem ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

// Seller-entered "Year Manufactured" from getItem's item specifics (raw string, parsed later).
export function yearAspectFromItem(item) {
  const a = (item?.localizedAspects || []).find((x) => /^year( manufactured)?$/i.test(x.name || ''));
  return a?.value || null;
}

// Returns Map(itemId -> { ag, yearAspect }). Items that failed to load are left out.
export async function getAuthStatus(ids, { concurrency = 8 } = {}) {
  const token = await getToken();
  const out = new Map();
  const todo = [];
  for (const id of ids) {
    const c = authCache.get(id);
    if (c && Date.now() - c.at < AUTH_TTL_MS) out.set(id, { ag: c.ag, yearAspect: c.yearAspect });
    else todo.push(id);
  }
  let next = 0;
  async function worker() {
    while (next < todo.length) {
      const id = todo[next++];
      try {
        const item = await fetchItem(token, id);
        const info = { ag: agFromItem(item), yearAspect: yearAspectFromItem(item) };
        authCache.set(id, { ...info, at: Date.now() });
        out.set(id, info);
      } catch (err) {
        console.error('getItem failed', id, err.message);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, todo.length) }, worker));
  return out;
}

// ---------- Watch name from item specifics ----------
const nameCache = new Map(); // ref -> { value, at }
const NAME_TTL_MS = 24 * 60 * 60 * 1000;

// Ask eBay what sellers entered as Brand / Model / Dial / Case size for listings matching a reference.
export async function fetchAspects(ref) {
  const token = await getToken();
  const qs = new URLSearchParams({ q: ref, category_ids: WATCH_CATEGORY, fieldgroups: 'ASPECT_REFINEMENTS', limit: '1' });
  const res = await fetch(`${BASE}/buy/browse/v1/item_summary/search?${qs}`, {
    headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US' },
  });
  if (!res.ok) throw new Error(`eBay aspects error ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return data.refinement?.aspectDistributions || [];
}

export async function lookupWatchName(ref, toName) {
  const key = String(ref).toUpperCase();
  const hit = nameCache.get(key);
  if (hit && Date.now() - hit.at < NAME_TTL_MS) return hit.value;
  const value = toName(await fetchAspects(ref));
  nameCache.set(key, { value, at: Date.now() });
  return value;
}
