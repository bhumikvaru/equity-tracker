import { promises as fs } from "fs";
import path from "path";
import { SECTOR_PACKS } from "./sectors";
import type { AppConfig } from "./types";

const FILE = path.join(process.cwd(), "data", "config.json");

export const DEFAULT_CONFIG: AppConfig = {
  sectors: [
    { name: "Indian Private Banks", benchmark: "HDFCPVTBAN.NS" },
    { name: "Indian Hospitals", benchmark: "HEALTHAXIS.NS" },
    { name: "NBFCs", benchmark: "NIFTY_FIN_SERVICE.NS" },
  ],
  stocks: [
    ...SECTOR_PACKS[0].stocks.map((s) => ({ ...s, holding: false, sector: SECTOR_PACKS[0].name })),
    ...SECTOR_PACKS[1].stocks.map((s) => ({ ...s, holding: false, sector: SECTOR_PACKS[1].name })),
    { symbol: "BAJFINANCE.NS", name: "Bajaj Finance", holding: false, sector: "NBFCs" },
  ],
  commodities: [{ symbol: "GC=F", name: "Gold" }],
  news: {
    lookbackDays: 21,
    maxPerStock: 4,
    categories: {
      results: true,
      dividend: true,
      corporate: true,
      deal: true,
      management: true,
      rating: true,
      regulatory: true,
      insider: true,
      orders: true,
      macro: true,
    },
    blockedSources: [
      "Motley Fool",
      "Stocktwits",
      "Zacks",
      "Benzinga",
      "Simply Wall St",
      "Insider Monkey",
      "24/7 Wall St",
      "MarketsMojo",
      "Webull",
      "Kotak Neo",
      "Multibagg AI",
      "Equitypandit",
    ],
  },
};

/* -----------------------------------------------------------------------------
 *  Where settings live
 *
 *  - Local (`npm run dev`): data/config.json, read fresh on every request.
 *  - Vercel: Upstash Redis (added from the Vercel Marketplace), key "config".
 *    Vercel's disk is read-only. Until the first save, the site serves the copy
 *    of data/config.json that was bundled at build time.
 * -------------------------------------------------------------------------- */

const KEY = "config";

/** Upstash REST credentials: Vercel's integration sets KV_*, Upstash's own docs use UPSTASH_*. */
function redisEnv() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

async function redis(command: string[]): Promise<unknown> {
  const env = redisEnv()!;
  const r = await fetch(env.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  const out = (await r.json().catch(() => ({}))) as { result?: unknown; error?: string };
  if (!r.ok || out.error) throw new Error(`Redis ${command[0]} failed: ${out.error ?? r.status}`);
  return out.result;
}

function normalize(raw: Partial<AppConfig> & { signals?: unknown }): AppConfig {
  delete raw.signals; // signal thresholds now live in src/rules.ts
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    sectors: raw.sectors ?? [],
    news: { ...DEFAULT_CONFIG.news, ...raw.news, categories: { ...DEFAULT_CONFIG.news.categories, ...raw.news?.categories } },
  };
}

const bundled = async () =>
  normalize(structuredClone((await import("../../data/config.json")).default as Partial<AppConfig>));

export async function readConfig(): Promise<AppConfig> {
  if (redisEnv()) {
    const saved = (await redis(["GET", KEY])) as string | null;
    return saved ? normalize(JSON.parse(saved)) : bundled();
  }
  if (process.env.VERCEL) return bundled(); // no store connected yet: read-only
  try {
    return normalize(JSON.parse(await fs.readFile(FILE, "utf8")));
  } catch {
    await writeConfig(DEFAULT_CONFIG);
    return DEFAULT_CONFIG;
  }
}

export async function writeConfig(cfg: AppConfig) {
  if (redisEnv()) {
    await redis(["SET", KEY, JSON.stringify(cfg)]);
    return;
  }
  if (process.env.VERCEL)
    throw new Error("No Redis store connected: add Upstash Redis to the Vercel project so settings can be saved.");
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(cfg, null, 2));
}
