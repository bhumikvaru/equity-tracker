---
name: verify
description: How to run The Daily Ledger (Next.js) and check a change in the rendered pages.
---

# Verify a change in The Daily Ledger

## Launch
- `npx next dev -p <port>`. Next refuses to start a second dev server for the same
  project: if one is already running it prints "access the existing server at
  http://localhost:<port>". Reuse that port instead of killing the user's server.
- No API keys. Data comes live from Yahoo Finance and Google News, so the first
  page load can take 30–90 s; use `curl --max-time 180`.

## Drive
- Pages: `/` (front page: calls by sector + no-action table), `/levels`
  (Technical Desk), `/stock/<SYMBOL>` (Yahoo symbol, e.g. `TSM`, `HDFCBANK.NS`),
  `/config` (settings, writes `data/config.json`; don't POST to it while verifying).
- Stock pages stream. The HTML says "Pulling the file…" first, but the full curl
  response still contains the rendered content.
- Pull visible text with Python (`re` to strip `<script>` and tags). The bundled
  `grep -oE` fails with "exceeds complexity limits" on long context patterns.
- Front-page rows are `<tr>`s; find a stock by `Taiwan Semi`/its symbol in the row.

## Gotchas
- Prices use `fmtPrice` (src/lib/format.ts), which shows 1 decimal above 100, so
  Yahoo's 347.09 shows as $347.1.
- Depositary receipts (price currency ≠ financialCurrency) always show
  "No valuation" by design (src/rules.ts).
