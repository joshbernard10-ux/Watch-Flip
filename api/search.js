import { searchWatches, getAuthStatus, lookupWatchName } from './_lib/ebay.js';
import { nameFromAspects, withBrand } from './_lib/names.js';
import { analyze, extractRef, refMatcher, isNotAWatch, canonRef, condTier, resolveYear } from './_lib/analyze.js';

// GET /api/search?q=rolex 126610LN&brand=Rolex&minPrice=5000&maxPrice=15000&ref=126610LN&authOnly=1&shipOut=40&taxRate=6&includeNoRef=0
export default async function handler(req, res) {
  try {
    const p = req.query || {};
    const q = String(p.q || '').trim();
    if (q.length < 2) return res.status(400).json({ error: 'Enter a search (e.g. "Rolex 126610LN")' });

    // Name lookup runs alongside the search and never fails the request.
    const refForName = (p.ref && String(p.ref).trim()) || extractRef(q);
    const namePromise = refForName
      ? lookupWatchName(refForName, nameFromAspects).catch((err) => { console.error('name lookup', err.message); return null; })
      : Promise.resolve(null);

    const items = await searchWatches({
      q,
      brand: p.brand || null,
      minPrice: num(p.minPrice),
      maxPrice: num(p.maxPrice),
      buyItNowOnly: p.binOnly !== '0',
      usOnly: p.usOnly !== '0',
    });

    // Reference number is the primary match. Use the explicit ref, else one found in the query.
    const target = (p.ref && String(p.ref).trim()) || extractRef(q);
    const match = target ? refMatcher(target) : null;
    const includeNoRef = p.includeNoRef === '1';
    const dropped = { otherModel: 0, noRef: 0, partsOrAccessory: 0 };

    const scoped = [];
    for (const i of items) {
      if (isNotAWatch(i.title) || condTier(i) === 'parts') { dropped.partsOrAccessory++; continue; }
      if (!match) { scoped.push(i); continue; }
      const key = match(i.title);
      if (key) { scoped.push({ ...i, ref: key }); continue; }
      const otherRef = extractRef(i.title);
      if (otherRef) { dropped.otherModel++; continue; }
      if (includeNoRef) scoped.push({ ...i, ref: null }); // shown, but kept out of the ref's comp pool
      else dropped.noRef++;
    }

    // Verify Authenticity Guarantee per listing with getItem (cheapest first, capped).
    const MAX_VERIFY = 60;
    const toVerify = [...scoped].sort((a, b) => a.price - b.price).slice(0, MAX_VERIFY).map((i) => i.id);
    let verified = new Map();
    try {
      verified = await getAuthStatus(toVerify);
    } catch (err) {
      console.error('Auth verification failed:', err.message);
    }
    for (const i of scoped) {
      const v = verified.get(i.id);
      if (v) {
        i.authGuarantee = v.ag;
        i.authSource = 'item';
      } else {
        i.authSource = 'search';
      }
      Object.assign(i, resolveYear({ yearAspect: v?.yearAspect, title: i.title }));
    }

    // taxRate comes in as a percent (6 = 6%); default 6% (PA). Clamp to something sane.
    const taxPct = Math.min(Math.max(num(p.taxRate) ?? 6, 0), 15);
    let results = analyze(scoped, { shipOut: num(p.shipOut) ?? 25, minComps: num(p.minComps) ?? 3, taxRate: taxPct / 100 });
    if (p.authOnly === '1') results = results.filter((r) => r.authGuarantee);

    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    const unverified = scoped.filter((i) => i.authSource !== 'item').length;
    const authCheck = !scoped.length || unverified === 0 ? 'verified' : unverified === scoped.length ? 'unverified' : 'partial';
    return res.status(200).json({
      count: results.length,
      fetched: items.length,
      targetRef: target ? canonRef(target) : null,
      watch: withBrand(await namePromise, { titles: scoped.map((i) => i.title), query: q }),
      dropped,
      authCheck,
      authUnverified: unverified,
      results,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}

function num(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
