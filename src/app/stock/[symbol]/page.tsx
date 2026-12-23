import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Change, RangeBar, ZoneTags } from "@/components/Cards";
import { EpsChart, PeChart, PriceChart } from "@/components/charts";
import { loadDetail } from "@/lib/data";
import { fmtBig, fmtDate, fmtPct, fmtPrice } from "@/lib/format";
import { CATEGORY_LABEL } from "@/lib/news";

export default function StockPage({ params }: PageProps<"/stock/[symbol]">) {
  return (
    <>
      <p className="kicker" style={{ marginTop: 0 }}>
        <Link href="/">← Front Page</Link>
      </p>
      <Suspense fallback={<p className="loading">Pulling the file…</p>}>
        <Detail params={params} />
      </Suspense>
    </>
  );
}

async function Detail({ params }: { params: Promise<{ symbol: string }> }) {
  await connection();
  const symbol = decodeURIComponent((await params).symbol).toUpperCase();
  const { view: v, eps, news } = await loadDetail(symbol);
  const t = v.tech;
  const c = v.call;
  const val = c?.valuation;
  const f = v.fund;
  const cur = v.currency;

  if (v.error || !v.bars.length)
    return <p className="err">Couldn&apos;t load {symbol}: {v.error ?? "no price data"}. Check the symbol in Settings.</p>;

  // Quarterly EPS: reported (with estimate) where we have it, derived otherwise.
  const reported = (f?.quarterly ?? []).filter((q) => q.actual != null && q.date);
  const quarterly = [
    ...reported.map((q) => ({ time: q.date, value: q.actual!, beat: q.surprisePct == null ? null : q.surprisePct >= 0 })),
    ...eps.quarterly
      .filter((p) => !reported.some((q) => Math.abs(+new Date(q.date) - +new Date(p.date)) < 20 * 864e5))
      .map((p) => ({ time: p.date, value: +p.value.toFixed(2), beat: null })),
  ].sort((a, b) => a.time.localeCompare(b.time));
  const estimates = reported.filter((q) => q.estimate != null).map((q) => ({ time: q.date, value: q.estimate! }));
  const annual = eps.annual.map((p) => ({ time: p.date, value: +p.value.toFixed(2) }));
  const positive = c?.action === "BUY";
  const negative = c && ["SELL", "TRIM"].includes(c.action);
  // Chart the yardstick the rulebook used: P/B for lenders, P/E for the rest.
  const usePb = val?.metric === "pb";
  const hist = usePb ? v.pb : v.pe;
  const mLabel = usePb ? "P/B" : "P/E";
  const dp = usePb ? 2 : 1;

  return (
    <>
      <div className="detail-head">
        <div>
          <div className="kicker">
            {v.symbol} ·{" "}
            {v.kind === "commodity"
              ? "Commodity"
              : v.kind === "index"
                ? `Sector index · ${v.sector}`
                : `${v.stock?.holding ? "Holding" : v.stock ? "Watchlist" : "Not tracked"}${v.stock?.sector ? ` · ${v.stock.sector}` : ""}`}
          </div>
          <h2 className="detail-name">{v.name}</h2>
          {t && <ZoneTags t={t} />}
        </div>
        <div>
          <div className="detail-price num">{fmtPrice(v.price, cur)}</div>
          <div className="ui num" style={{ textAlign: "right", fontSize: "0.9rem", marginTop: "0.3rem" }}>
            <Change pct={v.changePct} /> <span className="muted">today</span>
          </div>
        </div>
      </div>

      {c && (
        <div className={`verdict ${positive ? "pos" : negative ? "neg" : ""}`}>
          <span className={`stamp big ${c.action}`}>{c.label}</span>
          <div>
            <p>{c.headline}</p>
            {val && (
              <div className="valuation num" style={{ marginBottom: "0.6rem" }}>
                <span>
                  <b>{val.label} now</b>
                  {val.current.toFixed(dp)}
                </span>
                <span>
                  <b>Own median</b>
                  {val.ownMedian?.toFixed(dp) ?? "—"}
                </span>
                <span>
                  <b>Sector peers</b>
                  {val.peerMedian?.toFixed(dp) ?? "—"}
                </span>
                <span>
                  <b>Fair value</b>
                  {fmtPrice(val.fairValue, cur)}
                </span>
                <span>
                  <b>Buy below</b>
                  <span className="up">{fmtPrice(val.buyBelow, cur)}</span>
                </span>
                <span>
                  <b>Trim above</b>
                  <span className="down">{fmtPrice(val.trimAbove, cur)}</span>
                </span>
              </div>
            )}
            <ul className="reasons">
              {c.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            {c.timing && <p className="timing">⏱ {c.timing}</p>}
            {c.plan?.entry && (
              <div className="plan num" style={{ borderTop: "none", paddingTop: "0.5rem" }}>
                <span>
                  <b>Entry zone</b>
                  {c.plan.entry}
                </span>
              </div>
            )}
            <p className="muted ui" style={{ fontSize: "0.68rem", margin: "0.6rem 0 0" }}>
              Rules: src/rules.ts
            </p>
          </div>
        </div>
      )}

      {t && <RangeBar t={t} currency={cur} />}

      <div className="section-head">
        <h2>Price &amp; Trendlines</h2>
        <span className="kicker">Daily · 2 years</span>
      </div>
      <PriceChart
        bars={v.bars}
        levels={t?.levels ?? []}
        support={t?.support?.price ?? null}
        resistance={t?.resistance?.price ?? null}
        trendlines={t?.trendlines ?? []}
      />

      {v.kind === "stock" && (
        <>
          <div className="two">
            <section>
              <div className="section-head">
                <h2>{mLabel} History</h2>
                <span className="kicker num">
                  Now {hist?.current?.toFixed(dp) ?? "—"} · Median {hist?.median?.toFixed(dp) ?? "—"}
                </span>
              </div>
              <PeChart series={hist?.series ?? []} median={hist?.median ?? null} />
              <p className="muted ui" style={{ fontSize: "0.72rem" }}>
                {usePb
                  ? "Weekly price ÷ book value per share (annual reports). Lenders are valued on book, so this is the yardstick used."
                  : "Weekly price ÷ trailing-12-month EPS as known at the time."}{" "}
                Range {hist?.low?.toFixed(dp) ?? "—"}–{hist?.high?.toFixed(dp) ?? "—"}.
              </p>
            </section>
            <section>
              <div className="section-head">
                <h2>Earnings Per Share</h2>
                <span className="kicker">Quarterly</span>
              </div>
              <EpsChart points={quarterly} estimates={estimates} />
              <div className="chart-legend">
                <span><i style={{ borderColor: "var(--up)" }} />Beat estimate</span>
                <span><i style={{ borderColor: "var(--down)" }} />Missed</span>
                <span>● Analyst estimate</span>
              </div>
            </section>
          </div>

          <div className="section-head">
            <h2>Annual EPS</h2>
            <span className="kicker">Fiscal years</span>
          </div>
          <EpsChart points={annual} height={200} />

          <div className="stats num">
            <Stat k="Market cap" v={fmtBig(f?.marketCap, cur)} />
            <Stat k="P/E (TTM)" v={f?.pe?.toFixed(1) ?? "—"} />
            <Stat k="Forward P/E" v={f?.forwardPe?.toFixed(1) ?? "—"} />
            <Stat k="P/B" v={f?.priceToBook?.toFixed(2) ?? "—"} />
            <Stat k="EPS (TTM)" v={f?.eps?.toFixed(2) ?? "—"} />
            <Stat k="Dividend yield" v={f?.dividendYield != null ? fmtPct(f.dividendYield, 2) : "—"} />
            <Stat k="Next results" v={fmtDate(f?.nextEarningsDate, { day: "numeric", month: "short", year: "numeric" })} />
            <Stat k="Ex-dividend" v={fmtDate(f?.exDividendDate, { day: "numeric", month: "short", year: "numeric" })} />
            <Stat k="52-wk range" v={t ? `${fmtPrice(t.low52, cur)} – ${fmtPrice(t.high52, cur)}` : "—"} />
          </div>
        </>
      )}

      <div className="section-head">
        <h2>Material News</h2>
        <span className="kicker">Filtered</span>
      </div>
      {news.length ? (
        <ul className="wire">
          {news
            .sort((a, b) => b.published.localeCompare(a.published))
            .map((n) => (
              <li key={n.id}>
                <div className="wire-meta" style={{ marginTop: "0.7rem" }}>
                  <span className="kicker accent">{CATEGORY_LABEL[n.category]}</span>
                  <span className="kicker">{fmtDate(n.published, { day: "numeric", month: "short" })}</span>
                </div>
                <a className="wire-title" href={n.url} target="_blank" rel="noreferrer">
                  {n.title}
                </a>
                <div className="wire-src">{n.source}</div>
              </li>
            ))}
        </ul>
      ) : (
        <p className="empty">No material news in the lookback window.</p>
      )}
    </>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div className="stat">
      <div className="kicker">{k}</div>
      <div className="v">{v}</div>
    </div>
  );
}
