import { useEffect, useMemo, useRef, useState } from 'react';

// ---------- Labels ----------
const FLAGS = {
  too_good_to_be_true: { text: 'Priced far below comps — likely fake or parts', tone: 'bad' },
  very_cheap_check: { text: 'Priced far below comps — read the listing closely', tone: 'warn' },
  no_auth_guarantee: { text: 'No Authenticity Guarantee', tone: 'warn' },
  condition_mixed: { text: 'Comps include other conditions', tone: 'warn' },
  thin_comps: { text: 'Too few comps to price', tone: 'muted' },
  no_reference: { text: 'No reference in title', tone: 'muted' },
  set_unclear: { text: 'Box and papers not stated', tone: 'muted' },
};
const SET_LABELS = { full_set: 'Full set', box_only: 'Box only', papers_only: 'Papers only', watch_only: 'Watch only', unknown: 'Set not stated' };
const COND_LABELS = { new: 'Unworn', excellent: 'Excellent', preowned: 'Pre-owned', fair: 'Needs work' };
const BASIS_LABELS = { same: 'same condition', similar: 'similar condition', any: 'any condition' };
const GRID_ROWS = [['full_set', 'Full set'], ['partial', 'Box or papers'], ['watch_only', 'Watch only']];
const GRID_COLS = ['new', 'excellent', 'preowned', 'fair'];
const EXAMPLES = ['Rolex 126610LN', 'Tudor 79030N', 'Omega 310.30.42.50.01.001', 'Rolex 124060'];

const SORTS = {
  profit: { label: 'Highest profit', fn: (a, b) => (b.netProfit ?? -Infinity) - (a.netProfit ?? -Infinity) },
  roi: { label: 'Best return', fn: (a, b) => (b.roi ?? -Infinity) - (a.roi ?? -Infinity) },
  discount: { label: 'Biggest discount', fn: (a, b) => (b.pctBelow ?? -Infinity) - (a.pctBelow ?? -Infinity) },
  price: { label: 'Lowest price', fn: (a, b) => a.cost - b.cost },
};

// ---------- Formatting ----------
const money = (n) => (n == null ? '—' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }));
const signed = (n) => (n == null ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n))}`);
// "$12,400–$13,200", or one number when the ends are within 1% of each other.
const moneyRange = (lo, hi) =>
  lo == null || hi == null ? '—' : Math.abs(hi - lo) <= Math.abs(hi) * 0.01 ? money((lo + hi) / 2) : `${money(lo)}–${money(hi)}`;
// "+$620–$1,390", "−$400 to +$900", "−$900–$300" (both negative shown as −$900 to −$300)
function signedRange(lo, hi) {
  if (lo == null || hi == null) return '—';
  if (Math.abs(hi - lo) <= Math.max(Math.abs(hi), 1) * 0.01) return signed((lo + hi) / 2);
  if (lo > 0) return `+${money(lo)}–${money(hi)}`;
  return `${signed(lo)} to ${signed(hi)}`;
}
// Green: profit even at the low end. Amber: depends on the sale price. Grey: loss even at the high end.
const rangeTone = (r) => (r.profitLow == null ? 'flat' : r.profitLow > 0 ? 'pos' : r.profitHigh > 0 ? 'maybe' : 'neg');
const RANGE_NOTE = { pos: 'profit across the range', maybe: 'depends on sale price', neg: 'loss across the range', flat: '' };

const pct = (n) => (n == null ? '—' : `${n < 0 ? '−' : ''}${Math.abs(Math.round(n * 100))}%`);
const bucketOf = (s) => (s === 'full_set' ? 'full_set' : s === 'box_only' || s === 'papers_only' ? 'partial' : 'watch_only');
function median(nums) {
  const a = [...nums].sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

const INITIAL = { q: '', brand: '', ref: '', minPrice: '', maxPrice: '', shipOut: '35', taxRate: '6', authOnly: false, hideRisky: true, includeNoRef: false };

export default function App() {
  const [form, setForm] = useState(INITIAL);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [view, setView] = useState('all');
  const [sort, setSort] = useState('profit');
  const [showMarket, setShowMarket] = useState(false);
  const [named, setNamed] = useState(null); // { ref, name, details } for what's typed

  // As a reference is typed, look up what watch it is (debounced; stale replies ignored).
  const lookupSeq = useRef(0);
  useEffect(() => {
    const q = form.q.trim();
    if (!/\d{4,}/.test(q)) { setNamed(null); return; }
    const seq = ++lookupSeq.current;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/lookup?q=${encodeURIComponent(q)}`);
        const json = await res.json();
        if (seq === lookupSeq.current) setNamed(json?.name ? json : null);
      } catch {
        if (seq === lookupSeq.current) setNamed(null);
      }
    }, 450);
    return () => clearTimeout(t);
  }, [form.q]);

  const set = (k) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [k]: v }));
  };

  async function runSearch(f = form) {
    if (f.q.trim().length < 2) return;
    setLoading(true);
    setError('');
    setFiltersOpen(false);
    try {
      const qs = new URLSearchParams();
      for (const k of ['q', 'brand', 'ref', 'minPrice', 'maxPrice', 'shipOut', 'taxRate']) if (f[k]) qs.set(k, f[k]);
      if (f.authOnly) qs.set('authOnly', '1');
      if (f.includeNoRef) qs.set('includeNoRef', '1');
      const res = await fetch(`/api/search?${qs}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Search failed (${res.status})`);
      setData(json);
      setView('all');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const tryExample = (q) => {
    const f = { ...form, q, ref: '' };
    setForm(f);
    runSearch(f);
  };

  const base = useMemo(
    () => (data?.results || []).filter((r) => !(form.hideRisky && r.flags.includes('too_good_to_be_true'))),
    [data, form.hideRisky]
  );
  const counts = {
    all: base.length,
    profit: base.filter((r) => r.netProfit > 0).length,
    ag: base.filter((r) => r.authGuarantee).length,
  };
  const rows = useMemo(() => {
    const v = view === 'profit' ? base.filter((r) => r.netProfit > 0) : view === 'ag' ? base.filter((r) => r.authGuarantee) : base;
    return [...v].sort(SORTS[sort].fn);
  }, [base, view, sort]);

  const best = base.reduce((m, r) => (r.netProfit != null && (m == null || r.netProfit > m.netProfit) ? r : m), null);
  const medianAsk = median(base.filter((r) => r.ref).map((r) => r.price));

  const grid = useMemo(() => {
    const cells = {};
    for (const r of base) {
      if (!r.ref || !r.cond) continue;
      (cells[`${bucketOf(r.setType)}|${r.cond}`] ||= []).push(r.price);
    }
    return Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, { median: median(v), n: v.length }]));
  }, [base]);

  const activeFilters =
    ['brand', 'ref', 'minPrice', 'maxPrice'].filter((k) => form[k]).length + (form.authOnly ? 1 : 0) + (form.includeNoRef ? 1 : 0);
  const dropped = data?.dropped || { otherModel: 0, noRef: 0, partsOrAccessory: 0 };
  const droppedTotal = dropped.otherModel + dropped.noRef + dropped.partsOrAccessory;

  return (
    <div className="shell">
      <header className="bar">
        <div className="bar-inner">
          <span className="logo">
            <LogoMark />
            <span className="logo-text">Watch Flip</span>
          </span>
          <form className="searchbox" onSubmit={(e) => { e.preventDefault(); runSearch(); }} role="search">
            <SearchIcon />
            <label className="sr-only" htmlFor="q">Search eBay watches</label>
            <input id="q" placeholder="Search a reference, e.g. Rolex 126610LN" value={form.q} onChange={set('q')} autoComplete="off" />
            {named?.name && (
              <span className="named" title={[named.name, ...(named.details || [])].join(', ')}>
                <CheckIcon />
                <span className="named-text">{named.name}</span>
              </span>
            )}
            {form.q && (
              <button type="button" className="clear" onClick={() => setForm((f) => ({ ...f, q: '' }))} aria-label="Clear search">×</button>
            )}
            <button className="go" disabled={loading || form.q.trim().length < 2}>{loading ? 'Searching' : 'Search'}</button>
          </form>
          <button type="button" className="filters-btn" onClick={() => setFiltersOpen(true)} aria-haspopup="dialog">
            <SlidersIcon />
            <span className="filters-label">Filters</span>
            {activeFilters > 0 && <span className="count">{activeFilters}</span>}
          </button>
          {named?.name && (
            <p className="named-below">
              <CheckIcon /> {named.name}{named.details?.length > 0 ? `, ${named.details.join(', ')}` : ''}
            </p>
          )}
        </div>
      </header>

      <main className="main">
        {error && <div className="banner banner-bad" role="alert">{error}</div>}

        {!data && !loading && (
          <section className="welcome">
            <h1>Find the best deals on watches.</h1>
            <p>Search a reference. Every matching eBay listing is priced against others with the same condition and the same box and papers.</p>
            <div className="chips">
              {EXAMPLES.map((q) => (
                <button key={q} type="button" className="chip" onClick={() => tryExample(q)}>{q}</button>
              ))}
            </div>
          </section>
        )}

        {loading && <Skeleton />}

        {data && !loading && (
          <>
            <section className="summary">
              <div className="summary-head">
                <div>
                  <h1 className="ref">
                    {[data.watch?.brand, data.targetRef].filter(Boolean).join(' ') || 'All references'}
                  </h1>
                  {(data.watch?.model || data.watch?.details?.length > 0) && (
                    <p className="watch-name">
                      {data.watch.model}
                      {data.watch.details?.length > 0 && (
                        <span className="watch-details">{data.watch.model ? ', ' : ''}{data.watch.details.join(', ')}</span>
                      )}
                    </p>
                  )}
                  <p className="sub">
                    {base.length} matching {base.length === 1 ? 'listing' : 'listings'}
                    {droppedTotal > 0 && `, ${droppedTotal} set aside as other models, no reference, or parts`}
                  </p>
                </div>
                <button type="button" className="ghost" onClick={() => setShowMarket((s) => !s)} aria-expanded={showMarket}>
                  {showMarket ? 'Hide market prices' : 'Market prices'}
                </button>
              </div>

              <div className="stats">
                <Stat label="Best deal" value={best ? signedRange(best.profitLow, best.profitHigh) : '—'} tone={best ? (rangeTone(best) === 'pos' ? 'pos' : rangeTone(best) === 'maybe' ? 'maybe' : '') : ''} />
                <Stat label="Median asking" value={money(medianAsk)} />
                <Stat label="Profitable" value={`${counts.profit} of ${counts.all}`} />
                <Stat label="Guaranteed" value={`${counts.ag} of ${counts.all}`} />
              </div>

              {showMarket && (
                <div className="market">
                  <div className="market-scroll">
                    <table aria-label="Median asking price by box and papers and condition">
                      <thead>
                        <tr><th><span className="sr-only">Box and papers</span></th>{GRID_COLS.map((c) => <th key={c}>{COND_LABELS[c]}</th>)}</tr>
                      </thead>
                      <tbody>
                        {GRID_ROWS.map(([b, label]) => (
                          <tr key={b}>
                            <th scope="row">{label}</th>
                            {GRID_COLS.map((c) => {
                              const cell = grid[`${b}|${c}`];
                              return <td key={c} className={cell ? '' : 'none'}>{cell ? <>{money(cell.median)} <span className="n">{cell.n}</span></> : '—'}</td>;
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="fine">Median asking price and number of listings. These are asking prices, not sales, so treat profit as a best case.</p>
                </div>
              )}
            </section>

            {(data.authCheck === 'unverified' || data.authCheck === 'partial') && (
              <div className="banner banner-warn">
                Authenticity Guarantee couldn't be confirmed on {data.authUnverified} {data.authUnverified === 1 ? 'listing' : 'listings'}. Check those on eBay before buying.
              </div>
            )}

            <div className="toolbar">
              <div className="segments" role="group" aria-label="Show">
                {[['all', 'All'], ['profit', 'Profitable'], ['ag', 'Guaranteed']].map(([k, label]) => (
                  <button key={k} type="button" aria-pressed={view === k} className={view === k ? 'seg on' : 'seg'} onClick={() => setView(k)}>
                    {label} <span className="seg-n">{counts[k]}</span>
                  </button>
                ))}
              </div>
              <label className="sort">
                <span className="sr-only">Sort by</span>
                <select value={sort} onChange={(e) => setSort(e.target.value)}>
                  {Object.entries(SORTS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
                </select>
              </label>
            </div>

            {rows.length === 0 ? (
              <div className="empty">
                <p>No listings here. Try another tab, widen the price range, or include listings without a reference in Filters.</p>
              </div>
            ) : (
              <ul className="list">
                {rows.map((r) => <DealRow key={r.id} r={r} />)}
              </ul>
            )}
          </>
        )}
      </main>

      <FiltersSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        form={form}
        set={set}
        onApply={() => runSearch()}
        onReset={() => setForm((f) => ({ ...INITIAL, q: f.q }))}
        canSearch={form.q.trim().length >= 2}
      />
    </div>
  );
}

// ---------- Pieces ----------
function Stat({ label, value, tone = '' }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className={`stat-value ${tone}`}>{value}</span>
    </div>
  );
}

function DealRow({ r }) {
  const [open, setOpen] = useState(false);
  const tone = rangeTone(r);
  const risky = r.flags.some((f) => FLAGS[f]?.tone === 'bad');
  const warn = !risky && r.flags.some((f) => FLAGS[f]?.tone === 'warn');
  return (
    <li className={`deal ${open ? 'open' : ''}`}>
      <button type="button" className="deal-main" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="thumb">
          {r.image ? <img src={r.image} alt="" loading="lazy" /> : null}
          {(risky || warn) && <span className={`dot ${risky ? 'dot-bad' : 'dot-warn'}`} title={risky ? 'Risk' : 'Worth a closer look'} />}
        </span>
        <span className="deal-text">
          <span className="deal-title">{r.title}</span>
          <span className="tags">
            {r.year != null && (
              <span className="tag tag-year" title={r.yearSource === 'details' ? 'Year from the listing details' : 'Year from the listing title'}>
                {r.year}
              </span>
            )}
            <span className="tag">{SET_LABELS[r.setType]}</span>
            {r.cond && <span className="tag">{COND_LABELS[r.cond]}</span>}
            {r.authGuarantee && (
              <span className={r.authSource === 'item' ? 'tag tag-ag' : 'tag tag-ag-pending'}>
                <ShieldIcon />
                {r.authSource === 'item' ? 'Guaranteed' : 'Unverified'}
              </span>
            )}
          </span>
        </span>
        <span className="deal-price">
          <span className="price">{money(r.cost)}</span>
          <span className="comp">{r.compPrice != null ? `resells ${moneyRange(r.compLow, r.compHigh)}` : 'no comps yet'}</span>
        </span>
        <span className={`profit profit-${tone}`}>
          <span className="profit-amt">{signedRange(r.profitLow, r.profitHigh)}</span>
          {RANGE_NOTE[tone] && <span className="roi">{RANGE_NOTE[tone]}</span>}
        </span>
      </button>

      {open && (
        <div className="deal-detail">
          <dl>
            <div>
              <dt>You pay</dt>
              <dd>
                {money(r.cost)}{!r.shippingKnown && ' plus shipping'}
                {r.tax > 0 && <><br /><span className="muted">{money(r.subtotal)} + {money(r.tax)} sales tax</span></>}
              </dd>
            </div>
            <div>
              <dt>Resale range</dt>
              <dd>
                {moneyRange(r.compLow, r.compHigh)}, median {money(r.compPrice)}
                <br />middle half of {r.compCount} {r.compCount === 1 ? 'listing' : 'listings'}{r.compBasis ? `, ${BASIS_LABELS[r.compBasis]}` : ''}
              </dd>
            </div>
            <div>
              <dt>Profit</dt>
              <dd>
                {signed(r.profitLow)} at the low end, {signed(r.profitHigh)} at the high end
                <br />{signed(r.netProfit)} at the median ({pct(r.roi)} return)
              </dd>
            </div>
            {r.netProfit != null && (
              <div className="breakdown">
                <dt>How the median profit adds up</dt>
                <dd>
                  <span>Sells for</span><span>{money(r.compPrice)}</span>
                  <span>eBay fee, incl. on buyer's tax</span><span>−{money(r.feeAtMedian)}</span>
                  <span>Your shipping</span><span>−{money(r.shipOut)}</span>
                  <span>You paid, incl. tax</span><span>−{money(r.cost)}</span>
                  <span className="total">Profit</span><span className="total">{signed(r.netProfit)}</span>
                </dd>
              </div>
            )}
            <div>
              <dt>Year</dt>
              <dd>{r.year != null ? <>{r.year} <span className="muted">({r.yearSource === 'details' ? 'from listing details' : 'from the title'})</span></> : 'Not stated'}</dd>
            </div>
            <div><dt>Below median</dt><dd>{pct(r.pctBelow)}</dd></div>
            {r.seller && <div><dt>Seller</dt><dd>{r.seller.name}, {r.seller.feedbackPct}% positive of {r.seller.feedbackScore.toLocaleString()}</dd></div>}
          </dl>
          {r.flags.length > 0 && (
            <ul className="flags">
              {r.flags.map((f) => <li key={f} className={`flag flag-${FLAGS[f]?.tone || 'muted'}`}>{FLAGS[f]?.text || f}</li>)}
            </ul>
          )}
          <a className="ebay" href={r.url} target="_blank" rel="noreferrer">Open on eBay</a>
        </div>
      )}
    </li>
  );
}

function FiltersSheet({ open, onClose, form, set, onApply, onReset, canSearch }) {
  const first = useRef(null);
  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  const t = open ? 0 : -1;

  return (
    <div className={`sheet-wrap ${open ? 'is-open' : ''}`} aria-hidden={!open}>
      <div className="scrim" onClick={onClose} />
      <aside className="sheet" role="dialog" aria-modal="true" aria-label="Filters">
        <div className="sheet-head">
          <h2>Filters</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close filters" tabIndex={t}>×</button>
        </div>
        <div className="sheet-body">
          <Field label="Reference" hint="Leave blank to use the one in your search. 126610 matches every 126610 variant.">
            <input ref={first} value={form.ref} onChange={set('ref')} placeholder="Auto" tabIndex={t} />
          </Field>
          <Field label="Brand">
            <input value={form.brand} onChange={set('brand')} placeholder="Any brand" tabIndex={t} />
          </Field>
          <Field label="Price">
            <span className="pair">
              <input inputMode="numeric" value={form.minPrice} onChange={set('minPrice')} placeholder="Min $" aria-label="Minimum price" tabIndex={t} />
              <input inputMode="numeric" value={form.maxPrice} onChange={set('maxPrice')} placeholder="Max $" aria-label="Maximum price" tabIndex={t} />
            </span>
          </Field>
          <Field label="Your shipping when you resell" hint="Insured shipping per sale, subtracted from profit.">
            <input inputMode="numeric" value={form.shipOut} onChange={set('shipOut')} tabIndex={t} />
          </Field>
          <Field label="Sales tax %" hint="Added to what you pay, and to the sale total eBay charges its fee on. 6% in PA.">
            <input inputMode="decimal" value={form.taxRate} onChange={set('taxRate')} tabIndex={t} />
          </Field>
          <div className="switches">
            <Switch checked={form.authOnly} onChange={set('authOnly')} t={t}>Only Authenticity Guarantee listings</Switch>
            <Switch checked={form.hideRisky} onChange={set('hideRisky')} t={t}>Hide likely fakes</Switch>
            <Switch checked={form.includeNoRef} onChange={set('includeNoRef')} t={t}>Include listings without a reference</Switch>
          </div>
        </div>
        <div className="sheet-foot">
          <button type="button" className="ghost" onClick={onReset} tabIndex={t}>Reset</button>
          <button type="button" className="primary" onClick={onApply} disabled={!canSearch} tabIndex={t}>
            {canSearch ? 'Show results' : 'Enter a search first'}
          </button>
        </div>
      </aside>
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

function Switch({ checked, onChange, children, t }) {
  return (
    <label className="switch">
      <span>{children}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={onChange} tabIndex={t} />
      <span className="track" aria-hidden="true"><span className="knob" /></span>
    </label>
  );
}

function Skeleton() {
  return (
    <div className="skeleton" aria-live="polite">
      <span className="sr-only">Searching eBay and checking each listing</span>
      <div className="sk sk-title" />
      <div className="sk-stats">{[0, 1, 2, 3].map((i) => <div key={i} className="sk sk-stat" />)}</div>
      {[0, 1, 2, 3, 4].map((i) => <div key={i} className="sk sk-row" />)}
    </div>
  );
}

// ---------- Icons ----------
// Three watches: up, flipped, up. Crown and 12 o'clock dot show which way is up.
function Watch({ x, flipped, className }) {
  return (
    <g transform={`translate(${x} 0)${flipped ? ' rotate(180 8 13)' : ''}`} className={className}>
      <rect className="lm-strap" x="4" y="0" width="8" height="6.5" rx="1.6" />
      <rect className="lm-strap" x="4" y="19.5" width="8" height="6.5" rx="1.6" />
      <rect className="lm-crown" x="14.2" y="11.5" width="2.2" height="3" rx="0.7" />
      <circle className="lm-case" cx="8" cy="13" r="6.6" />
      <circle className="lm-dot" cx="8" cy="8.4" r="0.95" />
      <path className="lm-hands" d="M8 13V9.9M8 13h2.6" />
    </g>
  );
}
const LogoMark = () => (
  <svg className="logo-mark" viewBox="0 0 57 26" aria-hidden="true">
    <Watch x={0} className="lm-red" />
    <Watch x={20} flipped className="lm-blue" />
    <Watch x={40} className="lm-yellow" />
  </svg>
);

const SearchIcon = () => (
  <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
);
const SlidersIcon = () => (
  <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>
);
const CheckIcon = () => (
  <svg className="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
);
const ShieldIcon = () => (
  <svg className="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></svg>
);
