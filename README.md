# Watch-Flip

Finds underpriced watches on eBay by comparing each active listing to others with the **same reference number and the same box/papers situation**.

## How it works

- `api/search.js` is a Vercel serverless function. It calls the eBay Browse API (category 31387, Wristwatches) and keeps your keys on the server.
- `api/_lib/analyze.js` does the scoring and has no network calls:
  - Pulls the **reference number** from the title (Rolex/Tudor style `126610LN`, Omega `210.30.42.20.01.001`, Patek `5711/1A-010`, IWC `IW371605`).
  - Sorts each listing into a **set bucket**: full set, partial, or watch only. A watch-only listing is never compared against full sets.
  - Removes lowball outliers (under 50% of the group median) before taking the comp median.
  - Net profit = comp price − eBay fee (tiered) − your outbound shipping − (price + inbound shipping).
  - Flags: `too_good_to_be_true`, `no_auth_guarantee` (≥ $2k), `thin_comps`, `no_reference`, `set_unclear`.
- `src/App.jsx` is a single-page React UI.

## Setup

1. Make a new **private** GitHub repo named `Watch-Flip` and push this folder to it.
2. In Vercel: **Add New → Project →** import the repo. Vercel should detect Vite.
3. In **Settings → Environment Variables**, add `EBAY_CLIENT_ID` and `EBAY_CLIENT_SECRET`. You can reuse your Golf-Flip production keyset. Don't add any `VITE_` prefix, because that would expose them to the browser.
4. Deploy.

To run it locally:

```bash
npm install
npm i -g vercel      # if you don't have it
vercel link && vercel env pull .env.local
npm run dev          # vercel dev serves both the UI and /api
npm test             # unit tests for the scoring logic
```

## Tips

- **Matching is by reference number.** Searching for "Rolex 126610LN" keeps only 126610LN listings, so 126610LV, 116610LN, and listings without a ref # are dropped. `M126610LN-0001` still counts as a match. Use the Ref # box to override the reference taken from your search. Enter `126610` to get every variant, and each one gets its own comps.
- **Comps also match on condition.** Each listing is graded New/unworn, Excellent, Pre-owned, or Fair/needs work, using eBay's condition field plus title wording like "unworn", "mint", or "needs service". The app first compares a listing against comps in the same condition. If there are fewer than 3, it widens to neighboring grades (Excellent ↔ Pre-owned, Fair ↔ Pre-owned), and only then to any condition, which gets flagged. Unworn watches are never mixed with used ones unless that's all there is. For-parts listings are dropped.
- **Watch names fill in automatically.** Type a reference and the search bar shows the watch it belongs to, e.g. "Rolex Submariner Date". The name comes from the Brand / Model / Dial Color / Case Size fields that sellers filled in on matching eBay listings (`/api/lookup`), so it covers any reference without a hand-made list. Results show the name and details under the reference.
- Parts and accessories (box only, bracelet only, bezel inserts, homages, for-parts listings) are always excluded.
- The **Brand** field is an exact eBay aspect filter (`Rolex`, `Omega`, `Tudor`). Leave it blank if results look thin.

## Resale range

Resale value is shown as a range: the middle half (25th–75th percentile) of comparable asking prices. Profit is worked out at both ends, with eBay's fee recalculated at each price. The profit pill is green when it's profitable even at the low end, amber when it depends on the sale price, and grey when it loses money even at the high end. Sorting and the Profitable tab use the median.

## Authenticity Guarantee

Each matched listing (up to 60, cheapest first) is checked individually with eBay's getItem call, which is the only per-listing signal eBay documents as reliable. If a listing can't be checked, it shows "(unverified)" and a banner tells you how many weren't confirmed.

To debug one listing, open `/api/debug-auth?id=<item number from the eBay URL>`. It shows every signal eBay returned and what the app concluded.

## Known limitations

- **Comps are based on active asking prices, not sold prices.** Asking prices run higher than what watches actually sell for, so read the profit numbers as a best case. Sold data needs eBay's Marketplace Insights API, which is restricted. Applying for it is the biggest upgrade available.
- **Fees:** eBay's watch tiers are 15% up to $1k, 6.5% from $1k to $7.5k, and 3% above that, plus $0.40 per order. eBay charges them on the total amount of the sale, which includes the buyer's sales tax, so the app does too. The buyer's tax rate is unknown, so it uses your Sales tax % setting as the estimate.
- **Sales tax:** what you pay includes sales tax on the price plus shipping. The default is 6% (PA), and you can change it in Filters.
- Reference numbers are read only from titles. A seller who leaves the ref out of the title lands in the "no ref" pool.
