import type { Bar, Level, Trendline } from "./types";

export function sma(values: number[], n: number): (number | null)[] {
  const out: (number | null)[] = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= n) sum -= values[i - n];
    out.push(i >= n - 1 ? sum / n : null);
  }
  return out;
}

/** Wilder's RSI, latest value. */
export function rsi(closes: number[], n = 14): number | null {
  if (closes.length <= n) return null;
  let gain = 0,
    loss = 0;
  for (let i = 1; i <= n; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  gain /= n;
  loss /= n;
  for (let i = n + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    gain = (gain * (n - 1) + Math.max(d, 0)) / n;
    loss = (loss * (n - 1) + Math.max(-d, 0)) / n;
  }
  if (loss === 0) return 100;
  return 100 - 100 / (1 + gain / loss);
}

/** Wilder's Average True Range, latest value. */
export function atr(bars: Bar[], n = 14): number {
  if (bars.length < 2) return 0;
  const tr = bars.slice(1).map((b, i) => {
    const pc = bars[i].close;
    return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
  });
  let a = tr.slice(0, n).reduce((s, x) => s + x, 0) / Math.min(n, tr.length);
  for (let i = n; i < tr.length; i++) a = (a * (n - 1) + tr[i]) / n;
  return a;
}

/** Swing highs / lows: bar whose high (low) is the extreme of k bars on both sides. */
export function pivots(bars: Bar[], k = 5) {
  const highs: number[] = [];
  const lows: number[] = [];
  for (let i = k; i < bars.length - k; i++) {
    let isH = true,
      isL = true;
    for (let j = i - k; j <= i + k; j++) {
      if (j === i) continue;
      if (bars[j].high > bars[i].high) isH = false;
      if (bars[j].low < bars[i].low) isL = false;
    }
    if (isH) highs.push(i);
    if (isL) lows.push(i);
  }
  return { highs, lows };
}

/** Group nearby swing prices into horizontal levels. */
export function clusterLevels(points: { price: number; time: string }[], tol: number): Level[] {
  const sorted = [...points].sort((a, b) => a.price - b.price);
  const clusters: { prices: number[]; times: string[] }[] = [];
  for (const p of sorted) {
    const c = clusters.at(-1);
    const mean = c ? c.prices.reduce((s, x) => s + x, 0) / c.prices.length : 0;
    if (c && p.price - mean <= tol) {
      c.prices.push(p.price);
      c.times.push(p.time);
    } else clusters.push({ prices: [p.price], times: [p.time] });
  }
  return clusters.map((c) => ({
    price: c.prices.reduce((s, x) => s + x, 0) / c.prices.length,
    touches: c.prices.length,
    lastTouch: c.times.sort().at(-1)!,
  }));
}

type P = { x: number; y: number };
const cross = (o: P, a: P, b: P) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

function hull(points: P[], lower: boolean): P[] {
  const h: P[] = [];
  for (const p of points) {
    while (h.length >= 2 && (lower ? cross(h[h.length - 2], h[h.length - 1], p) <= 0 : cross(h[h.length - 2], h[h.length - 1], p) >= 0))
      h.pop();
    h.push(p);
  }
  return h;
}

/**
 * Trendlines from the convex hull of swing points: the most recent hull edge
 * spanning at least `minSpan` bars. Every swing low sits above a support
 * trendline (and every swing high below a resistance one) by construction.
 */
export function trendlines(bars: Bar[], lookback = 150, minSpan = 15): Trendline[] {
  const start = Math.max(0, bars.length - lookback);
  const slice = bars.slice(start);
  const { highs, lows } = pivots(slice, 4);
  const last = bars.length - 1;
  const out: Trendline[] = [];
  const build = (idxs: number[], kind: "support" | "resistance") => {
    const pts = idxs.map((i) => ({ x: i + start, y: kind === "support" ? slice[i].low : slice[i].high }));
    const h = hull(pts, kind === "support");
    for (let i = h.length - 1; i >= 1; i--) {
      const a = h[i - 1],
        b = h[i];
      if (b.x - a.x < minSpan) continue;
      const slope = (b.y - a.y) / (b.x - a.x);
      const valueNow = a.y + slope * (last - a.x);
      if (valueNow <= 0) return;
      out.push({
        kind,
        from: { time: bars[a.x].time, price: a.y },
        to: { time: bars[last].time, price: valueNow },
        valueNow,
      });
      return;
    }
  };
  build(lows, "support");
  build(highs, "resistance");
  return out;
}

export function median(xs: number[]) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
