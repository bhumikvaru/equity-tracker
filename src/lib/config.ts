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

export async function readConfig(): Promise<AppConfig> {
  try {
    const raw = JSON.parse(await fs.readFile(FILE, "utf8"));
    delete raw.signals; // signal thresholds now live in src/rules.ts
    return {
      ...DEFAULT_CONFIG,
      ...raw,
      sectors: raw.sectors ?? [],
      news: { ...DEFAULT_CONFIG.news, ...raw.news, categories: { ...DEFAULT_CONFIG.news.categories, ...raw.news?.categories } },
    };
  } catch {
    await writeConfig(DEFAULT_CONFIG);
    return DEFAULT_CONFIG;
  }
}

export async function writeConfig(cfg: AppConfig) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(cfg, null, 2));
}
