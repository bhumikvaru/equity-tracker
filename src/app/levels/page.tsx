import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { RangeBar, ZoneTags } from "@/components/Cards";
import { SectorTabs } from "@/components/Sectors";
import { loadWatchlist, type StockView } from "@/lib/data";
import { fmtPct, fmtPrice, symbolHref } from "@/lib/format";
import type { Technicals } from "@/lib/types";

export const metadata = { title: "Technical Desk · The Daily Ledger" };

export default function LevelsPage({ searchParams }: PageProps<"/levels">) {
  return (
    <>
      <div className="section-head">
        <h2>The Technical Desk</h2>
        <span className="kicker">Support · Resistance · Consolidation</span>
      </div>
      <p className="lede">Where each name sits between its floor and its ceiling. Setups that need attention come first.</p>
      <Suspense fallback={<p className="loading">Drawing the levels…</p>}>
        <Desk searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const ORDER: Record<Technicals["zone"], number> = {
  breakdown: 0,
  breakout: 1,
  "at-support": 2,
  "near-resistance": 3,
  "at-highs": 4,
  "mid-range": 5,
};

async function Desk({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { stocks, commodities, sectors, benchmarks } = await loadWatchlist();
  const raw = (await searchParams).sector;
  const active = [Array.isArray(raw) ? raw[0] : raw].find((x) => x && (sectors.includes(x) || x === "Commodities"));
  const sort = (xs: StockView[]) =>
    [...xs].sort(
      (a, b) =>
        (a.tech ? ORDER[a.tech.zone] : 9) - (b.tech ? ORDER[b.tech.zone] : 9) || Number(!!b.tech?.consolidating) - Number(!!a.tech?.consolidating),
    );
  const tabs = commodities.length ? [...sectors, "Commodities"] : sectors;
  const shown = sectors.filter((s) => !active || s === active);
  return (
    <>
      <SectorTabs sectors={tabs} active={active} base="/levels" />
      {shown.map((sector, i) => {
        const xs = stocks.filter((v) => v.sector === sector);
        const bench = benchmarks[sector];
        if (!xs.length && !bench) return null;
        return (
          <section key={sector}>
            {(sectors.length > 1 || bench) && (
              <div className="section-head" style={{ marginTop: i ? "2.5rem" : "0.5rem" }}>
                <h2>{sector}</h2>
                <span className="kicker">
                  {xs.length} stock{xs.length === 1 ? "" : "s"}
                </span>
              </div>
            )}
            <div className="desk">
              {bench && <Row v={bench} benchmark />}
              {sort(xs).map((v) => (
                <Row key={v.symbol} v={v} />
              ))}
            </div>
          </section>
        );
      })}
      {commodities.length > 0 && (!active || active === "Commodities") && (
        <>
          <div className="section-head" style={{ marginTop: "2.5rem" }}>
            <h2>Commodities</h2>
            <span className="kicker">Gold &amp; friends</span>
          </div>
          <div className="desk">{sort(commodities).map((v) => <Row key={v.symbol} v={v} />)}</div>
        </>
      )}
      {!stocks.length && !commodities.length && (
        <p className="empty">
          Nothing tracked. <Link href="/config">Add instruments →</Link>
        </p>
      )}
    </>
  );
}

function Row({ v, benchmark }: { v: StockView; benchmark?: boolean }) {
  const t = v.tech;
  return (
    <div className={`desk-row${benchmark ? " bench-row" : ""}`}>
      <div>
        <div className="kicker">{benchmark ? <span className="accent-ink">Sector index · </span> : null}{v.symbol}</div>
        <Link href={symbolHref(v.symbol)} className="call-name" style={{ display: "block", fontSize: "1.15rem" }}>
          {v.name}
        </Link>
        <div style={{ marginTop: "0.5rem" }}>{t ? <ZoneTags t={t} /> : <span className="err">{v.error ?? "Not enough data"}</span>}</div>
      </div>
      <div>
        {t && <RangeBar t={t} currency={v.currency} />}
        {t && <p className="note">{describe(t, v.currency)}</p>}
      </div>
      {t && (
        <dl className="desk-stats num">
          <dt>Trend</dt>
          <dd>{t.trend === "up" ? "Up" : t.trend === "down" ? "Down" : "Sideways"}</dd>
          <dt>15d range</dt>
          <dd>
            {fmtPct(t.rangePct)} <span className="muted">(usual {fmtPct(t.typicalRangePct)})</span>
          </dd>
          <dt>RSI 14</dt>
          <dd>{t.rsi?.toFixed(0) ?? "—"}</dd>
          <dt>50 / 200 DMA</dt>
          <dd>
            {fmtPrice(t.sma50, v.currency)} / {fmtPrice(t.sma200, v.currency)}
          </dd>
          <dt>Daily move (ATR)</dt>
          <dd>{fmtPct(t.atrPct)}</dd>
        </dl>
      )}
    </div>
  );
}

function describe(t: Technicals, cur: string) {
  const $ = (n: number | null | undefined) => fmtPrice(n ?? null, cur);
  const s = t.support,
    r = t.resistance;
  const coil = t.consolidating
    ? ` The range has tightened to ${fmtPct(t.rangePct)} from a usual ${fmtPct(t.typicalRangePct)}, so it's coiling and a sharp move is likely.`
    : "";
  switch (t.zone) {
    case "breakout":
      return `Closed above ${$(t.brokenLevel)} this week${t.volumeRatio >= 1.3 ? ` on ${t.volumeRatio.toFixed(1)}× volume` : ", but on light volume"}. That old ceiling should now act as a floor.${r ? ` Next resistance ${$(r.price)}.` : ""}`;
    case "breakdown":
      return `Slipped below ${$(t.brokenLevel)} this week. That floor is now a ceiling.${s ? ` Next support ${$(s.price)}.` : ""}`;
    case "at-support":
      return `Testing support at ${$(s?.price)} (tested ${s?.touches}× in the past year). Bounce zone: a close below ${$(s ? s.price - t.atr : null)} would invalidate it.${coil}`;
    case "near-resistance":
      return `Approaching resistance at ${$(r?.price)} (rejected ${r?.touches}× before). Expect supply here; a decisive close above it is a breakout.${coil}`;
    case "at-highs":
      return `Near its 52-week high of ${$(t.high52)} with no overhead supply. Momentum territory; trail stops rather than set targets.${coil}`;
    default:
      return `Mid-range, ${fmtPct(t.distSupportPct)} above support and ${fmtPct(t.distResistancePct)} below resistance. No edge at the current price.${coil}`;
  }
}
