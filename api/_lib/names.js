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
