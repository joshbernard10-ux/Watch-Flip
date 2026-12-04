// Pure analysis logic: no network, so it can be unit-tested with plain Node.

// ---------- Set type (box & papers) from title ----------
const NEG = /\b(no|without|w\/o|missing)\s+(box|papers?|card)\b|\bwatch\s+only\b|\bhead\s+only\b|\bno\s+box\s*(or|&|and|\/)\s*papers?\b/i;
const FULL = /\b(full\s+set|box\s*(&|and|\/|\+)\s*papers?|b\s*&\s*p|bnp|box,?\s+papers?)\b/i;
const BOX = /\bbox\b/i;
const PAPERS = /\b(papers?|card|warranty\s+card)\b/i;

export function setType(title = '') {
  const t = title.toLowerCase();
  if (FULL.test(t) && !/\bno\s+(box|papers?)\b/i.test(t)) return 'full_set';
  if (NEG.test(t)) {
    // "no papers" but has box -> box_only; "no box" but has papers -> papers_only
    const noBox = /\b(no|without|w\/o|missing)\s+box\b/i.test(t);
    const noPapers = /\b(no|without|w\/o|missing)\s+(papers?|card)\b/i.test(t);
    if (noPapers && !noBox && BOX.test(t)) return 'box_only';
    if (noBox && !noPapers && PAPERS.test(t)) return 'papers_only';
    return 'watch_only';
  }
  const hasBox = BOX.test(t);
  const hasPapers = PAPERS.test(t);
  if (hasBox && hasPapers) return 'full_set';
  if (hasBox) return 'box_only';
  if (hasPapers) return 'papers_only';
  return 'unknown';
}

// Buckets used for comparing like with like. Unknown is grouped with watch_only
// because sellers almost always advertise box & papers when they have them.
export function compBucket(type) {
  if (type === 'full_set') return 'full_set';
  if (type === 'box_only' || type === 'papers_only') return 'partial';
  return 'watch_only';
}

// ---------- Reference number from title ----------
// Matches things like 126610LN, 116500LN, 310.30.42.50.01.001, 79230N, 5711/1A-010, IW371605
const REF_PATTERNS = [
  /\b\d{3}\.\d{2}\.\d{2}\.\d{2}\.\d{2}\.\d{3}\b/, // Omega long ref
  /\b\d{4}\/\d[A-Z]?-\d{3}\b/i,                    // Patek style
  /\bIW\d{6}\b/i,                                  // IWC
  /\b[A-Z]{0,3}\d{5,6}[A-Z]{0,5}\b/i,              // Rolex / Tudor / generic
];
export function extractRef(title = '') {
  for (const re of REF_PATTERNS) {
    const m = title.match(re);
    if (m) return m[0].toUpperCase();
  }
  return null;
}

// ---------- eBay fees (watches category) ----------
// Defaults reflect eBay's tiered watch fee schedule; verify against eBay's current
// fee page before trusting margins. All tiers are editable from the UI.
export const DEFAULT_FEES = {
  tiers: [
    { upTo: 1000, rate: 0.15 },
    { upTo: 7500, rate: 0.065 },
    { upTo: Infinity, rate: 0.03 },
  ],
  perOrder: 0.4,
};

export function ebayFee(salePrice, fees = DEFAULT_FEES) {
  let remaining = salePrice;
  let floor = 0;
  let fee = 0;
  for (const { upTo, rate } of fees.tiers) {
    if (remaining <= 0) break;
    const span = Math.min(remaining, upTo - floor);
    fee += span * rate;
    remaining -= span;
    floor = upTo;
  }
  return round2(fee + (fees.perOrder || 0));
}

// ---------- Stats ----------
export function median(nums) {
  const a = nums.filter((n) => Number.isFinite(n)).sort((x, y) => x - y);
  if (!a.length) return null;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

const round2 = (n) => Math.round(n * 100) / 100;

// ---------- Main analysis ----------
// items: normalized listings [{ id, title, price, shipping, authGuarantee, ... }]
// opts: { fees, shipOut, minComps }
export function analyze(items, opts = {}) {
  const fees = opts.fees || DEFAULT_FEES;
  const shipOut = opts.shipOut ?? 25; // insured outbound shipping estimate
  const minComps = opts.minComps ?? 3;

  const enriched = items.map((it) => {
    const type = setType(it.title);
    return {
      ...it,
      setType: type,
      bucket: compBucket(type),
      ref: it.ref || extractRef(it.title),
      cost: round2(it.price + (it.shipping || 0)),
    };
  });

  // Group by reference + bucket. Listings without a ref share one pool per bucket.
  const groups = new Map();
  for (const it of enriched) {
    const key = `${it.ref || '?'}|${it.bucket}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(it);
  }

  return enriched
    .map((it) => {
      const all = groups.get(`${it.ref || '?'}|${it.bucket}`).filter((p) => p.id !== it.id);
      // Drop extreme lowballs (fakes, parts, "for repair") so they don't drag comps down.
      const rough = median(all.map((p) => p.price));
      const peers = rough == null ? all : all.filter((p) => p.price >= rough * 0.5);
      const compPrice = median(peers.map((p) => p.price));
      const flags = [];
      let netProfit = null;
      let roi = null;
      let pctBelow = null;

      if (compPrice == null || peers.length < minComps) {
        flags.push('thin_comps');
      } else {
        const fee = ebayFee(compPrice, fees);
        netProfit = round2(compPrice - fee - shipOut - it.cost);
        roi = it.cost > 0 ? round2(netProfit / it.cost) : null;
        pctBelow = round2(1 - it.price / compPrice);
        if (pctBelow >= 0.4) flags.push(it.authGuarantee ? 'very_cheap_check' : 'too_good_to_be_true');
      }
      if (!it.ref) flags.push('no_reference');
      if (!it.authGuarantee && it.price >= 2000) flags.push('no_auth_guarantee');
      if (it.setType === 'unknown') flags.push('set_unclear');

      return { ...it, compPrice, compCount: peers.length, netProfit, roi, pctBelow, flags };
    })
    .sort((a, b) => (b.netProfit ?? -Infinity) - (a.netProfit ?? -Infinity));
}
