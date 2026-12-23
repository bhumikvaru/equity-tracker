import type { Sector, TrackedStock } from "./types";

/**
 * One-click sector lists for the Settings page. All symbols verified on Yahoo Finance.
 * Benchmarks: Yahoo has no price history for some NSE sector indices (e.g. NIFTY_PVT_BANK.NS),
 * so we use an ETF that tracks the index; its levels mirror the index.
 */
export type SectorPack = Sector & { stocks: { symbol: string; name: string }[] };

export const SECTOR_PACKS: SectorPack[] = [
  {
    name: "Indian Private Banks",
    benchmark: "HDFCPVTBAN.NS",
    stocks: [
      { symbol: "HDFCBANK.NS", name: "HDFC Bank" },
      { symbol: "ICICIBANK.NS", name: "ICICI Bank" },
      { symbol: "KOTAKBANK.NS", name: "Kotak Mahindra Bank" },
      { symbol: "AXISBANK.NS", name: "Axis Bank" },
      { symbol: "INDUSINDBK.NS", name: "IndusInd Bank" },
      { symbol: "FEDERALBNK.NS", name: "Federal Bank" },
      { symbol: "IDFCFIRSTB.NS", name: "IDFC First Bank" },
      { symbol: "BANDHANBNK.NS", name: "Bandhan Bank" },
      { symbol: "RBLBANK.NS", name: "RBL Bank" },
      { symbol: "YESBANK.NS", name: "Yes Bank" },
    ],
  },
  {
    name: "Indian Hospitals",
    benchmark: "HEALTHAXIS.NS",
    stocks: [
      { symbol: "APOLLOHOSP.NS", name: "Apollo Hospitals" },
      { symbol: "MAXHEALTH.NS", name: "Max Healthcare" },
      { symbol: "FORTIS.NS", name: "Fortis Healthcare" },
      { symbol: "MEDANTA.NS", name: "Medanta (Global Health)" },
      { symbol: "NH.NS", name: "Narayana Hrudayalaya" },
      { symbol: "KIMS.NS", name: "KIMS Hospitals" },
      { symbol: "ASTERDM.NS", name: "Aster DM Healthcare" },
      { symbol: "RAINBOW.NS", name: "Rainbow Children's Medicare" },
      { symbol: "JLHL.NS", name: "Jupiter Life Line Hospitals" },
      { symbol: "YATHARTH.NS", name: "Yatharth Hospital" },
    ],
  },
  {
    name: "NBFCs",
    benchmark: "NIFTY_FIN_SERVICE.NS",
    stocks: [
      { symbol: "BAJFINANCE.NS", name: "Bajaj Finance" },
      { symbol: "BAJAJFINSV.NS", name: "Bajaj Finserv" },
      { symbol: "CHOLAFIN.NS", name: "Cholamandalam Finance" },
      { symbol: "SHRIRAMFIN.NS", name: "Shriram Finance" },
      { symbol: "MUTHOOTFIN.NS", name: "Muthoot Finance" },
    ],
  },
  {
    name: "NASDAQ",
    benchmark: "^IXIC",
    stocks: [
      { symbol: "AAPL", name: "Apple" },
      { symbol: "MSFT", name: "Microsoft" },
      { symbol: "NVDA", name: "NVIDIA" },
      { symbol: "AMZN", name: "Amazon" },
      { symbol: "GOOGL", name: "Alphabet" },
      { symbol: "META", name: "Meta Platforms" },
      { symbol: "AVGO", name: "Broadcom" },
      { symbol: "TSLA", name: "Tesla" },
    ],
  },
  {
    name: "Indian PSU Banks",
    stocks: [
      { symbol: "SBIN.NS", name: "State Bank of India" },
      { symbol: "BANKBARODA.NS", name: "Bank of Baroda" },
      { symbol: "PNB.NS", name: "Punjab National Bank" },
      { symbol: "CANBK.NS", name: "Canara Bank" },
      { symbol: "UNIONBANK.NS", name: "Union Bank of India" },
    ],
  },
  {
    name: "Indian IT Services",
    benchmark: "^CNXIT",
    stocks: [
      { symbol: "TCS.NS", name: "Tata Consultancy Services" },
      { symbol: "INFY.NS", name: "Infosys" },
      { symbol: "HCLTECH.NS", name: "HCL Technologies" },
      { symbol: "WIPRO.NS", name: "Wipro" },
      { symbol: "TECHM.NS", name: "Tech Mahindra" },
    ],
  },
];

export const UNSECTORED = "Other";

/** Sector names in display order: configured order first, then any stray names, then "Other". */
export function sectorOrder(sectors: Sector[], stocks: TrackedStock[]): string[] {
  const names = sectors.map((s) => s.name);
  for (const s of stocks) if (s.sector && !names.includes(s.sector)) names.push(s.sector);
  if (stocks.some((s) => !s.sector)) names.push(UNSECTORED);
  return names;
}

export const sectorOf = (s?: TrackedStock) => s?.sector || UNSECTORED;
