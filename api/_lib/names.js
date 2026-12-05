// Turn eBay aspect distributions (what sellers entered in item specifics) into a watch name.
// Pure function so it can be unit-tested.

const pick = (dists, name) => {
  const d = (dists || []).find((a) => (a.localizedAspectName || '').toLowerCase() === name.toLowerCase());
  const vals = (d?.aspectValueDistributions || [])
    .filter((v) => v.localizedAspectValue && !/^(not applicable|n\/a|unknown|does not apply|other)$/i.test(v.localizedAspectValue))
    .sort((a, b) => (b.matchCount || 0) - (a.matchCount || 0));
  const total = vals.reduce((s, v) => s + (v.matchCount || 0), 0);
  if (!vals.length || !total) return null;
  return { value: vals[0].localizedAspectValue.trim(), share: vals[0].matchCount / total, count: total };
};

const titleCase = (s) => s.replace(/\b([a-z])([a-z]*)/gi, (_, a, b) => a.toUpperCase() + b.toLowerCase());

export function nameFromAspects(dists) {
  const brand = pick(dists, 'Brand');
  const model = pick(dists, 'Model');
  if (!brand && !model) return null;

  const brandName = brand && brand.share >= 0.5 ? brand.value : null;
  let modelName = model && model.share >= 0.3 ? model.value : null;
  // Sellers often type "Rolex Submariner" in the Model field; don't say "Rolex Rolex Submariner".
  if (brandName && modelName && modelName.toLowerCase().startsWith(brandName.toLowerCase())) {
    modelName = modelName.slice(brandName.length).trim();
  }
  const name = [brandName, modelName].filter(Boolean).join(' ');
  if (!name) return null;

  const details = [];
  const dial = pick(dists, 'Dial Color');
  if (dial && dial.share >= 0.6) details.push(`${titleCase(dial.value).toLowerCase()} dial`);
  const size = pick(dists, 'Case Size');
  if (size && size.share >= 0.6) details.push(size.value.replace(/\s+/g, '').toLowerCase());

  return {
    name,
    brand: brandName,
    model: modelName,
    details,
    confidence: Math.min(brand?.share ?? 0, model?.share ?? 1),
    basedOn: Math.max(brand?.count ?? 0, model?.count ?? 0),
  };
}

// Fallback when item specifics don't give a clear brand: the brand named most often
// in the listing titles (or the search text).
const BRANDS = [
  'Rolex', 'Tudor', 'Omega', 'Patek Philippe', 'Audemars Piguet', 'Vacheron Constantin', 'A. Lange & Sohne',
  'Cartier', 'IWC', 'Jaeger-LeCoultre', 'Breitling', 'TAG Heuer', 'Panerai', 'Hublot', 'Zenith', 'Grand Seiko',
  'Seiko', 'Longines', 'Tissot', 'Oris', 'Hamilton', 'Sinn', 'Nomos', 'Breguet', 'Blancpain', 'Glashutte Original',
  'Chopard', 'Girard-Perregaux', 'Ulysse Nardin', 'Bell & Ross', 'Richard Mille', 'Bulgari', 'Montblanc',
  'Citizen', 'Casio', 'G-Shock', 'Doxa', 'Rado', 'Baume & Mercier', 'Frederique Constant', 'Christopher Ward',
  'Bremont', 'H. Moser & Cie', 'F.P. Journe', 'MB&F', 'Piaget', 'Corum', 'Movado', 'Raymond Weil', 'Ball',
];
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9&]+/g, ' ').trim();
const BRAND_RES = BRANDS.map((b) => ({ brand: b, re: new RegExp(`(^| )${norm(b).replace(/[&]/g, '\\&')}( |$)`) }));
// Longer names first so "Grand Seiko" wins over "Seiko".
BRAND_RES.sort((a, b) => b.brand.length - a.brand.length);

export function brandIn(text = '') {
  const t = norm(text);
  for (const { brand, re } of BRAND_RES) if (re.test(t)) return brand;
  return null;
}

export function brandFromTitles(titles = []) {
  const counts = new Map();
  for (const t of titles) {
    const b = brandIn(t);
    if (b) counts.set(b, (counts.get(b) || 0) + 1);
  }
  let best = null;
  for (const [b, n] of counts) if (!best || n > best.n) best = { b, n };
  return best && best.n / Math.max(titles.length, 1) >= 0.5 ? best.b : null;
}

// Make sure a brand is present: from item specifics, else titles, else the search text.
export function withBrand(info, { titles = [], query = '' } = {}) {
  const brand = info?.brand || brandFromTitles(titles) || brandIn(query);
  if (!brand) return info || null;
  const base = info || { name: null, model: null, details: [] };
  let model = base.model;
  if (!model && base.name && base.name !== brand) model = base.name.replace(new RegExp(`^${brand}\\s*`, 'i'), '') || null;
  return { ...base, brand, model, name: [brand, model].filter(Boolean).join(' ') };
}
