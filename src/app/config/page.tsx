"use client";

import { useEffect, useRef, useState } from "react";
import { SECTOR_PACKS } from "@/lib/sectors";
import type { AppConfig, NewsCategory, TrackedStock } from "@/lib/types";

const CATS: { key: NewsCategory; label: string; hint: string }[] = [
  { key: "results", label: "Results", hint: "Quarterly numbers, profit, guidance" },
  { key: "dividend", label: "Dividends", hint: "Declarations, record dates" },
  { key: "corporate", label: "Corporate actions", hint: "Splits, bonus, buybacks, rights" },
  { key: "deal", label: "M&A / Deals", hint: "Acquisitions, mergers, stake sales" },
  { key: "management", label: "Management", hint: "CEO/CFO/Chair changes" },
  { key: "regulatory", label: "Regulatory", hint: "SEBI/SEC, probes, penalties" },
  { key: "insider", label: "Promoter / Insider", hint: "Promoter buying, pledges, block deals" },
  { key: "orders", label: "Order wins", hint: "Large contracts" },
  { key: "rating", label: "Analyst ratings", hint: "Upgrades, downgrades, targets" },
  { key: "macro", label: "Macro (commodities)", hint: "Fed, inflation, dollar for gold" },
];

const PRESETS = [
  { symbol: "GC=F", name: "Gold" },
  { symbol: "SI=F", name: "Silver" },
  { symbol: "GOLDBEES.NS", name: "Gold BeES (INR)" },
  { symbol: "CL=F", name: "Crude Oil" },
];

type Hit = { symbol: string; name: string; exchange: string; type: string };
type Auth = "open" | "signed-in" | "signed-out" | "not-configured";

/** Sign-in state, plus the saved settings if we're allowed to see them. */
async function fetchSettings(): Promise<{ state: Auth; cfg: AppConfig | null }> {
  const { state } = (await (await fetch("/api/auth")).json()) as { state: Auth };
  if (state !== "open" && state !== "signed-in") return { state, cfg: null };
  return { state, cfg: (await (await fetch("/api/config")).json()) as AppConfig };
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
    setBusy(false);
    if (r.ok) onDone();
    else setErr(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't sign in.");
  };
  return (
    <>
      <div className="section-head">
        <h2>Settings</h2>
      </div>
      <form onSubmit={submit} style={{ maxWidth: 360, display: "grid", gap: "0.75rem" }}>
        <p className="muted" style={{ margin: 0 }}>Settings are password-protected.</p>
        <label className="field">
          <span className="kicker">Password</span>
          <input className="input" type="password" autoComplete="current-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} />
        </label>
        {err && <p role="alert" style={{ margin: 0, color: "var(--down, #b3261e)" }}>{err}</p>}
        <div>
          <button className="btn primary" disabled={busy || !pw}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </div>
      </form>
    </>
  );
}

export default function ConfigPage() {
  const [auth, setAuth] = useState<Auth | null>(null);
  const [cfg, setCfg] = useState<AppConfig | null>(null);
  const [saved, setSaved] = useState<string>("");
  const [toast, setToast] = useState("");
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [addTo, setAddTo] = useState(""); // sector for newly searched stocks
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const fileInput = useRef<HTMLInputElement>(null);

  const apply = ({ state, cfg }: { state: Auth; cfg: AppConfig | null }) => {
    setAuth(state);
    if (!cfg) return;
    setCfg(cfg);
    setSaved(JSON.stringify(cfg));
  };
  const load = () => fetchSettings().then(apply);

  useEffect(() => {
    fetchSettings().then(apply);
  }, []);

  useEffect(() => {
    clearTimeout(timer.current);
    if (q.trim().length < 2) {
      timer.current = setTimeout(() => setHits([]), 0);
      return;
    }
    timer.current = setTimeout(async () => {
      const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      setHits(await r.json());
    }, 250);
  }, [q]);

  if (auth === "signed-out") return <SignIn onDone={load} />;
  if (auth === "not-configured")
    return (
      <p className="empty">
        Settings are locked: add a <code>SETTINGS_PASSWORD</code> environment variable in the Vercel project, then redeploy.
      </p>
    );
  if (!cfg) return <p className="loading">Opening the settings…</p>;
  const dirty = JSON.stringify(cfg) !== saved;
  const set = (patch: Partial<AppConfig>) => setCfg({ ...cfg, ...patch });

  const addStock = (symbol: string, name?: string) => {
    const sym = symbol.trim().toUpperCase();
    if (!sym || cfg.stocks.some((s) => s.symbol === sym)) return;
    set({ stocks: [...cfg.stocks, { symbol: sym, name, holding: false, sector: addTo || undefined }] });
    setQ("");
    setHits([]);
  };

  const updStock = (symbol: string, p: Partial<TrackedStock>) =>
    set({ stocks: cfg.stocks.map((x) => (x.symbol === symbol ? { ...x, ...p } : x)) });

  const addPack = (pack: (typeof SECTOR_PACKS)[number]) => {
    const sectors = cfg.sectors.some((x) => x.name === pack.name) ? cfg.sectors : [...cfg.sectors, { name: pack.name, benchmark: pack.benchmark }];
    const have = new Set(cfg.stocks.map((x) => x.symbol));
    // Stocks already tracked are moved into the pack's sector; the rest are added as watchlist.
    const stocks = [
      ...cfg.stocks.map((x) => (pack.stocks.some((p) => p.symbol === x.symbol) ? { ...x, sector: pack.name } : x)),
      ...pack.stocks.filter((p) => !have.has(p.symbol)).map((p) => ({ ...p, holding: false, sector: pack.name })),
    ];
    set({ sectors, stocks });
  };

  const removeSector = (name: string) => {
    const n = cfg.stocks.filter((x) => x.sector === name).length;
    const dropStocks = n > 0 && window.confirm(`Also stop tracking the ${n} stock${n === 1 ? "" : "s"} in "${name}"?\n\nOK = remove them · Cancel = keep them under "Other"`);
    set({
      sectors: cfg.sectors.filter((x) => x.name !== name),
      stocks: dropStocks ? cfg.stocks.filter((x) => x.sector !== name) : cfg.stocks.map((x) => (x.sector === name ? { ...x, sector: undefined } : x)),
    });
  };

  const renameSector = (old: string, name: string) =>
    set({
      sectors: cfg.sectors.map((x) => (x.name === old ? { ...x, name } : x)),
      stocks: cfg.stocks.map((x) => (x.sector === old ? { ...x, sector: name } : x)),
    });

  const moveSector = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= cfg.sectors.length) return;
    const next = [...cfg.sectors];
    [next[i], next[j]] = [next[j], next[i]];
    set({ sectors: next });
  };

  const groups = [...cfg.sectors.map((x) => x.name), ""].map((name) => ({
    name,
    xs: cfg.stocks.filter((x) => (name ? x.sector === name : !x.sector || !cfg.sectors.some((y) => y.name === x.sector))),
  }));

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2800);
  };

  /** Download the saved settings as config.json (commit it to keep git in step with the site). */
  const exportConfig = () => {
    const blob = new Blob([JSON.stringify(JSON.parse(saved), null, 2) + "\n"], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "config.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  /** Load a config.json into the form; nothing is stored until you press Save. */
  const importConfig = async (file: File | undefined) => {
    if (!file) return;
    try {
      const c = JSON.parse(await file.text()) as AppConfig;
      if (!Array.isArray(c?.stocks) || !Array.isArray(c?.commodities) || !c.news) throw new Error();
      setCfg({ ...c, sectors: c.sectors ?? [] });
      flash(`Loaded ${file.name}: ${c.stocks.length} stocks. Review, then Save changes.`);
    } catch {
      flash("That file isn't a valid config.json.");
    }
    if (fileInput.current) fileInput.current.value = "";
  };

  const signOut = async () => {
    await fetch("/api/auth", { method: "DELETE" });
    setCfg(null);
    setAuth("signed-out");
  };

  const save = async () => {
    const r = await fetch("/api/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cfg) });
    if (r.ok) {
      const c = (await r.json()) as AppConfig;
      setCfg(c);
      setSaved(JSON.stringify(c));
      flash("Saved. Front Page and Technical Desk will refresh with your list.");
    } else if (r.status === 401) {
      flash("Your sign-in expired. Sign in again; your edits are lost.");
      setAuth("signed-out");
    } else flash(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't save. Check the values.");
  };

  return (
    <>
      <div className="section-head">
        <h2>Settings</h2>
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          <button className="btn small ghost" onClick={exportConfig} title="Download the saved settings as config.json">
            Export
          </button>
          <button className="btn small ghost" onClick={() => fileInput.current?.click()} title="Load a config.json into the form">
            Import
          </button>
          <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(e) => importConfig(e.target.files?.[0])} />
          {auth === "signed-in" && (
            <button className="btn small ghost" onClick={signOut}>
              Sign out
            </button>
          )}
          <button className="btn primary" disabled={!dirty} onClick={save}>
            {dirty ? "Save changes" : "All saved"}
          </button>
        </div>
      </div>

      {/* ------------------------------------------------ sectors */}
      <h3 className="display" style={{ marginBottom: "0.25rem" }}>Sectors</h3>
      <p className="muted" style={{ marginTop: 0, fontSize: "0.9rem" }}>
        Group stocks by sector; the order here (↑ ↓) is the order of the tabs and sections everywhere. Each sector can have a benchmark, which shows whether the whole sector is at support or resistance. Use an index or an
        ETF that tracks it (e.g. <code>HDFCPVTBAN.NS</code> for Nifty Private Bank). Some NSE sector indices have no price history on Yahoo. Add a ready-made sector in one click:
      </p>
      <div className="chips" style={{ marginBottom: "0.9rem" }}>
        {SECTOR_PACKS.map((p) => {
          const missing = p.stocks.filter((x) => !cfg.stocks.some((y) => y.symbol === x.symbol && y.sector === p.name)).length;
          return (
            <button key={p.name} className="btn small" disabled={!missing} onClick={() => addPack(p)} title={p.stocks.map((x) => x.name).join(", ")}>
              {missing ? `+ ${p.name} (${p.stocks.length})` : `✓ ${p.name}`}
            </button>
          );
        })}
        <button className="btn small ghost" onClick={() => set({ sectors: [...cfg.sectors, { name: `New sector ${cfg.sectors.length + 1}` }] })}>
          + Empty sector
        </button>
      </div>
      <table className="table">
        <thead>
          <tr>
            <th>Sector name</th>
            <th>Benchmark index (optional)</th>
            <th>Stocks</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {cfg.sectors.map((sec, i) => (
            <tr key={i}>
              <td style={{ width: "35%" }}>
                <input className="input small" value={sec.name} onChange={(e) => renameSector(sec.name, e.target.value)} />
              </td>
              <td style={{ width: "30%" }}>
                <input
                  className="input small"
                  value={sec.benchmark ?? ""}
                  placeholder="e.g. HDFCPVTBAN.NS"
                  onChange={(e) => set({ sectors: cfg.sectors.map((x, j) => (j === i ? { ...x, benchmark: e.target.value } : x)) })}
                />
              </td>
              <td className="ui num">{cfg.stocks.filter((x) => x.sector === sec.name).length}</td>
              <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                <button className="btn ghost" disabled={i === 0} onClick={() => moveSector(i, -1)} aria-label={`Move ${sec.name} up`} title="Move up">
                  ↑
                </button>
                <button
                  className="btn ghost"
                  disabled={i === cfg.sectors.length - 1}
                  onClick={() => moveSector(i, 1)}
                  aria-label={`Move ${sec.name} down`}
                  title="Move down"
                >
                  ↓
                </button>
                <button className="btn ghost" onClick={() => removeSector(sec.name)}>
                  Remove
                </button>
              </td>
            </tr>
          ))}
          {!cfg.sectors.length && (
            <tr>
              <td colSpan={4} className="empty">No sectors yet. Stocks will show under &quot;Other&quot;.</td>
            </tr>
          )}
        </tbody>
      </table>

      {/* ------------------------------------------------ stocks */}
      <h3 className="display" style={{ margin: "2.5rem 0 0.25rem" }}>Tracked stocks</h3>
      <p className="muted" style={{ marginTop: 0, fontSize: "0.9rem" }}>
        Search by name or ticker. Indian stocks use <code>.NS</code> (NSE) or <code>.BO</code> (BSE), e.g. <code>INFY.NS</code>. Mark the ones you own as
        <em> Holding</em> to get sell/trim calls; the rest are watchlist.
      </p>
      <div style={{ display: "flex", gap: "0.75rem", alignItems: "flex-start", flexWrap: "wrap" }}>
        <div className="search-wrap" style={{ flex: "1 1 360px" }}>
          <input
            className="input"
            placeholder="Search: Infosys, NVDA, HDFC Bank…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (hits[0] ? addStock(hits[0].symbol, hits[0].name) : addStock(q))}
          />
          {hits.length > 0 && (
            <ul className="search-results">
              {hits.map((h) => (
                <li key={h.symbol}>
                  <button onClick={() => addStock(h.symbol, h.name)}>
                    <span>
                      <strong>{h.symbol}</strong> · {h.name}
                    </span>
                    <span className="muted">
                      {h.exchange} {h.type}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <label className="field" style={{ flex: "0 1 240px" }}>
          <select className="input" value={addTo} onChange={(e) => setAddTo(e.target.value)} aria-label="Add to sector">
            <option value="">Add to: Other (no sector)</option>
            {cfg.sectors.map((x) => (
              <option key={x.name} value={x.name}>
                Add to: {x.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <table className="table" style={{ marginTop: "1rem" }}>
        <thead>
          <tr>
            <th>Symbol</th>
            <th>Display name</th>
            <th>Sector</th>
            <th>Status</th>
            <th>Avg buy price</th>
            <th />
          </tr>
        </thead>
        {groups
          .filter((g) => g.xs.length)
          .map((g) => (
            <tbody key={g.name || "_other"}>
              <tr>
                <td colSpan={6} className="kicker accent" style={{ paddingTop: "1rem", borderBottom: "1px solid var(--rule-soft)" }}>
                  {g.name || "Other"} · {g.xs.length}
                </td>
              </tr>
              {g.xs.map((s) => (
                <tr key={s.symbol}>
                  <td className="ui" style={{ fontWeight: 600 }}>
                    {s.symbol}
                  </td>
                  <td>
                    <input className="input small" value={s.name ?? ""} placeholder="(auto)" onChange={(e) => updStock(s.symbol, { name: e.target.value })} />
                  </td>
                  <td>
                    <select className="input small" value={s.sector ?? ""} onChange={(e) => updStock(s.symbol, { sector: e.target.value || undefined })}>
                      <option value="">Other</option>
                      {cfg.sectors.map((x) => (
                        <option key={x.name} value={x.name}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: "0.25rem" }}>
                      <button className={`btn small ${s.holding ? "on" : ""}`} onClick={() => updStock(s.symbol, { holding: true })}>
                        Holding
                      </button>
                      <button className={`btn small ${!s.holding ? "on" : ""}`} onClick={() => updStock(s.symbol, { holding: false })}>
                        Watch
                      </button>
                    </div>
                  </td>
                  <td>
                    <input
                      className="input small num"
                      type="number"
                      style={{ maxWidth: 120 }}
                      disabled={!s.holding}
                      value={s.avgPrice ?? ""}
                      placeholder="optional"
                      onChange={(e) => updStock(s.symbol, { avgPrice: e.target.value ? Number(e.target.value) : undefined })}
                    />
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <button
                      className="btn ghost"
                      onClick={() => set({ stocks: cfg.stocks.filter((x) => x.symbol !== s.symbol) })}
                      aria-label={`Remove ${s.symbol}`}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
        {!cfg.stocks.length && (
          <tbody>
            <tr>
              <td colSpan={6} className="empty">
                No stocks yet. Search above or add a sector pack.
              </td>
            </tr>
          </tbody>
        )}
      </table>

      {/* ------------------------------------------------ commodities */}
      <h3 className="display" style={{ margin: "2.5rem 0 0.25rem" }}>Commodities</h3>
      <p className="muted" style={{ marginTop: 0, fontSize: "0.9rem" }}>
        Tracked on the Technical Desk for support and resistance. <code>GC=F</code> is COMEX gold in USD; <code>GOLDBEES.NS</code> tracks gold in rupees.
      </p>
      <div className="chips" style={{ marginBottom: "0.75rem" }}>
        {PRESETS.filter((p) => !cfg.commodities.some((c) => c.symbol === p.symbol)).map((p) => (
          <button key={p.symbol} className="btn small" onClick={() => set({ commodities: [...cfg.commodities, p] })}>
            + {p.name}
          </button>
        ))}
        <button className="btn small ghost" onClick={() => set({ commodities: [...cfg.commodities, { symbol: "", name: "" }] })}>
          + Custom
        </button>
      </div>
      <table className="table">
        <tbody>
          {cfg.commodities.map((c, i) => {
            const upd = (p: Partial<typeof c>) => set({ commodities: cfg.commodities.map((x, j) => (j === i ? { ...x, ...p } : x)) });
            return (
              <tr key={i}>
                <td style={{ width: "30%" }}>
                  <input className="input small" value={c.name} placeholder="Name" onChange={(e) => upd({ name: e.target.value })} />
                </td>
                <td style={{ width: "30%" }}>
                  <input className="input small" value={c.symbol} placeholder="Yahoo symbol" onChange={(e) => upd({ symbol: e.target.value })} />
                </td>
                <td style={{ textAlign: "right" }}>
                  <button className="btn ghost" onClick={() => set({ commodities: cfg.commodities.filter((_, j) => j !== i) })}>
                    Remove
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* ------------------------------------------------ news */}
      <h3 className="display" style={{ margin: "2.5rem 0 0.25rem" }}>News filter</h3>
      <p className="muted" style={{ marginTop: 0, fontSize: "0.9rem" }}>
        Only headlines in the categories you keep make it to The Wire. Clickbait (&quot;stocks to buy&quot;, &quot;share price today&quot;, &quot;which is the better
        buy?&quot;) is always dropped.
      </p>
      <div className="chips" style={{ marginBottom: "1rem" }}>
        {CATS.map((c) => {
          const on = cfg.news.categories[c.key];
          return (
            <button
              key={c.key}
              title={c.hint}
              className={`btn small ${on ? "on" : ""}`}
              onClick={() => set({ news: { ...cfg.news, categories: { ...cfg.news.categories, [c.key]: !on } } })}
            >
              {on ? "✓ " : ""}
              {c.label}
            </button>
          );
        })}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem", maxWidth: 820 }}>
        <label className="field">
          <span className="kicker">Look back (days)</span>
          <input className="input" type="number" min={1} max={90} value={cfg.news.lookbackDays} onChange={(e) => set({ news: { ...cfg.news, lookbackDays: Number(e.target.value) } })} />
        </label>
        <label className="field">
          <span className="kicker">Max stories per stock</span>
          <input className="input" type="number" min={1} max={15} value={cfg.news.maxPerStock} onChange={(e) => set({ news: { ...cfg.news, maxPerStock: Number(e.target.value) } })} />
        </label>
        <label className="field" style={{ gridColumn: "1 / -1" }}>
          <span className="kicker">Blocked sources (comma-separated)</span>
          <input
            className="input"
            value={cfg.news.blockedSources.join(", ")}
            onChange={(e) => set({ news: { ...cfg.news, blockedSources: e.target.value.split(",").map((s) => s.trimStart()) } })}
          />
        </label>
      </div>

      {/* ------------------------------------------------ rules */}
      <h3 className="display" style={{ margin: "2.5rem 0 0.25rem" }}>Call rules</h3>
      <p className="muted" style={{ marginTop: 0, fontSize: "0.9rem" }}>
        Every rule behind the Buy / Hold / Trim / Sell calls, plus the support/resistance settings, lives in one file:{" "}
        <code>src/rules.ts</code>. Edit the numbers at the top (e.g. how cheap counts as &quot;undervalued&quot;) and the app picks them up
        on the next refresh.
      </p>

      <div style={{ marginTop: "2rem" }}>
        <button className="btn primary" disabled={!dirty} onClick={save}>
          {dirty ? "Save changes" : "All saved"}
        </button>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}
