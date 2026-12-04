import { getToken, fetchItem, agFromItem } from './_lib/ebay.js';

// GET /api/debug-auth?id=<eBay item number from the listing URL, or a v1|...|0 id>
// Shows every Authenticity Guarantee signal eBay returns for one listing.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const id = String(req.query?.id || '').trim();
  if (!id) return res.status(400).json({ error: 'Pass ?id= with the item number from the eBay listing URL' });
  try {
    const token = await getToken();
    const legacy = /^\d+$/.test(id);
    const item = await fetchItem(token, id, { legacy });
    return res.status(200).json({
      itemId: item.itemId,
      title: item.title,
      price: item.price,
      categoryPath: item.categoryPath,
      appResult: agFromItem(item),
      signals: {
        authenticityGuarantee: item.authenticityGuarantee ?? null,
        qualifiedPrograms: item.qualifiedPrograms ?? null,
        addonServices: item.addonServices ?? null,
        authenticityVerification: item.authenticityVerification ?? null,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
