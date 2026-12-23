import { atr, clusterLevels, median, pivots, rsi, sma, trendlines } from "./indicators";
import { RULES } from "@/rules";
import type { Bar, Level, Technicals, Zone } from "./types";

// All tunable thresholds live in src/rules.ts → RULES.levels
export function analyze(bars: Bar[], livePrice: number | null): Technicals | null {
  const L = RULES.levels;
  const RANGE_N = L.rangeSessions;
  if (bars.length < 60) return null;
  const closes = bars.map((b) => b.close);
  const price = livePrice ?? closes.at(-1)!;
  const a = atr(bars);
  const s50 = sma(closes, 50).at(-1) ?? null;
  const s200 = sma(closes, 200).at(-1) ?? null;
  const r = rsi(closes);

  // --- Trend
  let trend: Technicals["trend"] = "sideways";
  if (s200 && s50) {
    if (price > s200 && s50 > s200) trend = "up";
    else if (price < s200 && s50 < s200) trend = "down";
  } else if (s50) trend = price > s50 ? "up" : "down";

  // --- Horizontal levels from the last year of swing points
  const year = bars.slice(-L.lookbackBars);
  const { highs, lows } = pivots(year, L.pivotWindow);
  const pts = [
    ...highs.map((i) => ({ price: year[i].high, time: year[i].time })),
    ...lows.map((i) => ({ price: year[i].low, time: year[i].time })),
  ];
  const tol = Math.max(L.clusterAtr * a, price * L.clusterMinPct);
  const recentCut = year[Math.max(0, year.length - 60)].time;
  let levels = clusterLevels(pts, tol).filter((l) => l.touches >= 2 || l.lastTouch >= recentCut);
  const high52 = Math.max(...year.map((b) => b.high));
  const low52 = Math.min(...year.map((b) => b.low));
  for (const extreme of [high52, low52]) {
    if (!levels.some((l) => Math.abs(l.price - extreme) <= tol)) {
      const bar = year.find((b) => b.high === extreme || b.low === extreme)!;
      levels.push({ price: extreme, touches: 1, lastTouch: bar.time });
    }
  }
  levels = levels.sort((x, y) => x.price - y.price);

  // --- Breakout / breakdown in the last 5 sessions
  const ref = bars.at(-6)!.close;
  const vol5 = bars.slice(-5).reduce((s, b) => s + b.volume, 0) / 5;
  const vol50 = bars.slice(-55, -5).reduce((s, b) => s + b.volume, 0) / 50 || 1;
  const volumeRatio = vol5 / vol50;
  const strong = levels.filter((l) => l.touches >= 2);
  const brokenUp = strong.filter((l) => ref < l.price && price > l.price + L.breakoutAtr * a).at(-1);
  const brokenDown = strong.filter((l) => ref > l.price && price < l.price - L.breakoutAtr * a)[0];

  const below = levels.filter((l) => l.price < price);
  const above = levels.filter((l) => l.price > price);
  const support: Level | null = below.at(-1) ?? null;
  const resistance: Level | null = above[0] ?? null;

  const near = L.proximityAtr * a;
  let zone: Zone = "mid-range";
  let brokenLevel: number | null = null;
  if (brokenUp) {
    zone = "breakout";
    brokenLevel = brokenUp.price;
  } else if (brokenDown) {
    zone = "breakdown";
    brokenLevel = brokenDown.price;
  } else {
    const dS = support ? price - support.price : Infinity;
    const dR = resistance ? resistance.price - price : Infinity;
    if (!resistance && price >= high52 * 0.97) zone = "at-highs";
    else if (dS <= near && dS <= dR) zone = "at-support";
    else if (dR <= near) zone = "near-resistance";
    else if (dS <= near) zone = "at-support";
  }

  // --- Consolidation: is the recent range tighter than usual?
  const rangeAt = (end: number) => {
    const w = bars.slice(end - RANGE_N, end);
    return (Math.max(...w.map((b) => b.high)) - Math.min(...w.map((b) => b.low))) / bars[end - 1].close;
  };
  const rangePct = rangeAt(bars.length);
  const hist: number[] = [];
  for (let end = Math.max(RANGE_N, bars.length - L.lookbackBars); end <= bars.length; end += 3) hist.push(rangeAt(end));
  const typicalRangePct = median(hist);
  const consolidating = rangePct <= L.consolidationRatio * typicalRangePct;

  const rangePosition =
    support && resistance ? Math.min(1, Math.max(0, (price - support.price) / (resistance.price - support.price))) : null;

  return {
    price,
    atr: a,
    atrPct: a / price,
    sma50: s50,
    sma200: s200,
    rsi: r,
    trend,
    support,
    resistance,
    levels,
    distSupportPct: support ? (price - support.price) / price : null,
    distResistancePct: resistance ? (resistance.price - price) / price : null,
    zone,
    brokenLevel,
    consolidating,
    rangePct,
    typicalRangePct,
    rangePosition,
    trendlines: trendlines(bars, L.trendlineLookback, L.trendlineMinSpan),
    volumeRatio,
    high52,
    low52,
  };
}

export type MultipleStats = {
  series: { time: string; value: number }[];
  current: number | null;
  median: number | null;
  low: number | null;
  high: number | null;
  weeks: number; // length of history, in weekly bars
};

const LAG_DAYS = 45; // results are published ~45 days after the period ends

/** Price ÷ per-share fundamental known at the time (step series, lagged for reporting). */
function multipleHistory(bars: Bar[], points: { date: string; value: number }[], current: number | null, max = 500): MultipleStats {
  const steps = points
    .map((p) => ({ eff: new Date(+new Date(p.date) + LAG_DAYS * 864e5).toISOString().slice(0, 10), value: p.value }))
    .sort((x, y) => x.eff.localeCompare(y.eff));
  const series: { time: string; value: number }[] = [];
  let j = -1;
  for (const b of bars) {
    while (j + 1 < steps.length && steps[j + 1].eff <= b.time) j++;
    if (j < 0 || steps[j].value <= 0) continue;
    const m = b.close / steps[j].value;
    if (m > 0 && m < max) series.push({ time: b.time, value: +m.toFixed(2) });
  }
  const vals = series.map((s) => s.value);
  return {
    series,
    current: current ?? series.at(-1)?.value ?? null,
    median: vals.length ? median(vals) : null,
    low: vals.length ? Math.min(...vals) : null,
    high: vals.length ? Math.max(...vals) : null,
    weeks: series.length,
  };
}

/** Historical P/E from trailing-twelve-month EPS (annual figures + rolling 4 quarters). */
export function peHistory(
  bars: Bar[],
  eps: { annual: { date: string; value: number }[]; quarterly: { date: string; value: number }[] },
  currentPe: number | null,
): MultipleStats {
  const ttm = new Map<string, number>();
  for (const p of eps.annual) ttm.set(p.date, p.value);
  const q = [...eps.quarterly].sort((x, y) => x.date.localeCompare(y.date));
  for (let i = 3; i < q.length; i++) {
    const span = (+new Date(q[i].date) - +new Date(q[i - 3].date)) / 864e5;
    if (span < 300) ttm.set(q[i].date, q[i].value + q[i - 1].value + q[i - 2].value + q[i - 3].value);
  }
  return multipleHistory(bars, [...ttm.entries()].map(([date, value]) => ({ date, value })), currentPe);
}

/** Historical P/B from annual book value per share. */
export function pbHistory(bars: Bar[], bookValue: { date: string; value: number }[], currentPb: number | null): MultipleStats {
  return multipleHistory(bars, bookValue, currentPb, 100);
}
