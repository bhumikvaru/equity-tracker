import Link from "next/link";
import type { SectorSummary, StockView } from "@/lib/data";
import { fmtPrice, symbolHref } from "@/lib/format";
import { Change } from "./Cards";

const ZONE_LABEL: Record<string, { label: string; cls: string }> = {
  breakout: { label: "Breakout", cls: "up" },
  breakdown: { label: "Breakdown", cls: "down" },
  "at-support": { label: "At Support", cls: "up" },
  "near-resistance": { label: "Near Resistance", cls: "down" },
  "at-highs": { label: "At 52-wk High", cls: "accent" },
  "mid-range": { label: "Mid-Range", cls: "" },
};

export const sectorHref = (base: string, sector?: string) => (sector ? `${base}?sector=${encodeURIComponent(sector)}` : base);

export function SectorTabs({ sectors, active, base }: { sectors: string[]; active?: string; base: string }) {
  if (sectors.length < 2) return null;
  return (
    <nav className="sector-tabs">
      <Link href={base} className={!active ? "on" : ""}>
        All
      </Link>
      {sectors.map((s) => (
        <Link key={s} href={sectorHref(base, s)} className={active === s ? "on" : ""}>
          {s}
        </Link>
      ))}
    </nav>
  );
}

/** One-line read on a sector index: price, day change, where it sits vs its own levels. */
export function BenchmarkLine({ b }: { b?: StockView }) {
  if (!b) return null;
  const z = b.tech ? ZONE_LABEL[b.tech.zone] : null;
  return (
    <span className="bench ui num">
      <Link href={symbolHref(b.symbol)}>{b.name}</Link> {fmtPrice(b.price, b.currency)} <Change pct={b.changePct} />
      {z && <span className={`tag ${z.cls}`}>{z.label}</span>}
      {b.tech && <span className="tag">{b.tech.trend === "up" ? "Uptrend" : b.tech.trend === "down" ? "Downtrend" : "Sideways"}</span>}
    </span>
  );
}

export function SectorPulse({ rows, active }: { rows: SectorSummary[]; active?: string }) {
  return (
    <div className="pulse-wrap">
      <table className="table pulse">
        <thead>
          <tr>
            <th>Sector</th>
            <th>Sector index</th>
            <th title="Stocks above a rising 200-day average">In uptrend</th>
            <th>At support</th>
            <th>Near resistance</th>
            <th>Calls</th>
            <th style={{ textAlign: "right" }}>Avg today</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className={active === r.name ? "on" : ""}>
              <td>
                <Link href={sectorHref("/", r.name)} className="display" style={{ fontWeight: 700 }}>
                  {r.name}
                </Link>
                <div className="muted ui" style={{ fontSize: "0.7rem" }}>
                  {r.count} stock{r.count === 1 ? "" : "s"}
                  {r.consolidating ? ` · ${r.consolidating} consolidating` : ""}
                </div>
              </td>
              <td>
                {r.benchmark ? (
                  <>
                    <div className="ui" style={{ fontSize: "0.82rem" }}>
                      {fmtPrice(r.benchmark.price, r.benchmark.currency)} <Change pct={r.benchmark.changePct} />
                    </div>
                    {r.benchmark.tech && (
                      <span className={`tag ${ZONE_LABEL[r.benchmark.tech.zone].cls}`} style={{ marginTop: "0.25rem" }}>
                        {ZONE_LABEL[r.benchmark.tech.zone].label}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
              <td>{r.count ? <Breadth n={r.uptrend} of={r.count} /> : <span className="muted">index only</span>}</td>
              <td className={r.atSupport ? "up" : "muted"}>{r.atSupport + r.breakouts ? `${r.atSupport}${r.breakouts ? ` +${r.breakouts} breakout` : ""}` : "0"}</td>
              <td className={r.nearResistance + r.breakdowns ? "down" : "muted"}>
                {r.nearResistance}
                {r.breakdowns ? ` +${r.breakdowns} breakdown` : ""}
              </td>
              <td className="ui" style={{ fontSize: "0.8rem" }}>
                {r.buys > 0 && <span className="up">{r.buys} buy</span>}
                {r.buys > 0 && r.sells > 0 && " · "}
                {r.sells > 0 && <span className="down">{r.sells} trim/sell</span>}
                {!r.buys && !r.sells && <span className="muted">{r.count ? "no action" : "—"}</span>}
                {r.count > 0 && (
                  <div className="muted" style={{ fontSize: "0.7rem", marginTop: "0.2rem" }}>
                    {r.cheap} cheap · {r.expensive} expensive
                  </div>
                )}
              </td>
              <td style={{ textAlign: "right" }}>
                <Change pct={r.avgChange} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Breadth({ n, of }: { n: number; of: number }) {
  const pct = of ? n / of : 0;
  return (
    <span className="breadth" title={`${n} of ${of} in an uptrend`}>
      <span className="breadth-bar">
        <span style={{ width: `${pct * 100}%`, background: pct >= 0.6 ? "var(--up)" : pct <= 0.3 ? "var(--down)" : "var(--ink-soft)" }} />
      </span>
      {n}/{of}
    </span>
  );
}

