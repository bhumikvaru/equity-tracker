# The Daily Ledger

A personal, newspaper-style markets app: buy/sell calls with reasons, filtered material news, support/resistance levels (stocks + gold), and per-stock charts.

```bash
npm install
npm run dev        # http://localhost:3000
```

No API keys needed: prices, fundamentals and earnings come from Yahoo Finance; news from Google News RSS + Yahoo.

## Pages

| Page | What it shows |
| --- | --- |
| **Front Page** `/` | Sector Pulse; value calls by sector (cards only for BUY / TRIM / SELL, plus a compact no-action table with buy-below and trim-above prices); The Wire (material news); earnings and ex-dividend calendar; results scorecard. |
| **Technical Desk** `/levels` | Each stock and commodity placed between support and resistance, with consolidation detection and a plain-English note. |
| **Stock page** `/stock/<SYMBOL>` | Candles with 50/200-day lines, S/R lines and trendlines; P/E history (P/B for banks and lenders) vs its median; quarterly EPS vs estimates; annual EPS; key stats; news. |
| **Settings** `/config` | Sectors (order, benchmark, one-click packs), stocks (search, sector, holding, average price), commodities, news categories and blocked sources. Saved to `data/config.json`. |

Symbols are Yahoo format: `AAPL`, `INFY.NS` (NSE), `INFY.BO` (BSE), `GC=F` (gold futures), `GOLDBEES.NS`.

## How the call is made: `src/rules.ts`

**Every rule behind the calls lives in one file, [`src/rules.ts`](src/rules.ts).** The thresholds sit at the top in `RULES`, and the decision steps follow in order. Edit that file to change behaviour.

The calls are valuation-led (value investing). Technicals never trigger a call; they only add timing advice.

1. **Yardstick:** banks and lenders are valued on P/B, everything else on P/E. A P/E above 150 counts as meaningless.
2. **Valuation gap:** the current multiple is compared with its own multi-year median and with the median of your other tracked stocks in the same sector, blended 60/40. PEG nudges the result by ±10%.
3. **Guard rails:**
   - Own history is ignored if today's multiple is more than 60% away from it (the past was a different business).
   - If own history and peers disagree, the result is "mixed": no call.
   - ETFs and depositary receipts get no call.
4. **Quality:** stocks that look cheap but whose EPS fell 15% or more (value trap), or jumped 50% or more (cyclical peak), are not bought.
5. **Action:**
   - Holdings: BUY MORE if 25%+ cheap, TRIM if 35%+ expensive, SELL if 60%+ expensive (or expensive with EPS down 25%+), otherwise HOLD.
   - Watchlist: BUY, NO ACTION, or EXPENSIVE.
6. **Plan:** fair value (price at the fair multiple), plus a buy-below and a trim-above price for every stock.

## How levels are found (`src/lib/analysis.ts`, `indicators.ts`)

All thresholds are in `RULES.levels` in `src/rules.ts`.

- Swing highs and lows (5 bars each side) over the past year are clustered into horizontal levels within about 0.6 ATR. Support is the nearest level below the price; resistance is the nearest above.
- "At a level" means within 1.2 ATR.
- Consolidation means the 15-day range is ≤65% of its typical 15-day range.
- Trendlines are the most recent convex-hull edge of the swing lows (support) and swing highs (resistance), spanning ≥15 bars.
- P/E history is weekly price ÷ trailing-12-month EPS (derived from net income ÷ shares, lagged 45 days for reporting).

## How news is filtered (`src/lib/news.ts`)

Headlines must name the company and match a material category: results, dividend, split/bonus/buyback, M&A, management change, regulatory, promoter/insider, order win, or analyst rating. Clickbait patterns ("stocks to buy", "share price today", "X vs Y", "results date") and blocked sources are dropped. Near-duplicates are merged, with at most N stories per stock.

## Hosting on Vercel

Import the GitHub repo at [vercel.com/new](https://vercel.com/new); every push to `main` then deploys. In the project:

1. **Storage → Marketplace → Upstash Redis** (free tier). It adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`; Settings are saved there.
2. **Settings → Environment Variables:** add `SETTINGS_PASSWORD`, the password for the Settings page. Without it, Settings stay locked.
3. Redeploy so both take effect.

**Settings on the hosted site** live in Redis. Until the first save, the site uses the `data/config.json` bundled at deploy time; after that the repo file and the site are separate. Use **Export** in Settings to download the site's settings as `config.json` and commit it, or **Import** to load a file into the form (then Save).

**Locally** (`npm run dev`), Settings save to `data/config.json` with no password, unless you set `SETTINGS_PASSWORD` or the Redis variables in your environment.

---

Data is delayed and unofficial. Signals are mechanical and educational, not investment advice.
