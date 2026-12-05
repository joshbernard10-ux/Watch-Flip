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

// ---------- Condition tier ----------
// eBay conditionId gives the base; title wording refines it (sellers often list unworn
// watches as "Pre-owned", and rarely use the condition field for wear).
const COND_BY_ID = {
  1000: 'new', 1500: 'new',             // New / New without tags
  2750: 'excellent', 2990: 'excellent', // Like New / Pre-owned - Excellent
  2500: 'preowned', 3000: 'preowned',   // Seller refurbished / Pre-owned (Good)
  1750: 'fair', 3010: 'fair',           // New with defects / Pre-owned - Fair
  7000: 'parts',                        // For parts or not working
};
const T_NEW = /\b(unworn|never\s+worn|brand\s+new|bnib|new\s+in\s+box|stickers?\s+(on|intact)|unused)\b/i;
const T_EXCELLENT = /\b(mint|near\s+mint|like\s+new|lnib|excellent(\s+condition)?|pristine)\b/i;
const T_FAIR = /\b(needs?\s+(a\s+)?service|not\s+(running|working|keeping\s+time)|heav(y|ily)\s+(wear|worn|scratch\w*)|well\s+worn|damaged|cracked|dented|deep\s+scratch\w*|runs?\s+(fast|slow)|fair\s+condition)\b/i;

export const COND_LABELS = { new: 'New/unworn', excellent: 'Excellent', preowned: 'Pre-owned', fair: 'Fair/needs work', parts: 'For parts' };

export function condTier(item = {}) {
  const base = COND_BY_ID[Number(item.conditionId)] ||
    (/^new/i.test(item.condition || '') ? 'new' : /parts/i.test(item.condition || '') ? 'parts' : 'preowned');
  if (base === 'parts') return 'parts';
  const t = item.title || '';
  if (T_FAIR.test(t)) return 'fair';           // conservative: any wear/damage wording wins
  if (base === 'new' || T_NEW.test(t)) return 'new';
  if (base === 'excellent' || T_EXCELLENT.test(t)) return 'excellent';
  return base;
}

// Comp fallback ladder: exact tier first, then neighbours, then any condition.
const NEIGHBOURS = {
  new: ['new'],
  excellent: ['excellent', 'preowned'],
  preowned: ['preowned', 'excellent'],
  fair: ['fair', 'preowned'],
};

// ---------- Stats ----------
export function median(nums) {
  const a = nums.filter((n) => Number.isFinite(n)).sort((x, y) => x - y);
  if (!a.length) return null;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

const round2 = (n) => Math.round(n * 100) / 100;

// Linear-interpolated quantile (q in 0..1).
export function quantile(nums, q) {
  const a = nums.filter((n) => Number.isFinite(n)).sort((x, y) => x - y);
  if (!a.length) return null;
  const pos = (a.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

// eBay charges its final value fee on the total amount of the sale, which includes the
// sales tax it collects from your buyer. We don't know the buyer's state, so taxRate is
// used as the estimate.
export function resaleFee(sale, fees = DEFAULT_FEES, taxRate = 0) {
  return ebayFee(sale * (1 + taxRate), fees);
}

// Net profit if the watch resells at `sale` (you offer free, insured shipping = shipOut).
export function profitAt(sale, cost, shipOut, fees = DEFAULT_FEES, taxRate = 0) {
  return round2(sale - resaleFee(sale, fees, taxRate) - shipOut - cost);
}

// ---------- Main analysis ----------
// items: normalized listings [{ id, title, price, shipping, authGuarantee, ... }]
// opts: { fees, shipOut, minComps, taxRate }  taxRate e.g. 0.06 for 6%
export function analyze(items, opts = {}) {
  const fees = opts.fees || DEFAULT_FEES;
  const shipOut = opts.shipOut ?? 25; // insured outbound shipping estimate
  const taxRate = opts.taxRate ?? 0; // sales tax you pay when buying (also used for the buyer's tax in the fee)
  const minComps = opts.minComps ?? 3;

  const enriched = items.map((it) => {
    const type = setType(it.title);
    return {
      ...it,
      setType: type,
      bucket: compBucket(type),
      cond: condTier(it),
      ref: it.ref ? canonRef(it.ref) : (extractRef(it.title) ? canonRef(extractRef(it.title)) : null),
      subtotal: round2(it.price + (it.shipping || 0)),
      tax: round2((it.price + (it.shipping || 0)) * taxRate),
      cost: round2((it.price + (it.shipping || 0)) * (1 + taxRate)),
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
      const pool = groups.get(`${it.ref || '?'}|${it.bucket}`).filter((p) => p.id !== it.id);
      // Drop extreme lowballs (fakes, parts, "for repair") so they don't drag comps down.
      const trim = (list) => {
        const rough = median(list.map((p) => p.price));
        return rough == null ? list : list.filter((p) => p.price >= rough * 0.5);
      };
      // Same condition -> similar condition -> any condition, stopping at the first with enough comps.
      const levels = [
        ['same', pool.filter((p) => p.cond === it.cond)],
        ['similar', pool.filter((p) => (NEIGHBOURS[it.cond] || [it.cond]).includes(p.cond))],
        ['any', pool],
      ];
      let compBasis = 'any';
      let peers = trim(pool);
      for (const [basis, list] of levels) {
        const t = trim(list);
        if (t.length >= minComps) { compBasis = basis; peers = t; break; }
      }
      const prices = peers.map((p) => p.price);
      const compPrice = median(prices);
      // Resale range: middle half of comparable asking prices (25th-75th percentile).
      const compLow = prices.length ? round2(quantile(prices, 0.25)) : null;
      const compHigh = prices.length ? round2(quantile(prices, 0.75)) : null;
      const flags = [];
      let netProfit = null;
      let profitLow = null;
      let profitHigh = null;
      let feeAtMedian = null;
      let roi = null;
      let pctBelow = null;

      if (compPrice == null || peers.length < minComps) {
        flags.push('thin_comps');
      } else {
        netProfit = profitAt(compPrice, it.cost, shipOut, fees, taxRate);
        profitLow = profitAt(compLow, it.cost, shipOut, fees, taxRate);
        profitHigh = profitAt(compHigh, it.cost, shipOut, fees, taxRate);
        feeAtMedian = resaleFee(compPrice, fees, taxRate);
        roi = it.cost > 0 ? round2(netProfit / it.cost) : null;
        pctBelow = round2(1 - it.price / compPrice);
        if (pctBelow >= 0.4) flags.push(it.authGuarantee ? 'very_cheap_check' : 'too_good_to_be_true');
      }
      if (!it.ref) flags.push('no_reference');
      if (!it.authGuarantee && it.price >= 2000) flags.push('no_auth_guarantee');
      if (it.setType === 'unknown') flags.push('set_unclear');
      if (compBasis === 'any' && peers.some((p) => p.cond !== it.cond)) flags.push('condition_mixed');

      return { ...it, compPrice, compLow, compHigh, compCount: peers.length, compBasis, netProfit, profitLow, profitHigh, feeAtMedian, shipOut, taxRate, roi, pctBelow, flags };
    })
    .sort((a, b) => (b.netProfit ?? -Infinity) - (a.netProfit ?? -Infinity));
}

// ---------- Reference matching ----------
// Canonical form: uppercase, Rolex/Tudor "M" prefix dropped, separators (. / - space) unified to "-".
export function canonRef(ref = '') {
  return String(ref)
    .toUpperCase()
    .trim()
    .replace(/^M(?=\d{5})/, '')
    .replace(/[\s./-]+/g, '-')
    .replace(/^-|-$/g, '');
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Returns a function title -> group key (or null if the title doesn't contain this reference).
// Rules:
//  - Separators are flexible: "5711/1A" matches "5711-1A" and "5711 1A".
//  - "M126610LN-0001" matches 126610LN (Rolex/Tudor M prefix and -0001 dial suffix).
//  - 126610LN never matches 126610LV or 116610LN.
//  - A ref ending in digits ("126610") matches any letter suffix (LN, LV); each suffix becomes
//    its own comp group, since those are different models.
export function refMatcher(target) {
  const canon = canonRef(target);
  if (!canon) return null;
  const tokens = canon.split('-').map(escapeRe);
  const body = tokens.join('[\\s./-]?');
  const endsInDigit = /\d$/.test(canon);
  // After the ref: no more digits. If ref ends in a letter, no more letters either.
  const tail = endsInDigit ? '([A-Z]{0,4})(?![A-Z0-9])' : '(?![A-Z0-9])';
  const re = new RegExp(`(?<![A-Z0-9])M?${body}${tail}`, 'i');
  return (title = '') => {
    const m = String(title).toUpperCase().match(re);
    if (!m) return null;
    return endsInDigit && m[1] ? `${canon}${m[1]}` : canon;
  };
}

// Listings that are parts, accessories, or not a complete genuine watch.
const NOT_A_WATCH = new RegExp(
  '\\b(' +
    [
      'box only', 'empty box', 'boxes only', 'papers only', 'card only', 'warranty card only',
      'bracelet only', 'strap only', 'band only', 'links? only', 'clasp only', 'buckle only',
      'dial only', 'bezel insert', 'bezel only', 'crown only', 'movement only', 'case only', 'hands only',
      'for parts', 'parts only', 'not working', 'as is', 'homage', 'replica', 'aftermarket dial',
    ].join('|') +
    ')\\b',
  'i'
);
export function isNotAWatch(title = '') {
  return NOT_A_WATCH.test(title);
}

// ---------- Year ----------
const MAX_YEAR = new Date().getFullYear() + 1;
const okYear = (y) => y >= 1900 && y <= MAX_YEAR;

// "2022" -> 2022; "2010-2019" / "2010s" -> "2010s"; "Unknown" -> null
export function parseYearAspect(v) {
  if (!v) return null;
  const s = String(v).trim();
  const decade = s.match(/^(19|20)(\d)0\s*(?:s|-\s*(?:19|20)?\d?\d9)$/i);
  if (decade) return `${decade[1]}${decade[2]}0s`;
  const years = (s.match(/\b(19|20)\d{2}\b/g) || []).map(Number).filter(okYear);
  if (years.length === 1) return years[0];
  if (years.length > 1) {
    const [a, b] = [Math.min(...years), Math.max(...years)];
    return b - a <= 1 ? b : `${a}–${b}`;
  }
  return null;
}

// A standalone 19xx/20xx in the title, e.g. "Rolex 126610LN 2022 Full Set" or "papers dated 03/2021".
// Ignores numbers that are part of a reference (digits/letters/dots attached).
export function yearFromTitle(title = '') {
  const found = [];
  const re = /(?<![\w.\/-])(?:'|’)?((?:19|20)\d{2})(?![\w.-])/g;
  let m;
  while ((m = re.exec(title))) {
    const y = Number(m[1]);
    if (okYear(y)) found.push(y);
  }
  // "03/2021" style card dates
  for (const d of title.matchAll(/\b\d{1,2}\/((?:19|20)\d{2})\b/g)) if (okYear(Number(d[1]))) found.push(Number(d[1]));
  if (!found.length) return null;
  const uniq = [...new Set(found)];
  return uniq.length === 1 ? uniq[0] : null; // two different years in a title is ambiguous
}

// Prefer the seller's item specific; fall back to the title.
export function resolveYear({ yearAspect, title }) {
  const fromAspect = parseYearAspect(yearAspect);
  if (fromAspect != null) return { year: fromAspect, yearSource: 'details' };
  const fromTitle = yearFromTitle(title);
  if (fromTitle != null) return { year: fromTitle, yearSource: 'title' };
  return { year: null, yearSource: null };
}
