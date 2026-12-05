import { lookupWatchName } from './_lib/ebay.js';
import { extractRef, canonRef } from './_lib/analyze.js';
import { nameFromAspects, withBrand } from './_lib/names.js';

// GET /api/lookup?q=126610LN  ->  { ref, name, brand, model, details, basedOn }
export default async function handler(req, res) {
  const q = String(req.query?.q || req.query?.ref || '').trim();
  const ref = extractRef(q);
  if (!ref) return res.status(200).json({ ref: null, name: null });
  try {
    const info = withBrand(await lookupWatchName(ref, nameFromAspects), { query: q });
    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
    return res.status(200).json({ ref: canonRef(ref), ...(info || { name: null }) });
  } catch (err) {
    console.error(err);
    return res.status(200).json({ ref: canonRef(ref), name: null, error: err.message });
  }
}
