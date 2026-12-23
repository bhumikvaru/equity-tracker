import YahooFinance from "yahoo-finance2";
import { cached, HOUR, MIN } from "./cache";
import type { Bar, Fundamentals } from "./types";

const g = globalThis as unknown as { __yf?: InstanceType<typeof YahooFinance> };
export const yf = (g.__yf ??= new YahooFinance({ suppressNotices: ["yahooSurvey"] }));

const NO_VALIDATE = { validateResult: false } as const;
// With validation off the library returns `unknown`; we read fields defensively.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;
const iso = (d: Date | string | number) => new Date(d).toISOString().slice(0, 10);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const num = (v: any): number | null => {
  if (v == null) return null;
  if (typeof v === "object" && "raw" in v) v = v.raw;
  const n = typeof v === "string" ? parseFloat(v) : v;
  return Number.isFinite(n) ? n : null;
};

/** Daily or weekly OHLCV bars. */
export function getBars(symbol: string, years = 2, interval: "1d" | "1wk" = "1d"): Promise<Bar[]> {
  return cached(`bars:${symbol}:${years}:${interval}`, 10 * MIN, async () => {
    const res: Loose = await yf.chart(
      symbol,
      { period1: new Date(Date.now() - years * 365 * 864e5), interval },
      NO_VALIDATE,
    );
    const byDay = new Map<string, Bar>();
    for (const q of res.quotes) {
      if (q.close == null || q.open == null || q.high == null || q.low == null) continue;
      const time = iso(q.date);
      byDay.set(time, { time, open: q.open, high: q.high, low: q.low, close: q.close, volume: q.volume ?? 0 });
    }
    return [...byDay.values()].sort((a, b) => a.time.localeCompare(b.time));
  });
}

export function getFundamentals(symbol: string): Promise<Fundamentals> {
  return cached(`fund:${symbol}`, 30 * MIN, async () => {
    const q: Loose = await yf.quoteSummary(
      symbol,
      { modules: ["price", "summaryDetail", "defaultKeyStatistics", "calendarEvents", "earnings", "assetProfile", "financialData"] },
      NO_VALIDATE,
    );
    const sd = q.summaryDetail;
    const ks = q.defaultKeyStatistics;
    const ce = q.calendarEvents;
    const nextEarn = ce?.earnings?.earningsDate?.[0];
    const exDiv = ce?.exDividendDate ?? sd?.exDividendDate;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const quarterly = ((q.earnings?.earningsChart?.quarterly ?? []) as any[]).map((r) => ({
      label: String(r.date ?? ""),
      date: r.periodEndDate ? iso(r.periodEndDate) : "",
      actual: num(r.actual),
      estimate: num(r.estimate),
      surprisePct: num(r.surprisePct),
      reported: r.reportedDate ? new Date(r.reportedDate).toISOString() : null,
    }));
    return {
      name: q.price?.longName || q.price?.shortName || symbol,
      currency: q.price?.currency || "USD",
      price: num(q.price?.regularMarketPrice),
      changePct: num(q.price?.regularMarketChangePercent),
      pe: num(sd?.trailingPE),
      forwardPe: num(sd?.forwardPE ?? ks?.forwardPE),
      eps: num(ks?.trailingEps),
      marketCap: num(q.price?.marketCap ?? sd?.marketCap),
      dividendYield: num(sd?.dividendYield),
      dividendRate: num(sd?.dividendRate),
      exDividendDate: exDiv ? new Date(exDiv).toISOString() : null,
      nextEarningsDate: nextEarn ? new Date(nextEarn).toISOString() : null,
      nextEarningsEstimate: num(ce?.earnings?.earningsAverage),
      quarterly,
      sector: q.assetProfile?.sector ?? null,
      industry: q.assetProfile?.industry ?? null,
      priceToBook: num(ks?.priceToBook),
      bookValue: num(ks?.bookValue),
      quoteType: q.price?.quoteType ?? null,
      financialCurrency: q.financialData?.financialCurrency ?? null,
    };
  });
}

type Point = { date: string; value: number };

async function timeseries(symbol: string, types: string[]): Promise<Record<string, Point[]>> {
  const p2 = Math.floor(Date.now() / 1000);
  const url = `https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(
    symbol,
  )}?type=${types.join(",")}&period1=1262304000&period2=${p2}`;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!res.ok) return {};
  const json = await res.json();
  const out: Record<string, Point[]> = {};
  for (const r of json?.timeseries?.result ?? []) {
    const t = r.meta?.type?.[0];
    out[t] = ((r[t] ?? []) as ({ asOfDate: string; reportedValue: { raw: number } } | null)[])
      .filter((x): x is { asOfDate: string; reportedValue: { raw: number } } => !!x)
      .map((x) => ({ date: x.asOfDate, value: x.reportedValue.raw }));
  }
  return out;
}

export type EpsHistory = { annual: Point[]; quarterly: Point[]; bookValue: Point[] };

/**
 * EPS and book-value-per-share history. Yahoo's direct EPS series are often empty, so we derive
 * EPS = net income to common shareholders / shares outstanding.
 */
export function getEpsHistory(symbol: string): Promise<EpsHistory> {
  return cached(`eps:${symbol}`, 12 * HOUR, async () => {
    const ts = await timeseries(symbol, [
      "annualDilutedEPS",
      "quarterlyDilutedEPS",
      "annualNetIncomeCommonStockholders",
      "annualOrdinarySharesNumber",
      "quarterlyNetIncomeCommonStockholders",
      "quarterlyOrdinarySharesNumber",
      "annualCommonStockEquity",
    ]).catch(() => ({}) as Record<string, Point[]>);

    const shares = [...(ts.annualOrdinarySharesNumber ?? []), ...(ts.quarterlyOrdinarySharesNumber ?? [])].sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    const sharesAt = (date: string) => {
      if (!shares.length) return null;
      let best = shares[0];
      for (const s of shares) if (Math.abs(+new Date(s.date) - +new Date(date)) < Math.abs(+new Date(best.date) - +new Date(date))) best = s;
      return best.value;
    };
    const derive = (direct: Point[] | undefined, income: Point[] | undefined): Point[] => {
      if (direct?.length) return direct;
      return (income ?? [])
        .map((p) => {
          const sh = sharesAt(p.date);
          return sh ? { date: p.date, value: p.value / sh } : null;
        })
        .filter((p): p is Point => !!p);
    };
    return {
      annual: derive(ts.annualDilutedEPS, ts.annualNetIncomeCommonStockholders),
      quarterly: derive(ts.quarterlyDilutedEPS, ts.quarterlyNetIncomeCommonStockholders),
      // Book value per share from annual reports (quarterly equity figures are too inconsistent).
      bookValue: derive(undefined, ts.annualCommonStockEquity),
    };
  });
}

export async function searchSymbols(query: string) {
  const res: Loose = await yf.search(query, { quotesCount: 8, newsCount: 0 }, NO_VALIDATE);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((res.quotes ?? []) as any[])
    .filter((q) => q.symbol && q.isYahooFinance !== false)
    .map((q) => ({
      symbol: q.symbol as string,
      name: (q.longname || q.shortname || q.symbol) as string,
      exchange: (q.exchDisp || q.exchange || "") as string,
      type: (q.typeDisp || q.quoteType || "") as string,
    }));
}

export function yahooNews(symbol: string) {
  return cached(`ynews:${symbol}`, 30 * MIN, async () => {
    const res: Loose = await yf.search(symbol, { quotesCount: 0, newsCount: 15 }, NO_VALIDATE);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return ((res.news ?? []) as any[]).map((n) => ({
      title: n.title as string,
      url: n.link as string,
      source: n.publisher as string,
      published: new Date(n.providerPublishTime).toISOString(),
      relatedTickers: (n.relatedTickers ?? []) as string[],
    }));
  });
}
