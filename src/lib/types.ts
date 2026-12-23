// Shared types across the app.

export type Bar = {
  time: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type TrackedStock = {
  symbol: string; // Yahoo symbol, e.g. AAPL, RELIANCE.NS, TCS.BO
  name?: string;
  holding: boolean; // true = I own it, false = watchlist
  avgPrice?: number; // optional average buy price (holdings)
  sector?: string; // must match a name in AppConfig.sectors
};

export type Sector = {
  name: string;
  benchmark?: string; // optional sector index or tracking ETF, e.g. HDFCPVTBAN.NS
};

export type TrackedCommodity = {
  symbol: string; // e.g. GC=F (gold futures), SI=F (silver), GOLDBEES.NS
  name: string;
};

export type NewsCategory =
  | "results"
  | "dividend"
  | "corporate"
  | "deal"
  | "management"
  | "rating"
  | "regulatory"
  | "insider"
  | "orders"
  | "macro";

export type AppConfig = {
  sectors: Sector[];
  stocks: TrackedStock[];
  commodities: TrackedCommodity[];
  news: {
    lookbackDays: number;
    maxPerStock: number;
    categories: Record<NewsCategory, boolean>;
    blockedSources: string[];
  };
};

export type Level = { price: number; touches: number; lastTouch: string };

export type Trendline = {
  kind: "support" | "resistance";
  from: { time: string; price: number };
  to: { time: string; price: number }; // projected to the latest bar
  valueNow: number;
};

export type Zone =
  | "breakout"
  | "breakdown"
  | "at-support"
  | "near-resistance"
  | "mid-range"
  | "at-highs";

export type Technicals = {
  price: number;
  atr: number;
  atrPct: number;
  sma50: number | null;
  sma200: number | null;
  rsi: number | null;
  trend: "up" | "down" | "sideways";
  support: Level | null;
  resistance: Level | null;
  levels: Level[];
  distSupportPct: number | null;
  distResistancePct: number | null;
  zone: Zone;
  brokenLevel: number | null;
  consolidating: boolean;
  rangePct: number; // last 15 sessions high-low range, % of price
  typicalRangePct: number;
  rangePosition: number | null; // 0 = at support, 1 = at resistance
  trendlines: Trendline[];
  volumeRatio: number; // last 5d avg volume / 50d avg
  high52: number;
  low52: number;
};

export type Fundamentals = {
  name: string;
  currency: string;
  price: number | null;
  changePct: number | null;
  pe: number | null;
  forwardPe: number | null;
  eps: number | null;
  marketCap: number | null;
  dividendYield: number | null;
  dividendRate: number | null;
  exDividendDate: string | null;
  nextEarningsDate: string | null;
  nextEarningsEstimate: number | null;
  quarterly: { label: string; date: string; actual: number | null; estimate: number | null; surprisePct: number | null; reported: string | null }[];
  sector: string | null; // Yahoo's sector, e.g. "Financial Services"
  industry: string | null; // e.g. "Banks - Regional"
  priceToBook: number | null;
  bookValue: number | null; // per share
  quoteType: string | null; // EQUITY, ETF, MUTUALFUND...
  financialCurrency: string | null; // currency the accounts are reported in
};

export type NewsItem = {
  id: string;
  symbol: string;
  title: string;
  url: string;
  source: string;
  published: string; // ISO
  category: NewsCategory;
  weight: number;
};

export type CalendarEvent = {
  symbol: string;
  name: string;
  kind: "earnings" | "ex-dividend";
  date: string;
  detail: string;
};
