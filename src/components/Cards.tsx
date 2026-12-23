import Link from "next/link";
import type { StockView } from "@/lib/data";
import { fmtDate, fmtPct, fmtPrice, symbolHref } from "@/lib/format";
import { CATEGORY_LABEL } from "@/lib/news";
import type { NewsItem, Technicals } from "@/lib/types";
import type { Call, Verdict } from "@/rules";

export function Change({ pct }: { pct: number | null }) {
  if (pct == null) return null;
  return <span className={pct >= 0 ? "up" : "down"}>{fmtPct(pct, 2, true)}</span>;
}

const VERDICT: Record<Verdict, { label: string; cls: string }> = {
  "deep-value": { label: "Deep value", cls: "up" },
  undervalued: { label: "Undervalued", cls: "up" },
  fair: { label: "Fair value", cls: "" },
  overvalued: { label: "Overvalued", cls: "down" },
  extreme: { label: "Very overvalued", cls: "down" },
};

export function VerdictTag({ c }: { c: Call }) {
  if (!c.valuation) return <span className="tag">No valuation</span>;
  if (c.valuation.conflict) return <span className="tag">Mixed {fmtPct(c.valuation.gap, 0, true)}</span>;
  const x = c.heldBack ? { label: "Looks cheap", cls: "" } : VERDICT[c.valuation.verdict];
  return (
    <span className={`tag ${x.cls}`}>
      {x.label} {fmtPct(c.valuation.gap, 0, true)}
    </span>
  );
}

/** Full card: used only for actionable calls (BUY / TRIM / SELL). */
export function CallCard({ v }: { v: StockView }) {
  const c = v.call;
  const val = c?.valuation;
  const fmtM = (x: number | null | undefined) => (x == null ? "—" : x.toFixed(val?.metric === "pe" ? 1 : 2));
  return (
    <article className="call">
      <div className="call-top">
        <div>
          <div className="kicker">
            {v.stock?.holding ? "Holding" : "Watchlist"} · {v.symbol}
          </div>
          <h3 className="call-name">
            <Link href={symbolHref(v.symbol)}>{v.name}</Link>
          </h3>
          <div className="call-sub num">
            {fmtPrice(v.price, v.currency)} <Change pct={v.changePct} />
          </div>
        </div>
        {c && <span className={`stamp ${c.action}`}>{c.label}</span>}
      </div>
      {v.error && <p className="err">Couldn&apos;t load data: {v.error}</p>}
      {c && (
        <>
          <p className="call-headline">{c.headline}</p>
          {val && (
            <div className="valuation num">
              <span>
                <b>{val.label}</b>
                {fmtM(val.current)}
              </span>
              <span>
                <b>Own median</b>
                {fmtM(val.ownMedian)}
              </span>
              <span>
                <b>Peers</b>
                {fmtM(val.peerMedian)}
              </span>
              <span>
                <b>Fair value</b>
                {fmtPrice(val.fairValue, v.currency)}
              </span>
            </div>
          )}
          <ul className="reasons">
            {c.reasons.slice(0, 4).map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          {c.timing && <p className="timing">⏱ {c.timing}</p>}
          {c.plan && (
            <div className="plan num">
              {c.plan.entry && (
                <span>
                  <b>Entry zone</b>
                  {c.plan.entry}
                </span>
              )}
              {c.plan.fairValue != null && (
                <span>
                  <b>Fair value</b>
                  {fmtPrice(c.plan.fairValue, v.currency)}
                </span>
              )}
              {c.plan.upsidePct != null && (
                <span>
                  <b>{c.plan.upsidePct >= 0 ? "Upside" : "Downside"}</b>
                  {fmtPct(c.plan.upsidePct, 0, true)}
                </span>
              )}
            </div>
          )}
        </>
      )}
    </article>
  );
}

/** Compact list for everything that needs no action, with the prices that would trigger one. */
export function QuietTable({ views }: { views: StockView[] }) {
  if (!views.length) return null;
  return (
    <div className="pulse-wrap">
      <table className="table quiet">
        <thead>
          <tr>
            <th>Stock</th>
            <th>Status</th>
            <th>Valuation</th>
            <th style={{ textAlign: "right" }}>Price</th>
            <th style={{ textAlign: "right" }}>Buy below</th>
            <th style={{ textAlign: "right" }}>Trim above</th>
          </tr>
        </thead>
        <tbody>
          {views.map((v) => {
            const c = v.call;
            const val = c?.valuation;
            return (
              <tr key={v.symbol}>
                <td>
                  <Link href={symbolHref(v.symbol)} style={{ fontWeight: 700 }}>
                    {v.name}
                  </Link>
                  <div className="muted ui" style={{ fontSize: "0.68rem" }}>
                    {v.stock?.holding ? "Holding" : "Watchlist"} · {v.symbol}
                  </div>
                </td>
                <td>{c ? <span className={`stamp small ${c.action}`}>{c.label}</span> : <span className="muted">—</span>}</td>
                <td className="ui" style={{ fontSize: "0.78rem" }}>
                  {c ? <VerdictTag c={c} /> : null}
                  {val && (
                    <div className="muted num" style={{ marginTop: "0.25rem" }}>
                      {val.label} {val.current.toFixed(val.metric === "pe" ? 1 : 2)}
                    </div>
                  )}
                  {c?.heldBack && <div className="held">{c.heldBack}</div>}
                  {!val && c && <div className="muted" style={{ marginTop: "0.25rem", maxWidth: 260 }}>{c.headline}</div>}
                </td>
                <td className="num ui" style={{ textAlign: "right", fontSize: "0.82rem" }}>
                  {fmtPrice(v.price, v.currency)}
                  <div>
                    <Change pct={v.changePct} />
                  </div>
                </td>
                <td className="num ui up" style={{ textAlign: "right", fontSize: "0.82rem" }}>
                  {val && v.price != null && v.price > val.buyBelow ? fmtPrice(val.buyBelow, v.currency) : <span className="muted">—</span>}
                </td>
                <td className="num ui down" style={{ textAlign: "right", fontSize: "0.82rem" }}>
                  {val && v.stock?.holding ? fmtPrice(val.trimAbove, v.currency) : <span className="muted">{val ? "—" : ""}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ZoneTags({ t }: { t: Technicals }) {
  const tags: { label: string; cls: string }[] = [];
  const map: Record<Technicals["zone"], { label: string; cls: string }> = {
    breakout: { label: "Breakout", cls: "up" },
    breakdown: { label: "Breakdown", cls: "down" },
    "at-support": { label: "At Support", cls: "up" },
    "near-resistance": { label: "Near Resistance", cls: "down" },
    "at-highs": { label: "At 52-wk High", cls: "accent" },
    "mid-range": { label: "Mid-Range", cls: "" },
  };
  tags.push(map[t.zone]);
  if (t.consolidating) tags.push({ label: "Consolidating", cls: "accent" });
  tags.push({ label: t.trend === "up" ? "Uptrend" : t.trend === "down" ? "Downtrend" : "Sideways", cls: "" });
  return (
    <div className="tags">
      {tags.map((x) => (
        <span key={x.label} className={`tag ${x.cls}`}>
          {x.label}
        </span>
      ))}
    </div>
  );
}

export function RangeBar({ t, currency }: { t: Technicals; currency: string }) {
  const S = t.support?.price ?? t.low52;
  const R = t.resistance?.price ?? t.high52;
  const lo = Math.min(S, t.price);
  const hi = Math.max(R, t.price);
  const pos = hi > lo ? ((t.price - lo) / (hi - lo)) * 100 : 50;
  const zoneW = hi > lo ? Math.min(30, ((t.atr * 1.2) / (hi - lo)) * 100) : 0;
  return (
    <div className="rangebar">
      <div className="rangebar-price num" style={{ left: `${pos}%` }}>
        {fmtPrice(t.price, currency)}
      </div>
      <div className="rangebar-track">
        <div className="rangebar-zone s" style={{ width: `${zoneW}%` }} />
        <div className="rangebar-zone r" style={{ width: `${zoneW}%` }} />
        <div className="rangebar-dot" style={{ left: `${pos}%` }} />
      </div>
      <div className="rangebar-ends num">
        <span>
          Support <b>{fmtPrice(S, currency)}</b>
          {t.distSupportPct != null && <> · {fmtPct(t.distSupportPct)} below</>}
        </span>
        <span>
          {t.resistance ? (
            <>
              {fmtPct(t.distResistancePct)} above · <b>{fmtPrice(R, currency)}</b> Resistance
            </>
          ) : (
            <>
              No resistance overhead · 52w high <b>{fmtPrice(t.high52, currency)}</b>
            </>
          )}
        </span>
      </div>
    </div>
  );
}

export function Wire({ items, names, now }: { items: NewsItem[]; names: Record<string, string>; now: number }) {
  if (!items.length) return <p className="empty">Quiet tape. No material news for your list in this window.</p>;
  const groups = new Map<string, NewsItem[]>();
  for (const n of items) {
    const day = new Date(n.published).toDateString();
    groups.set(day, [...(groups.get(day) ?? []), n]);
  }
  const todayStr = new Date(now).toDateString();
  const yStr = new Date(now - 864e5).toDateString();
  return (
    <div>
      {[...groups.entries()].map(([day, list]) => (
        <section key={day}>
          <div className="wire-day">
            {day === todayStr ? "Today" : day === yStr ? "Yesterday" : fmtDate(list[0].published, { weekday: "long", day: "numeric", month: "short" })}
          </div>
          <ul className="wire">
            {list.map((n) => (
              <li key={n.id}>
                <div className="wire-meta" style={{ marginTop: "0.7rem" }}>
                  <span className="kicker accent">{CATEGORY_LABEL[n.category]}</span>
                  <Link href={symbolHref(n.symbol)} className="kicker">
                    {names[n.symbol] ?? n.symbol}
                  </Link>
                </div>
                <a className="wire-title" href={n.url} target="_blank" rel="noreferrer">
                  {n.title}
                </a>
                <div className="wire-src">
                  {n.source} · {new Date(n.published).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
