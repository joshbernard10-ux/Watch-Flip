import { useMemo, useState } from 'react';

const FLAGS = {
  too_good_to_be_true: { text: 'Priced far below comps — likely fake or parts', tone: 'bad' },
  very_cheap_check: { text: 'Priced far below comps — read the listing closely', tone: 'warn' },
  no_auth_guarantee: { text: 'No Authenticity Guarantee', tone: 'warn' },
  condition_mixed: { text: 'Comps include other conditions', tone: 'warn' },
  thin_comps: { text: 'Too few comps to price', tone: 'muted' },
  no_reference: { text: 'No reference in title', tone: 'muted' },
  set_unclear: { text: 'Box and papers not stated', tone: 'muted' },
};

const SET_LABELS = { full_set: 'Full set', box_only: 'Box only', papers_only: 'Papers only', watch_only: 'Watch only', unknown: 'Not stated' };
const COND_LABELS = { new: 'Unworn', excellent: 'Excellent', preowned: 'Pre-owned', fair: 'Needs work' };
const BASIS_LABELS = { same: 'same condition', similar: 'similar condition', any: 'any condition' };

const GRID_ROWS = [
  ['full_set', 'Full set'],
  ['partial', 'Box or papers'],
  ['watch_only', 'Watch only'],
];
const GRID_COLS = ['new', 'excellent', 'preowned', 'fair'];
const bucketOf = (setType) =>
  setType === 'full_set' ? 'full_set' : setType === 'box_only' || setType === 'papers_only' ? 'partial' : 'watch_only';

const EXAMPLES = ['Rolex 126610LN', 'Tudor 79030N', 'Omega 310.30.42.50.01.001', 'Rolex 124060'];

const money = (n) => (n == null ? '—' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }));
const signedMoney = (n) => (n == null ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n))}`);
const pct = (n) => (n == null ? '—' : `${n < 0 ? '−' : ''}${Math.abs(Math.round(n * 100))}%`);

function median(nums) {
  const a = [...nums].sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

const INITIAL = { q: '', brand: '', ref: '', minPrice: '', maxPrice: '', shipOut: '35', authOnly: false, hideRisky: true, includeNoRef: false };

export default function App() {
  const [form, setForm] = useState(INITIAL);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function runSearch(f) {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      for (const k of ['q', 'brand', 'ref', 'minPrice', 'maxPrice', 'shipOut']) if (f[k]) qs.set(k, f[k]);
      if (f.authOnly) qs.set('authOnly', '1');
      if (f.includeNoRef) qs.set('includeNoRef', '1');
      const res = await fetch(`/api/search?${qs}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Search failed (${res.status})`);
      setData(json);
    } catch (err) {
      setError(err.message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  const onSubmit = (e) => {
    e.preventDefault();
    runSearch(form);
  };
  const tryExample = (q) => {
    const f = { ...form, q, ref: '' };
    setForm(f);
    runSearch(f);
  };

  const rows = (data?.results || []).filter((r) => !(form.hideRisky && r.flags.includes('too_good_to_be_true')));

  // Median asking price by box/papers x condition, for the market grid.
  const grid = useMemo(() => {
    const cells = {};
    for (const r of data?.results || []) {
      if (!r.ref || !r.cond || r.flags.includes('too_good_to_be_true')) continue;
      const key = `${bucketOf(r.setType)}|${r.cond}`;
      (cells[key] ||= []).push(r.price);
    }
    return Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, { median: median(v), n: v.length }]));
  }, [data]);

  const dropped = data?.dropped || { otherModel: 0, noRef: 0, partsOrAccessory: 0 };
  const droppedTotal = dropped.otherModel + dropped.noRef + dropped.partsOrAccessory;
  const profitable = rows.filter((r) => r.netProfit > 0).length;

  return (
    <div className="app">
      <header className="topbar">
        <span className="wordmark">Watch‑Flip</span>
        <span className="topbar-note">Active eBay US listings</span>
      </header>

      <form className="search" onSubmit={onSubmit}>
        <div className="search-main">
          <label className="sr-only" htmlFor="q">Search eBay watches</label>
          <input
            id="q"
            className="search-input"
            placeholder="Brand and reference, e.g. Rolex 126610LN"
            value={form.q}
            onChange={set('q')}
            autoComplete="off"
          />
          <button className="search-button" disabled={loading || form.q.trim().length < 2}>
            {loading ? 'Searching…' : 'Find deals'}
          </button>
        </div>

        <div className="filters">
          <Field label="Reference" hint="Taken from your search if blank">
            <input value={form.ref} onChange={set('ref')} placeholder="Auto" />
          </Field>
          <Field label="Brand">
            <input value={form.brand} onChange={set('brand')} placeholder="Any" />
          </Field>
          <Field label="Price range">
            <span className="range">
              <input inputMode="numeric" value={form.minPrice} onChange={set('minPrice')} placeholder="Min" aria-label="Minimum price" />
              <input inputMode="numeric" value={form.maxPrice} onChange={set('maxPrice')} placeholder="Max" aria-label="Maximum price" />
            </span>
          </Field>
          <Field label="Your shipping out" hint="Insured, per sale">
            <span className="prefix">
              $<input inputMode="numeric" value={form.shipOut} onChange={set('shipOut')} aria-label="Outbound shipping cost" />
            </span>
          </Field>
          <div className="toggles">
            <Toggle checked={form.authOnly} onChange={set('authOnly')}>Authenticity Guarantee only</Toggle>
            <Toggle checked={form.hideRisky} onChange={set('hideRisky')}>Hide likely fakes</Toggle>
            <Toggle checked={form.includeNoRef} onChange={set('includeNoRef')}>Include listings without a reference</Toggle>
          </div>
        </div>
      </form>

      {error && (
        <div className="notice notice-bad" role="alert">
          {error}
        </div>
      )}

      {!data && !error && !loading && (
        <section className="empty">
          <p>Search a reference to see every matching listing, priced against others in the same condition with the same box and papers.</p>
          <div className="examples">
            {EXAMPLES.map((q) => (
              <button key={q} type="button" className="example" onClick={() => tryExample(q)}>
                {q}
              </button>
            ))}
          </div>
        </section>
      )}

      {loading && !data && <p className="loading">Searching eBay and checking Authenticity Guarantee on each match…</p>}

      {data && (
        <>
          <section className="market">
            <div className="market-ref">
              <h1 className={data.targetRef ? 'ref' : 'ref ref-none'}>{data.targetRef || 'Any reference'}</h1>
              <p className="market-summary">
                {rows.length} {rows.length === 1 ? 'listing' : 'listings'}, {profitable} priced below resale value.
                {droppedTotal > 0 && (
                  <> Set aside {dropped.otherModel} other models, {dropped.noRef} without a reference and {dropped.partsOrAccessory} parts or accessories.</>
                )}
              </p>
            </div>

            <table className="grid" aria-label="Median asking price by box and papers and condition">
              <thead>
                <tr>
                  <th scope="col"><span className="sr-only">Box and papers</span></th>
                  {GRID_COLS.map((c) => <th key={c} scope="col">{COND_LABELS[c]}</th>)}
                </tr>
              </thead>
              <tbody>
                {GRID_ROWS.map(([b, label]) => (
                  <tr key={b}>
                    <th scope="row">{label}</th>
                    {GRID_COLS.map((c) => {
                      const cell = grid[`${b}|${c}`];
                      return (
                        <td key={c} className={cell ? '' : 'grid-empty'}>
                          {cell ? <>{money(cell.median)}<span className="n">{cell.n}</span></> : '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <p className="caveat">
            Prices are what sellers are asking right now, not what watches have sold for, so read profit as a best case.
          </p>

          {(data.authCheck === 'unverified' || data.authCheck === 'partial') && (
            <div className="notice notice-warn">
              Authenticity Guarantee couldn't be confirmed on {data.authUnverified} {data.authUnverified === 1 ? 'listing' : 'listings'}. They're marked unverified below; check them on eBay before buying.
            </div>
          )}

          {rows.length === 0 ? (
            <section className="empty">
              <p>Nothing matched. Widen the price range, clear the brand, or include listings without a reference.</p>
            </section>
          ) : (
            <table className="deals">
              <thead>
                <tr>
                  <th className="col-listing" scope="col">Listing</th>
                  <th scope="col">Box and papers</th>
                  <th scope="col">Condition</th>
                  <th className="num" scope="col">You pay</th>
                  <th className="num" scope="col">Resale comp</th>
                  <th className="num" scope="col">Profit</th>
                  <th className="num" scope="col">Return</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={r.netProfit > 0 ? 'is-profit' : ''}>
                    <td className="col-listing">
                      <div className="listing">
                        {r.image ? <img src={r.image} alt="" loading="lazy" /> : <div className="img-ph" aria-hidden="true" />}
                        <div className="listing-text">
                          <a href={r.url} target="_blank" rel="noreferrer">{r.title}</a>
                          <div className="seller">
                            {r.seller && <span>{r.seller.name}, {r.seller.feedbackPct}% of {r.seller.feedbackScore.toLocaleString()}</span>}
                            {r.authGuarantee && (
                              <span className={r.authSource === 'item' ? 'ag' : 'ag ag-unverified'}>
                                Authenticity Guarantee{r.authSource === 'item' ? '' : ' (unverified)'}
                              </span>
                            )}
                          </div>
                          {r.flags.length > 0 && (
                            <ul className="flags">
                              {r.flags.map((f) => (
                                <li key={f} className={`flag flag-${FLAGS[f]?.tone || 'muted'}`}>{FLAGS[f]?.text || f}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </td>
                    <td data-label="Box and papers">{SET_LABELS[r.setType]}</td>
                    <td data-label="Condition">{COND_LABELS[r.cond] || '—'}</td>
                    <td className="num" data-label="You pay">
                      {money(r.cost)}
                      {!r.shippingKnown && <div className="sub">plus shipping</div>}
                    </td>
                    <td className="num" data-label="Resale comp">
                      {money(r.compPrice)}
                      <div className="sub">
                        {r.compCount} {r.compCount === 1 ? 'comp' : 'comps'}{r.compBasis ? `, ${BASIS_LABELS[r.compBasis]}` : ''}
                      </div>
                    </td>
                    <td className={`num profit ${r.netProfit > 0 ? 'pos' : r.netProfit < 0 ? 'neg' : ''}`} data-label="Profit">
                      {signedMoney(r.netProfit)}
                    </td>
                    <td className="num" data-label="Return">{pct(r.roi)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}

function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

function Toggle({ checked, onChange, children }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span>{children}</span>
    </label>
  );
}
