import { searchWatches } from './_lib/ebay.js';
import { analyze, extractRef, refMatcher, isNotAWatch, canonRef } from './_lib/analyze.js';

// GET /api/search?q=rolex 126610LN&brand=Rolex&minPrice=5000&maxPrice=15000&ref=126610LN&authOnly=1&shipOut=40&includeNoRef=0
export default async function handler(req, res) {
  try {
    const p = req.query || {};
    const q = String(p.q || '').trim();
    if (q.length < 2) return res.status(400).json({ error: 'Enter a search (e.g. "Rolex 126610LN")' });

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
      if (isNotAWatch(i.title)) { dropped.partsOrAccessory++; continue; }
      if (!match) { scoped.push(i); continue; }
      const key = match(i.title);
      if (key) { scoped.push({ ...i, ref: key }); continue; }
      const otherRef = extractRef(i.title);
      if (otherRef) { dropped.otherModel++; continue; }
      if (includeNoRef) scoped.push({ ...i, ref: null }); // shown, but kept out of the ref's comp pool
      else dropped.noRef++;
    }

    let results = analyze(scoped, { shipOut: num(p.shipOut) ?? 25, minComps: num(p.minComps) ?? 3 });
    if (p.authOnly === '1') results = results.filter((r) => r.authGuarantee);

    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    const authCheck = items.length && items.every((i) => i.authCheck === 'fallback') ? 'fallback' : 'filter';
    return res.status(200).json({
      count: results.length,
      fetched: items.length,
      targetRef: target ? canonRef(target) : null,
      dropped,
      authCheck,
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
