import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CallCard, QuietTable, Wire } from "@/components/Cards";
import { BenchmarkLine, SectorPulse, SectorTabs } from "@/components/Sectors";
import { calendar, loadNews, loadWatchlist, sectorSummaries, type StockView, type Watchlist } from "@/lib/data";
import { fmtDate, symbolHref } from "@/lib/format";
import { ACTION_RANK, type Action } from "@/rules";

const WIRE_LIMIT = 30;

type SP = Promise<Record<string, string | string[] | undefined>>;

async function activeSector(searchParams: SP, w: Watchlist) {
  const raw = (await searchParams).sector;
  const s = Array.isArray(raw) ? raw[0] : raw;
  return s && w.sectors.includes(s) ? s : undefined;
}

export default function FrontPage({ searchParams }: PageProps<"/">) {
  return (
    <>
      <Suspense fallback={<p className="loading">Reading the tape…</p>}>
        <Pulse searchParams={searchParams} />
        <Calls searchParams={searchParams} />
      </Suspense>

      <div className="columns" style={{ marginTop: "2.5rem" }}>
        <section>
          <div className="section-head">
            <h2>The Wire</h2>
            <span className="kicker">Material news only</span>
          </div>
          <Suspense fallback={<p className="loading">Filtering the newswires…</p>}>
            <News searchParams={searchParams} />
          </Suspense>
        </section>
        <aside>
          <Suspense fallback={<p className="loading">Checking the calendar…</p>}>
            <Sidebar searchParams={searchParams} />
          </Suspense>
        </aside>
      </div>
    </>
  );
}

async function Pulse({ searchParams }: { searchParams: SP }) {
  await connection();
  const w = await loadWatchlist();
  const rows = sectorSummaries(w);
  if (rows.length < 2 && !rows.some((r) => r.benchmark)) return null;
  const active = await activeSector(searchParams, w);
  return (
    <>
      <div className="section-head">
        <h2>Sector Pulse</h2>
        <span className="kicker">Breadth across what you track</span>
      </div>
      <SectorPulse rows={rows} active={active} />
    </>
  );
}

async function Calls({ searchParams }: { searchParams: SP }) {
  await connection();
  const w = await loadWatchlist();
  const active = await activeSector(searchParams, w);
  if (!w.stocks.length)
    return (
      <p className="empty">
        Nothing tracked yet. <Link href="/config">Add stocks in Settings →</Link>
      </p>
    );

  const visible = w.stocks.filter((v) => !active || v.sector === active);
  const actions = visible.filter((v) => v.call?.actionable);
  const counts = new Map<Action, number>();
  for (const v of actions) counts.set(v.call!.action, (counts.get(v.call!.action) ?? 0) + 1);
  // Quiet list: cheapest first, so names drifting toward value sit at the top.
  const byGap = (a: StockView, b: StockView) => (a.call?.valuation?.gap ?? 9) - (b.call?.valuation?.gap ?? 9);
  const byRank = (a: StockView, b: StockView) =>
    ACTION_RANK[a.call!.action] - ACTION_RANK[b.call!.action] || Number(!!b.stock?.holding) - Number(!!a.stock?.holding);
  const groups = w.sectors
    .filter((s) => !active || s === active)
    .map((s) => {
      const xs = visible.filter((v) => v.sector === s);
      return { s, act: xs.filter((v) => v.call?.actionable).sort(byRank), quiet: xs.filter((v) => !v.call?.actionable).sort(byGap) };
    });

  return (
    <>
      <div className="section-head" style={{ marginTop: "2.25rem" }}>
        <h2>Today&apos;s Calls</h2>
        <span className="kicker">Value-led · action only when price is far from fair</span>
      </div>
      <SectorTabs sectors={w.sectors} active={active} base="/" />
      <div className="summary-line">
        {[...counts.entries()]
          .sort((a, b) => ACTION_RANK[a[0]] - ACTION_RANK[b[0]])
          .map(([a, n]) => (
            <span key={a}>
              <strong className={a === "BUY" ? "up" : "down"}>
                {n} {a}
              </strong>
            </span>
          ))}
        <span>
          <strong>{visible.length - actions.length} no action</strong>
        </span>
      </div>
      {groups
        .filter((g) => g.act.length + g.quiet.length || w.benchmarks[g.s])
        .map((g) => (
          <section key={g.s} className="sector-block">
            <div className="sector-head">
              <h3>{g.s}</h3>
              <BenchmarkLine b={w.benchmarks[g.s]} />
            </div>
            {g.act.length > 0 ? (
              <div className="calls" style={{ marginBottom: "1rem" }}>
                {g.act.map((v) => (
                  <CallCard key={v.symbol} v={v} />
                ))}
              </div>
            ) : (
              g.quiet.length > 0 && <p className="quiet-note">No action: every name here is within its fair-value band.</p>
            )}
            <QuietTable views={g.quiet} />
          </section>
        ))}
    </>
  );
}

async function News({ searchParams }: { searchParams: SP }) {
  await connection();
  const w = await loadWatchlist();
  const active = await activeSector(searchParams, w);
  const all = [...w.stocks, ...w.commodities];
  const { items, now } = await loadNews(w.cfg, all);
  const names = Object.fromEntries(all.map((v) => [v.symbol, v.name]));
  const inSector = new Set(w.stocks.filter((v) => v.sector === active).map((v) => v.symbol));
  if (active) return <Wire items={items.filter((n) => inSector.has(n.symbol))} names={names} now={now} />;
  // "All" view: keep only the most material stories so a long watchlist doesn't flood the page.
  const top = [...items]
    .sort((a, b) => b.weight - a.weight || b.published.localeCompare(a.published))
    .slice(0, WIRE_LIMIT)
    .sort((a, b) => b.published.localeCompare(a.published));
  return (
    <>
      <Wire items={top} names={names} now={now} />
      {items.length > top.length && (
        <p className="muted ui" style={{ fontSize: "0.75rem", marginTop: "1rem" }}>
          Showing the {top.length} most material of {items.length} stories. Pick a sector above for its full wire.
        </p>
      )}
    </>
  );
}

async function Sidebar({ searchParams }: { searchParams: SP }) {
  await connection();
  const w = await loadWatchlist();
  const active = await activeSector(searchParams, w);
  const stocks = w.stocks.filter((v) => !active || v.sector === active);
  const events = calendar(stocks).slice(0, 12);
  const results = stocks
    .map((v) => ({ v, q: v.fund?.quarterly.filter((q) => q.actual != null).at(-1) }))
    .filter((x) => x.q)
    .sort((a, b) => (b.q!.reported ?? "").localeCompare(a.q!.reported ?? ""))
    .slice(0, 12);

  return (
    <>
      <div className="box">
        <h3>Calendar</h3>
        {events.length ? (
          <ul className="rows">
            {events.map((e) => (
              <li key={e.symbol + e.kind}>
                <span className="r-main">
                  <span className="date-chip">{fmtDate(e.date)}</span> <Link href={symbolHref(e.symbol)}>{e.name}</Link>
                </span>
                <span className="r-side">
                  <span className="kicker">{e.kind === "earnings" ? "Results" : "Ex-Div"}</span>
                  <br />
                  <span className="muted">{e.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">No upcoming results or dividends.</p>
        )}
      </div>

      <div className="box">
        <h3>Results Scorecard</h3>
        <p className="muted ui" style={{ fontSize: "0.72rem", margin: "-0.2rem 0 0.4rem" }}>
          Last reported quarter: EPS actual vs. estimate
        </p>
        <ul className="rows">
          {results.map(({ v, q }) => {
            const beat = (q!.surprisePct ?? 0) >= 0;
            return (
              <li key={v.symbol}>
                <span className="r-main">
                  <Link href={symbolHref(v.symbol)}>{v.name}</Link>
                  <div className="muted ui" style={{ fontSize: "0.7rem" }}>
                    {q!.label} · reported {fmtDate(q!.reported)}
                  </div>
                </span>
                <span className="r-side num">
                  {q!.actual?.toFixed(2)} vs {q!.estimate?.toFixed(2) ?? "—"}
                  <br />
                  <span className={beat ? "up" : "down"}>
                    {beat ? "Beat" : "Miss"} {q!.surprisePct != null ? `${Math.abs(q!.surprisePct).toFixed(1)}%` : ""}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
