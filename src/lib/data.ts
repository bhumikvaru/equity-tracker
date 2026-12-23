import { makeCall, type Call } from "@/rules";
import { analyze, pbHistory, peHistory, type MultipleStats } from "./analysis";
import { mapLimit } from "./cache";
import { readConfig } from "./config";
import { newsFor } from "./news";
import { sectorOf, sectorOrder } from "./sectors";
import type { AppConfig, Bar, CalendarEvent, Fundamentals, NewsItem, Technicals, TrackedStock } from "./types";
import { getBars, getEpsHistory, getFundamentals, type EpsHistory } from "./yahoo";

type Kind = "stock" | "commodity" | "index";

export type StockView = {
  symbol: string;
  name: string;
  kind: Kind;
  sector: string;
  stock?: TrackedStock;
  currency: string;
  price: number | null;
  changePct: number | null;
  fund: Fundamentals | null;
  tech: Technicals | null;
  pe: MultipleStats | null;
  pb: MultipleStats | null;
  eps: EpsHistory | null;
  call: Call | null; // only stocks get a call; indices and commodities are technical-only
  error?: string;
};

const EMPTY_EPS: EpsHistory = { annual: [], quarterly: [], bookValue: [] };

/** Load prices, fundamentals and history for one symbol. The call is added later (it needs peers). */
async function loadOne(
  symbol: string,
  kind: Kind,
  meta: { name?: string; stock?: TrackedStock; sector?: string },
): Promise<StockView & { bars: Bar[] }> {
  const base = { symbol, kind, sector: meta.sector ?? sectorOf(meta.stock), stock: meta.stock };
  try {
    const [bars, fund] = await Promise.all([getBars(symbol, 2), getFundamentals(symbol).catch(() => null)]);
    let pe: MultipleStats | null = null;
    let pb: MultipleStats | null = null;
    let eps: EpsHistory | null = null;
    if (kind === "stock") {
      const [weekly, hist] = await Promise.all([getBars(symbol, 6, "1wk"), getEpsHistory(symbol).catch(() => EMPTY_EPS)]);
      eps = hist;
      pe = peHistory(weekly, hist, fund?.pe ?? null);
      pb = pbHistory(weekly, hist.bookValue, fund?.priceToBook ?? null);
    }
    const price = fund?.price ?? bars.at(-1)?.close ?? null;
    const prev = bars.at(-2)?.close;
    return {
      ...base,
      name: meta.name || fund?.name || symbol,
      currency: fund?.currency ?? "USD",
      price,
      changePct: fund?.changePct ?? (prev && price ? price / prev - 1 : null),
      fund,
      tech: analyze(bars, price),
      pe,
      pb,
      eps,
      call: null,
      bars,
    };
  } catch (e) {
    return {
      ...base,
      name: meta.name || symbol,
      currency: "USD",
      price: null,
      changePct: null,
      fund: null,
      tech: null,
      pe: null,
      pb: null,
      eps: null,
      call: null,
      bars: [],
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

// ---------------------------------------------------------------- inputs for the rulebook

function epsGrowth(eps: EpsHistory | null) {
  const a = [...(eps?.annual ?? [])].sort((x, y) => x.date.localeCompare(y.date));
  const last = a.at(-1),
    prev = a.at(-2),
    first = a[0];
  const yoy = last && prev && prev.value > 0 ? last.value / prev.value - 1 : null;
  const years = last && first ? (+new Date(last.date) - +new Date(first.date)) / (365 * 864e5) : 0;
  const cagr = last && first && years >= 2 && first.value > 0 && last.value > 0 ? (last.value / first.value) ** (1 / years) - 1 : null;
  return { yoy, cagr };
}

/** Run the rulebook (src/rules.ts) for one stock, given the other stocks in its sector. */
function callFor(v: StockView, sectorMates: StockView[]): Call | null {
  if (v.kind !== "stock" || v.price == null) return null;
  const isFund = (x: StockView) => !!x.fund?.quoteType && x.fund.quoteType !== "EQUITY";
  const peers = sectorMates.filter((p) => p.symbol !== v.symbol && p.kind === "stock" && !isFund(p));
  const g = epsGrowth(v.eps);
  return makeCall({
    holding: !!v.stock?.holding,
    isFund: isFund(v),
    currencyMismatch: !!v.fund?.financialCurrency && v.fund.financialCurrency !== v.currency,
    avgPrice: v.stock?.avgPrice,
    currency: v.currency,
    price: v.price,
    sector: v.fund?.sector ?? null,
    industry: v.fund?.industry ?? null,
    pe: { current: v.fund?.pe ?? v.pe?.current ?? null, median: v.pe?.median ?? null, weeks: v.pe?.weeks ?? 0 },
    pb: { current: v.fund?.priceToBook ?? v.pb?.current ?? null, median: v.pb?.median ?? null, weeks: v.pb?.weeks ?? 0 },
    peers: {
      pe: peers.map((p) => p.fund?.pe ?? null).filter((x): x is number => x != null && x > 0),
      pb: peers.map((p) => p.fund?.priceToBook ?? null).filter((x): x is number => x != null && x > 0),
    },
    epsGrowthYoY: g.yoy,
    epsCagr: g.cagr,
    lastSurprisePct: v.fund?.quarterly.filter((q) => q.actual != null).at(-1)?.surprisePct ?? null,
    tech: v.tech,
  });
}

const strip = ({ bars, ...v }: StockView & { bars: Bar[] }): StockView => v; // eslint-disable-line @typescript-eslint/no-unused-vars

// ---------------------------------------------------------------- watchlist

export type Watchlist = {
  cfg: AppConfig;
  sectors: string[]; // display order
  stocks: StockView[];
  commodities: StockView[];
  benchmarks: Record<string, StockView>; // sector name -> sector index view
};

export async function loadWatchlist(): Promise<Watchlist> {
  const cfg = await readConfig();
  const withBench = cfg.sectors.filter((s) => s.benchmark);
  const [loaded, commodities, bench] = await Promise.all([
    mapLimit(cfg.stocks, 4, (s) => loadOne(s.symbol, "stock", { name: s.name, stock: s }).then(strip)),
    mapLimit(cfg.commodities, 2, (c) => loadOne(c.symbol, "commodity", { name: c.name, sector: "Commodities" }).then(strip)),
    mapLimit(withBench, 2, (s) => loadOne(s.benchmark!, "index", { sector: s.name }).then(strip)),
  ]);
  // Second pass: calls need the whole sector for peer comparisons.
  const stocks = loaded.map((v) => ({ ...v, call: callFor(v, loaded.filter((p) => p.sector === v.sector)) }));
  return {
    cfg,
    sectors: sectorOrder(cfg.sectors, cfg.stocks),
    stocks,
    commodities,
    benchmarks: Object.fromEntries(bench.map((b) => [b.sector, b])),
  };
}

export type SectorSummary = {
  name: string;
  count: number;
  uptrend: number;
  atSupport: number;
  nearResistance: number;
  breakouts: number;
  breakdowns: number;
  consolidating: number;
  buys: number;
  sells: number;
  cheap: number;
  expensive: number;
  avgChange: number | null;
  benchmark?: StockView;
};

/** Snapshot per sector: trend breadth, levels, valuation and what the calls say. */
export function sectorSummaries(w: Watchlist): SectorSummary[] {
  return w.sectors
    .map((name) => {
      const xs = w.stocks.filter((v) => v.sector === name);
      const changes = xs.map((v) => v.changePct).filter((c): c is number => c != null);
      const z = (zone: string) => xs.filter((v) => v.tech?.zone === zone).length;
      const verdict = (...vs: string[]) => xs.filter((v) => v.call?.valuation && vs.includes(v.call.valuation.verdict)).length;
      return {
        name,
        count: xs.length,
        uptrend: xs.filter((v) => v.tech?.trend === "up").length,
        atSupport: z("at-support"),
        nearResistance: z("near-resistance"),
        breakouts: z("breakout"),
        breakdowns: z("breakdown"),
        consolidating: xs.filter((v) => v.tech?.consolidating).length,
        buys: xs.filter((v) => v.call?.action === "BUY").length,
        sells: xs.filter((v) => v.call?.action === "TRIM" || v.call?.action === "SELL").length,
        cheap: verdict("undervalued", "deep-value"),
        expensive: verdict("overvalued", "extreme"),
        avgChange: changes.length ? changes.reduce((a, b) => a + b, 0) / changes.length : null,
        benchmark: w.benchmarks[name],
      };
    })
    .filter((s) => s.count > 0 || s.benchmark);
}

// ---------------------------------------------------------------- news & calendar

export async function loadNews(cfg: AppConfig, views: StockView[]): Promise<{ items: NewsItem[]; now: number }> {
  const lists = await mapLimit(views, 4, (v) =>
    newsFor(v.symbol, v.name, cfg.news, { macro: v.kind === "commodity" }).catch(() => [] as NewsItem[]),
  );
  // The same story often surfaces for several tickers; keep it once, under the first.
  const seen = new Set<string>();
  const items = lists
    .flat()
    .filter((n) => {
      const key = n.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 60);
      if (seen.has(n.url) || seen.has(key)) return false;
      seen.add(n.url).add(key);
      return true;
    })
    .sort((a, b) => b.published.localeCompare(a.published));
  return { items, now: Date.now() };
}

export function calendar(views: StockView[]): CalendarEvent[] {
  const now = Date.now();
  const out: CalendarEvent[] = [];
  for (const v of views) {
    const f = v.fund;
    if (!f) continue;
    if (f.nextEarningsDate && +new Date(f.nextEarningsDate) > now - 864e5)
      out.push({
        symbol: v.symbol,
        name: v.name,
        kind: "earnings",
        date: f.nextEarningsDate,
        detail: f.nextEarningsEstimate != null ? `EPS est. ${f.nextEarningsEstimate.toFixed(2)}` : "Results due",
      });
    if (f.exDividendDate && +new Date(f.exDividendDate) > now - 864e5)
      out.push({
        symbol: v.symbol,
        name: v.name,
        kind: "ex-dividend",
        date: f.exDividendDate,
        detail: f.dividendRate ? `Annual ${f.dividendRate.toFixed(2)} ${f.currency}` : "Ex-dividend",
      });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ---------------------------------------------------------------- detail page

export async function loadDetail(symbol: string) {
  const w = await loadWatchlist(); // cached; gives peers for the call
  const { cfg } = w;
  const stock = cfg.stocks.find((s) => s.symbol === symbol);
  const commodity = cfg.commodities.find((c) => c.symbol === symbol);
  const benchFor = cfg.sectors.find((s) => s.benchmark === symbol);
  const kind: Kind = commodity ? "commodity" : benchFor ? "index" : "stock";
  const loaded = await loadOne(symbol, kind, {
    name: stock?.name ?? commodity?.name,
    stock,
    sector: benchFor?.name ?? (commodity ? "Commodities" : undefined),
  });
  const view = { ...loaded, call: callFor(loaded, w.stocks.filter((p) => p.sector === loaded.sector)) };
  const news =
    kind === "index" ? [] : await newsFor(symbol, view.name, { ...cfg.news, maxPerStock: 10 }, { macro: kind === "commodity" }).catch(() => []);
  return { cfg, view, eps: view.eps ?? EMPTY_EPS, news };
}
