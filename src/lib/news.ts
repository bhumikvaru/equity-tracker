import { XMLParser } from "fast-xml-parser";
import { cached, MIN } from "./cache";
import type { AppConfig, NewsCategory, NewsItem } from "./types";
import { yahooNews } from "./yahoo";

type Raw = { title: string; url: string; source: string; published: string; relatedTickers?: string[] };

// ---------------------------------------------------------------- classification

const RULES: { cat: NewsCategory; re: RegExp }[] = [
  { cat: "results", re: /\b(q[1-4]\s?(fy)?\d*\s?(results?|earnings|profit|net)|quarterly (results?|earnings)|(reports?|posts?|announces?) .*(earnings|results|profit|loss)|net (profit|income|loss)|profit (rises|falls|jumps|drops|surges|slumps|declines|grows|up|down)|beats? (estimates|expectations|forecasts)|miss(es)? (estimates|expectations|forecasts)|(raises|cuts|lowers) (its )?(guidance|outlook|forecast))/i },
  { cat: "dividend", re: /\b(dividend|record date|ex-date|ex-dividend|payout)\b/i },
  { cat: "corporate", re: /\b(bonus (issue|shares?)|stock split|share split|splits? (its )?(stock|shares)|buy-?back|share repurchase|rights issue|delist|qip|fund ?rais)/i },
  { cat: "deal", re: /\b(acquir|acquisition|merger|merge with|takeover (bid|offer|deal|battle)|demerg|spin-?off|divest|stake (sale|in|buy)|buys? .* stake|sells? .* stake|joint venture|\bjv\b)/i },
  { cat: "management", re: /\b(ceo|cfo|coo|chairman|chairperson|managing director|chief executive|founder)\b.*\b(resign|appoint|step(s|ping)? down|exit|names?|quits?|replace|successor)|\b(resign|appoint|step(s)? down)\b.*\b(ceo|cfo|chairman|md)\b/i },
  { cat: "regulatory", re: /\b(sebi|sec (probe|charges|fines?|investigation)|antitrust|lawsuit|penalt(y|ies)|fined|probe|raid|fraud|ban(ned|s)?|class action|tax (demand|notice)|show[- ]cause|recall)\b/i },
  { cat: "insider", re: /\b(promoters?|insider (buy|sell|purchase)|pledg|block deal|bulk deal|offer for sale|\bofs\b)/i },
  { cat: "orders", re: /\b(bags?|wins?|secures?|bagged|won|receives?) .*(order|contract|deal) (worth|of|from)|order (win|inflow|book)|contract worth/i },
  { cat: "rating", re: /\b(upgrades?|downgrades?|upgraded|downgraded)\b.*\b(to|rating|buy|sell|hold|neutral|outperform|underperform|overweight|underweight|equal[- ]weight|reduce|add)\b|\b(target price|price target|initiates? coverage|overweight|underweight|(buy|sell|hold|neutral|outperform) rating|rating (on|to))\b/i },
  { cat: "results", re: /\b(earnings|revenue|results|ebitda|eps)\b/i },
];

const MACRO = /\b(fed|federal reserve|rate (cut|hike)s?|interest rates?|inflation|cpi|central banks?|record high|all-time high|dollar|safe[- ]haven|etf (inflows|outflows)|tariffs?|geopolitic|war|rbi|import duty)\b/i;

const NOISE = new RegExp(
  [
    "share price (today|live)",
    "stock price (today|live)",
    "live (updates|blog|coverage)",
    "stocks? to (buy|watch|sell)",
    "top (gainers|losers)",
    "should you (buy|sell)",
    "is it (a )?(good )?(buy|time)",
    "better buy",
    "buy\\?",
    "buy or sell",
    "outlook for the week",
    "(out|under)performs (the )?(market|competitors)",
    "technical (view|outlook|analysis|levels)",
    "price prediction",
    "forecast 20\\d\\d",
    "millionaire",
    "retire",
    "here's why",
    "here is why",
    "what to expect",
    "earnings preview",
    "ahead of (its )?(q\\d|earnings|results)",
    "trading (higher|lower)",
    "key levels",
    "options (activity|traders)",
    "unusual options",
    "\\b\\d+ (stocks|reasons)\\b",
    "worth (buying|gifting)",
    "fundamentals & ratios",
    "results? date",
    "results?: date",
    "\\bhistory\\b",
    "\\bvs\\.?\\s",
    "which (bank|stock|company|one)",
    "\\bcheck (bonus|stock|dividend|split|latest|record)",
    "earnings (date|schedule|calendar)",
    "schedules? (a )?board meeting",
    "trading window",
    "check (the )?(date|details|schedule)",
    "should investors",
    "may (look|be) (cheap|reasonable|undervalued|overvalued)",
  ].join("|"),
  "i",
);

export const CATEGORY_LABEL: Record<NewsCategory, string> = {
  results: "Results",
  dividend: "Dividend",
  corporate: "Corporate Action",
  deal: "M&A / Deal",
  management: "Management",
  rating: "Analyst Rating",
  regulatory: "Regulatory",
  insider: "Promoter / Insider",
  orders: "Order Win",
  macro: "Macro",
};

const WEIGHT: Record<NewsCategory, number> = {
  results: 5,
  dividend: 4,
  corporate: 4,
  deal: 4,
  management: 3,
  regulatory: 3,
  insider: 3,
  orders: 3,
  rating: 2,
  macro: 2,
};

function classify(title: string, macro: boolean): NewsCategory | null {
  if (NOISE.test(title)) return null;
  if (macro) return MACRO.test(title) ? "macro" : null;
  for (const r of RULES) if (r.re.test(title)) return r.cat;
  return null;
}

// ---------------------------------------------------------------- sources

const parser = new XMLParser({ ignoreAttributes: false });

async function googleNews(query: string, days: number, india: boolean): Promise<Raw[]> {
  const loc = india ? "hl=en-IN&gl=IN&ceid=IN:en" : "hl=en-US&gl=US&ceid=US:en";
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} when:${days}d`)}&${loc}`;
  return cached(`gnews:${url}`, 30 * MIN, async () => {
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!res.ok) return [];
    const xml = parser.parse(await res.text());
    const items = xml?.rss?.channel?.item;
    const arr = Array.isArray(items) ? items : items ? [items] : [];
    return arr.map((it: Record<string, unknown>) => {
      const src = it.source as { "#text"?: string } | string | undefined;
      const source = (typeof src === "string" ? src : src?.["#text"]) ?? "";
      let title = String(it.title ?? "");
      if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
      return { title, url: String(it.link ?? ""), source, published: new Date(String(it.pubDate)).toISOString() };
    });
  });
}

export function cleanName(name: string) {
  return name
    .replace(/\b(limited|ltd\.?|inc\.?|incorporated|corporation|corp\.?|company|co\.|plc|holdings?|group|the)\b/gi, "")
    .replace(/[.,]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const tokens = (t: string) => new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2));
function similar(a: Set<string>, b: Set<string>) {
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  return inter / (a.size + b.size - inter || 1);
}

// ---------------------------------------------------------------- public

export async function newsFor(
  symbol: string,
  name: string,
  cfg: AppConfig["news"],
  opts: { macro?: boolean } = {},
): Promise<NewsItem[]> {
  const india = /\.(NS|BO)$/i.test(symbol);
  const base = symbol.replace(/\.(NS|BO)$/i, "").replace(/=F$/, "");
  const clean = cleanName(name);
  const query = opts.macro ? `"${clean.toLowerCase()} price"` : `"${clean}"`;

  const [g, y] = await Promise.all([
    googleNews(query, cfg.lookbackDays, india).catch(() => [] as Raw[]),
    opts.macro ? Promise.resolve([] as Raw[]) : yahooNews(symbol).catch(() => [] as Raw[]),
  ]);

  const nameRe = new RegExp(`\\b(${[clean, base].map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "i");
  const cutoff = Date.now() - cfg.lookbackDays * 864e5;
  const blocked = cfg.blockedSources.map((s) => s.toLowerCase());

  const picked: (NewsItem & { _t: Set<string> })[] = [];
  for (const r of [...g, ...y]) {
    if (!r.title || +new Date(r.published) < cutoff) continue;
    if (blocked.some((b) => r.source.toLowerCase().includes(b))) continue;
    // Yahoo returns loosely related stories: require the company to be named.
    // Yahoo tags loosely related stories, so the company must be named in the headline.
    const m = nameRe.exec(r.title);
    if (!m) continue;
    const cat = classify(r.title, !!opts.macro);
    if (!cat || !cfg.categories[cat]) continue;
    // "X wins order from <Company>" is news about X, not us: the company must be the subject.
    if (cat === "orders" && m.index > 3) continue;
    const t = tokens(r.title);
    const dup = picked.find((p) => similar(p._t, t) >= 0.5);
    if (dup) continue;
    picked.push({
      id: `${symbol}:${r.url}`,
      symbol,
      title: r.title,
      url: r.url,
      source: r.source,
      published: r.published,
      category: cat,
      weight: WEIGHT[cat],
      _t: t,
    });
  }

  return picked
    .sort((a, b) => b.weight - a.weight || b.published.localeCompare(a.published))
    .slice(0, cfg.maxPerStock)
    .map(({ _t, ...n }) => n); // eslint-disable-line @typescript-eslint/no-unused-vars
}
