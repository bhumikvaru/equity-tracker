"use client";

import {
  BaselineSeries,
  CandlestickSeries,
  createChart,
  HistogramSeries,
  LineSeries,
  LineStyle,
  type IChartApi,
  type Time,
} from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import type { Bar, Level, Trendline } from "@/lib/types";

type Colors = Record<"ink" | "soft" | "faint" | "rule" | "hair" | "well" | "up" | "down" | "accent" | "font", string>;

function readColors(): Colors {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    ink: v("--ink"),
    soft: v("--ink-soft"),
    faint: v("--ink-faint"),
    rule: v("--rule-soft"),
    hair: v("--rule-hair"),
    well: v("--bg-well"),
    up: v("--up"),
    down: v("--down"),
    accent: v("--accent"),
    font: v("--font-ui") || "sans-serif",
  };
}

/** Re-reads theme colors whenever the Day/Night toggle fires. */
function useColors() {
  const [c, setC] = useState<Colors | null>(null);
  useEffect(() => {
    const update = () => setC(readColors());
    update();
    window.addEventListener("ledger-theme", update);
    return () => window.removeEventListener("ledger-theme", update);
  }, []);
  return c;
}

function baseChart(el: HTMLElement, c: Colors, height: number): IChartApi {
  return createChart(el, {
    height,
    autoSize: true,
    layout: { background: { color: c.well }, textColor: c.faint, fontFamily: c.font, fontSize: 11, attributionLogo: false },
    grid: { vertLines: { visible: false }, horzLines: { color: c.hair } },
    rightPriceScale: { borderColor: c.rule },
    timeScale: { borderColor: c.rule },
    crosshair: { vertLine: { color: c.faint, labelBackgroundColor: c.ink }, horzLine: { color: c.faint, labelBackgroundColor: c.ink } },
  });
}

const smaLine = (bars: Bar[], n: number) => {
  const out: { time: Time; value: number }[] = [];
  let sum = 0;
  bars.forEach((b, i) => {
    sum += b.close;
    if (i >= n) sum -= bars[i - n].close;
    if (i >= n - 1) out.push({ time: b.time as Time, value: sum / n });
  });
  return out;
};

const RANGES = { "3M": 63, "6M": 126, "1Y": 252, "2Y": 10_000 } as const;

export function PriceChart({
  bars,
  levels,
  support,
  resistance,
  trendlines,
}: {
  bars: Bar[];
  levels: Level[];
  support: number | null;
  resistance: number | null;
  trendlines: Trendline[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const c = useColors();
  const [range, setRange] = useState<keyof typeof RANGES>("1Y");

  useEffect(() => {
    if (!ref.current || !c || !bars.length) return;
    const chart = baseChart(ref.current, c, 420);
    chartRef.current = chart;
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: c.up,
      downColor: c.down,
      borderUpColor: c.up,
      borderDownColor: c.down,
      wickUpColor: c.up,
      wickDownColor: c.down,
      priceLineVisible: false,
    });
    candles.setData(bars.map((b) => ({ time: b.time as Time, open: b.open, high: b.high, low: b.low, close: b.close })));

    chart.addSeries(LineSeries, { color: c.accent, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }).setData(smaLine(bars, 50));
    chart.addSeries(LineSeries, { color: c.soft, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }).setData(smaLine(bars, 200));

    // Horizontal levels: faint for minor, bold for nearest support/resistance
    for (const l of levels) {
      const isS = support != null && Math.abs(l.price - support) < 1e-6;
      const isR = resistance != null && Math.abs(l.price - resistance) < 1e-6;
      candles.createPriceLine({
        price: l.price,
        color: isS ? c.up : isR ? c.down : c.rule,
        lineWidth: isS || isR ? 2 : 1,
        lineStyle: isS || isR ? LineStyle.Solid : LineStyle.Dotted,
        axisLabelVisible: isS || isR,
        title: isS ? "Support" : isR ? "Resistance" : "",
      });
    }

    // Trendlines
    for (const tl of trendlines) {
      chart
        .addSeries(LineSeries, {
          color: tl.kind === "support" ? c.up : c.down,
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        })
        .setData([
          { time: tl.from.time as Time, value: tl.from.price },
          { time: tl.to.time as Time, value: tl.to.price },
        ]);
    }

    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, [bars, levels, support, resistance, trendlines, c]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !bars.length) return;
    const n = RANGES[range];
    chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, bars.length - n), to: bars.length + 3 });
  }, [range, bars, c]);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
        <div className="chart-legend" style={{ margin: 0 }}>
          <span><i style={{ borderColor: "var(--accent)" }} />50-day</span>
          <span><i style={{ borderColor: "var(--ink-soft)" }} />200-day</span>
          <span><i style={{ borderColor: "var(--up)" }} />Support</span>
          <span><i style={{ borderColor: "var(--down)" }} />Resistance</span>
          <span><i className="dash" style={{ borderColor: "var(--ink-faint)" }} />Trendlines</span>
        </div>
        <div className="range-tabs">
          {(Object.keys(RANGES) as (keyof typeof RANGES)[]).map((r) => (
            <button key={r} className={`btn small ${r === range ? "on" : ""}`} onClick={() => setRange(r)}>
              {r}
            </button>
          ))}
        </div>
      </div>
      <div className="chart-box" ref={ref} style={{ height: 420 }} />
    </div>
  );
}

export function PeChart({ series, median }: { series: { time: string; value: number }[]; median: number | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const c = useColors();
  useEffect(() => {
    if (!ref.current || !c || !series.length) return;
    const chart = baseChart(ref.current, c, 260);
    const s = chart.addSeries(BaselineSeries, {
      baseValue: { type: "price", price: median ?? series[0].value },
      topLineColor: c.down,
      topFillColor1: "transparent",
      topFillColor2: "transparent",
      bottomLineColor: c.up,
      bottomFillColor1: "transparent",
      bottomFillColor2: "transparent",
      lineWidth: 2,
      priceLineVisible: false,
    });
    s.setData(series.map((p) => ({ time: p.time as Time, value: p.value })));
    if (median)
      s.createPriceLine({ price: median, color: c.faint, lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: "Median" });
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [series, median, c]);
  if (!series.length) return <p className="empty">Not enough earnings history to chart P/E.</p>;
  return (
    <>
      <div className="chart-box" ref={ref} style={{ height: 260 }} />
      <div className="chart-legend">
        <span><i style={{ borderColor: "var(--down)" }} />Above median (pricier)</span>
        <span><i style={{ borderColor: "var(--up)" }} />Below median (cheaper)</span>
      </div>
    </>
  );
}

export function EpsChart({
  points,
  estimates,
  height = 240,
}: {
  points: { time: string; value: number; beat?: boolean | null }[];
  estimates?: { time: string; value: number }[];
  height?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const c = useColors();
  useEffect(() => {
    if (!ref.current || !c || !points.length) return;
    const chart = baseChart(ref.current, c, height);
    chart.timeScale().applyOptions({ barSpacing: 40, fixLeftEdge: true, fixRightEdge: true });
    chart
      .addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false })
      .setData(
        points.map((p) => ({
          time: p.time as Time,
          value: p.value,
          color: p.value < 0 ? c.down : p.beat === false ? c.down : p.beat === true ? c.up : c.soft,
        })),
      );
    if (estimates?.length)
      chart
        .addSeries(LineSeries, {
          color: c.ink,
          lineVisible: false,
          pointMarkersVisible: true,
          pointMarkersRadius: 4,
          priceLineVisible: false,
          lastValueVisible: false,
        })
        .setData(estimates.map((e) => ({ time: e.time as Time, value: e.value })));
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [points, estimates, c, height]);
  if (!points.length) return <p className="empty">No EPS data available.</p>;
  return <div className="chart-box" ref={ref} style={{ height }} />;
}
