import { useState } from 'react';

const FLAG_LABELS = {
  too_good_to_be_true: { text: 'Too cheap — likely fake/parts', tone: 'bad' },
  very_cheap_check: { text: 'Very cheap — read listing closely', tone: 'warn' },
  no_auth_guarantee: { text: 'No Authenticity Guarantee', tone: 'warn' },
  thin_comps: { text: 'Few comps', tone: 'muted' },
  no_reference: { text: 'No ref # found', tone: 'muted' },
  set_unclear: { text: 'Box/papers unclear', tone: 'muted' },
  condition_mixed: { text: 'Comps mix conditions', tone: 'warn' },
};

const SET_LABELS = {
  full_set: 'Full set',
  box_only: 'Box only',
  papers_only: 'Papers only',
  watch_only: 'Watch only',
  unknown: '—',
};

const COND_LABELS = { new: 'New/unworn', excellent: 'Excellent', preowned: 'Pre-owned', fair: 'Fair/needs work' };
const BASIS_LABELS = { same: 'same condition', similar: 'similar condition', any: 'any condition' };

const money = (n) => (n == null ? '—' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }));
const pct = (n) => (n == null ? '—' : `${Math.round(n * 100)}%`);

export default function App() {
  const [form, setForm] = useState({
    q: '', brand: '', ref: '', minPrice: '', maxPrice: '', shipOut: '35', authOnly: false, hideRisky: true, includeNoRef: false,
  });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function search(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      for (const k of ['q', 'brand', 'ref', 'minPrice', 'maxPrice', 'shipOut']) if (form[k]) qs.set(k, form[k]);
      if (form.authOnly) qs.set('authOnly', '1');
      if (form.includeNoRef) qs.set('includeNoRef', '1');
      const res = await fetch(`/api/search?${qs}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Search failed');
      setData(json);
    } catch (err) {
      setError(err.message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  const rows = (data?.results || []).filter((r) => !(form.hideRisky && r.flags.includes('too_good_to_be_true')));

  return (
    <div className="wrap">
      <header>
        <h1>Watch-Flip</h1>
        <p className="sub">Active eBay listings compared against same-reference, same-set peers.</p>
      </header>

      <form onSubmit={search} className="controls">
        <input className="grow" placeholder='Search, e.g. "Rolex Submariner 126610LN"' value={form.q} onChange={set('q')} />
        <input placeholder="Brand (exact)" value={form.brand} onChange={set('brand')} />
        <input placeholder="Ref # (auto)" title="Leave blank to use the reference in your search. 126610LN = that model only; 126610 = all variants, compared separately." value={form.ref} onChange={set('ref')} />
        <input placeholder="Min $" inputMode="numeric" value={form.minPrice} onChange={set('minPrice')} />
        <input placeholder="Max $" inputMode="numeric" value={form.maxPrice} onChange={set('maxPrice')} />
        <label title="Your insured outbound shipping cost when you resell">
          Ship out $<input className="short" inputMode="numeric" value={form.shipOut} onChange={set('shipOut')} />
        </label>
        <label><input type="checkbox" checked={form.authOnly} onChange={set('authOnly')} /> Auth Guarantee only</label>
        <label><input type="checkbox" checked={form.hideRisky} onChange={set('hideRisky')} /> Hide "too good to be true"</label>
        <label title="Show listings that don't state a reference in the title. They're never used as comps."><input type="checkbox" checked={form.includeNoRef} onChange={set('includeNoRef')} /> Include listings w/o ref #</label>
        <button disabled={loading}>{loading ? 'Searching…' : 'Search'}</button>
      </form>

      {error && <div className="error">{error}</div>}

      {data && (
        <p className="meta">
          {data.targetRef ? <>Matching ref <strong>{data.targetRef}</strong> · </> : <>No reference found in your search, so results aren't filtered by model · </>}
          {rows.length} shown of {data.fetched} pulled
          {data.dropped && (data.dropped.otherModel + data.dropped.noRef + data.dropped.partsOrAccessory) > 0 && (
            <> (dropped {data.dropped.otherModel} other models, {data.dropped.noRef} with no ref #, {data.dropped.partsOrAccessory} parts/accessories)</>
          )}.<br /> Comps are medians of <em>active asking prices</em>,
          not sold prices — treat margins as an upper bound.
        </p>
      )}
      {(data?.authCheck === 'unverified' || data?.authCheck === 'partial') && (
        <div className="error">
          Authenticity Guarantee couldn't be confirmed for {data.authUnverified} listing{data.authUnverified === 1 ? '' : 's'}
          {' '}(marked "unverified"). Check those on eBay before buying.
        </div>
      )}

      {rows.length > 0 && (
        <table>
          <thead>
            <tr>
              <th></th><th>Listing</th><th>Ref</th><th>Set</th><th>Condition</th><th>Cost</th><th>Comp (n)</th>
              <th>Below comp</th><th>Net profit</th><th>ROI</th><th>Flags</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.netProfit > 0 ? 'pos' : ''}>
                <td>{r.image && <img src={r.image} alt="" />}</td>
                <td className="title">
                  <a href={r.url} target="_blank" rel="noreferrer">{r.title}</a>
                  <div className="small">
                    {r.condition || ''}{r.seller ? ` · ${r.seller.name} (${r.seller.feedbackPct}%, ${r.seller.feedbackScore})` : ''}
                    {r.authGuarantee && <span className="badge good">Authenticity Guarantee{r.authSource !== 'item' ? ' (unverified)' : ''}</span>}
                  </div>
                </td>
                <td>{r.ref || '—'}</td>
                <td>{SET_LABELS[r.setType]}</td>
                <td>{COND_LABELS[r.cond] || '—'}</td>
                <td>{money(r.cost)}{!r.shippingKnown && <span className="small"> +ship?</span>}</td>
                <td>
                  {money(r.compPrice)} <span className="small">({r.compCount})</span>
                  {r.compBasis && <div className="small">{BASIS_LABELS[r.compBasis]}</div>}
                </td>
                <td>{pct(r.pctBelow)}</td>
                <td className={r.netProfit > 0 ? 'good-text' : 'bad-text'}>{money(r.netProfit)}</td>
                <td>{pct(r.roi)}</td>
                <td>
                  {r.flags.map((f) => (
                    <span key={f} className={`badge ${FLAG_LABELS[f]?.tone || ''}`}>{FLAG_LABELS[f]?.text || f}</span>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {data && rows.length === 0 && <p className="meta">No results. Try loosening the price range or removing the brand filter.</p>}
    </div>
  );
}
