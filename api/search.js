import { searchWatches } from './_lib/ebay.js';
import { analyze } from './_lib/analyze.js';

// GET /api/search?q=rolex 126610LN&brand=Rolex&minPrice=5000&maxPrice=15000&ref=126610LN&authOnly=1&shipOut=40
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

    // Optional: lock comps to one reference so mixed results don't pollute medians.
    const refFilter = p.ref ? String(p.ref).toUpperCase().replace(/\s+/g, '') : null;
    const scoped = refFilter
      ? items.filter((i) => i.title.toUpperCase().replace(/\s+/g, '').includes(refFilter)).map((i) => ({ ...i, ref: refFilter }))
      : items;

    let results = analyze(scoped, { shipOut: num(p.shipOut) ?? 25, minComps: num(p.minComps) ?? 3 });
    if (p.authOnly === '1') results = results.filter((r) => r.authGuarantee);

    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    const authCheck = items.length && items.every((i) => i.authCheck === 'fallback') ? 'fallback' : 'filter';
    return res.status(200).json({ count: results.length, fetched: items.length, authCheck, results });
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
