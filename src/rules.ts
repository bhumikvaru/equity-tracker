/* =============================================================================
 *  THE RULEBOOK
 *
 *  Every rule behind the Buy / Hold / Trim / Sell calls lives in this one file.
 *  Edit the numbers in RULES to change behaviour; edit the functions below to
 *  change the logic itself. The rest of the app only collects data and shows
 *  the result.
 *
 *  Philosophy (value investing):
 *    - Valuation decides the action. Technicals never trigger a call; they
 *      only advise on timing (when to buy or trim inside a value call).
 *    - Most of the time the right answer is "no action". A call is made only
 *      when a stock is significantly cheap or expensive.
 *    - "Cheap" is judged two ways: against the stock's OWN history, and
 *      against its PEERS in the same sector you track.
 *    - Cheap because earnings are collapsing isn't value; it's a trap.
 *    - A low P/E right after earnings explode (cyclicals at the peak) isn't
 *      value either. When the evidence disagrees or looks broken, we stay out.
 *
 *  Order of play (see makeCall at the bottom):
 *    1. Pick the yardstick       (P/B for banks & lenders, P/E for the rest)
 *    2. Measure the valuation gap (vs own history + vs sector peers, PEG tweak,
 *                                  with guard rails for broken / conflicting data)
 *    3. Check earnings quality    (value-trap and cyclical-peak guards)
 *    4. Decide the action         (holding vs watchlist)
 *    5. Add timing advice         (support / resistance / trend)
 *    6. Write the plan            (fair value, buy-below, trim-above prices)
 * ========================================================================== */

import { fmtPct, fmtPrice } from "@/lib/format";
import type { Technicals } from "@/lib/types";

// -----------------------------------------------------------------------------
// 0. NUMBERS YOU CAN TUNE
// -----------------------------------------------------------------------------

export const RULES = {
  /** Which yardstick to value a company on. */
  metric: {
    // Yahoo sectors valued on Price / Book (book value drives a lender's earnings).
    priceToBookSectors: ["Financial Services"],
    // ...but these industries inside Financial Services are valued on P/E instead.
    priceToEarningsIndustries: ["Asset Management", "Capital Markets", "Financial Data & Stock Exchanges", "Insurance Brokers"],
  },

  /** How cheap / expensive counts as "significant". Gap = (current multiple / fair multiple) − 1. */
  valuation: {
    deepValue: -0.4, //   40%+ below fair multiple  → strong buy case
    undervalued: -0.25, // 25%+ below                  → buy case
    overvalued: 0.35, //   35%+ above                  → trim case
    extreme: 0.6, //       60%+ above                  → sell case (for holdings)

    // How the "fair multiple" is built when both are available (weights are re-balanced if one is missing).
    weights: { ownHistory: 0.6, peers: 0.4 },
    minHistoryWeeks: 52, // need at least a year of multiple history to trust the "own history" median
    minPeers: 3, // need at least this many other tracked stocks in the sector for a peer median

    // PEG = P/E ÷ EPS growth (%). Growth earns a higher multiple; this nudges the gap.
    // Only used when growth is believable (between 0% and maxGrowth a year).
    peg: { cheapBelow: 1.0, expensiveAbove: 2.5, nudge: 0.1, maxGrowth: 0.5 },

    // --- Guard rails ---------------------------------------------------------
    // P/E above this means earnings are depressed; the number says nothing about value.
    maxMeaningfulPe: 150,
    // If the stock is this far from its OWN median, the past is a different business
    // (hyper-growth era, cyclical trough, merger...). Ignore own history and lean on peers.
    maxOwnHistoryDeviation: 0.6,
    // Own history and peers must not contradict each other: if one says "cheaper than
    // this" and the other says "dearer than this", the verdict is "mixed" → no action.
    conflictBand: 0.1,
  },

  /** Earnings quality: guards against value traps. */
  quality: {
    valueTrapEpsDrop: -0.15, // EPS down 15%+ year on year → don't buy just because it looks cheap
    sellOnEpsDrop: -0.25, //    overvalued AND EPS down 25%+ → SELL instead of TRIM (holdings)
    cyclicalPeakEpsJump: 0.5, // EPS up 50%+ in a year → a low P/E may be peak earnings; don't call it cheap
  },

  /** Timing hints (never change the action). */
  timing: {
    nearLevelPct: 0.03, // within 3% of support/resistance counts as "at" it for timing advice
    entryZoneAtr: 0.5, //   buy zone = support → support + 0.5 × average daily range
    maxEntryDistancePct: 0.08, // if support is >8% below, the entry zone is simply "current price"
  },

  /** Technical level detection (used by the Technical Desk, charts and timing). */
  levels: {
    lookbackBars: 250, // ~1 year of daily bars for support/resistance
    pivotWindow: 5, //    a swing high/low must be the extreme of 5 bars on each side
    clusterAtr: 0.6, //   swing points within 0.6 ATR (or 1% of price) merge into one level
    clusterMinPct: 0.01,
    proximityAtr: 1.2, // within 1.2 ATR of a level = "at support" / "near resistance"
    breakoutAtr: 0.3, //  a close 0.3 ATR beyond a level (vs 5 sessions ago) = breakout/breakdown
    rangeSessions: 15, // consolidation window
    consolidationRatio: 0.65, // 15-day range ≤ 65% of its usual 15-day range = consolidating
    trendlineLookback: 150,
    trendlineMinSpan: 15,
  },
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// -----------------------------------------------------------------------------
// Types: what the rulebook receives and returns
// -----------------------------------------------------------------------------

export type Action = "BUY" | "HOLD" | "TRIM" | "SELL" | "WATCH" | "AVOID";
export type Metric = "pe" | "pb";
export type Verdict = "deep-value" | "undervalued" | "fair" | "overvalued" | "extreme";

export type RuleInput = {
  holding: boolean;
  isFund: boolean; // ETFs / funds get no valuation call
  currencyMismatch: boolean; // accounts reported in a different currency than the share price (ADRs, BDRs, CDRs)
  avgPrice?: number;
  currency: string;
  price: number;
  sector: string | null; // Yahoo sector
  industry: string | null;
  pe: { current: number | null; median: number | null; weeks: number };
  pb: { current: number | null; median: number | null; weeks: number };
  peers: { pe: number[]; pb: number[] }; // current multiples of the OTHER tracked stocks in the same sector
  epsGrowthYoY: number | null; // last fiscal year vs the one before
  epsCagr: number | null; // compound growth across available years
  lastSurprisePct: number | null; // last quarter EPS vs estimate, in %
  tech: Technicals | null;
};

export type Valuation = {
  metric: Metric;
  label: "P/E" | "P/B";
  current: number;
  ownMedian: number | null;
  peerMedian: number | null;
  vsOwn: number | null;
  vsPeers: number | null;
  gap: number; // combined, after PEG nudge
  verdict: Verdict;
  conflict: boolean; // own history and peers disagree → treated as fair
  fairValue: number; // price at which the stock would trade at its fair multiple
  buyBelow: number; // price at which it becomes "undervalued"
  trimAbove: number; // price at which it becomes "overvalued"
};

export type Call = {
  action: Action;
  label: string; // what the stamp says, e.g. "BUY MORE"
  actionable: boolean; // false = no action needed
  headline: string;
  reasons: string[];
  timing: string | null;
  valuation: Valuation | null;
  heldBack: string | null; // why a stock that looks cheap is NOT a buy (value trap, earnings spike, mixed evidence)
  plan: { entry?: string; fairValue?: number; upsidePct?: number } | null;
};

// -----------------------------------------------------------------------------
// 1. PICK THE YARDSTICK
// -----------------------------------------------------------------------------

export function chooseMetric(i: RuleInput): Metric | null {
  const isLender =
    !!i.sector && RULES.metric.priceToBookSectors.includes(i.sector) && !RULES.metric.priceToEarningsIndustries.includes(i.industry ?? "");
  const preferred: Metric = isLender ? "pb" : "pe";
  const usable = (m: Metric) => (i[m].current ?? 0) > 0 && (m === "pb" || i.pe.current! <= RULES.valuation.maxMeaningfulPe);
  if (usable(preferred)) return preferred;
  // A lender with no book value data can fall back to P/E. A non-lender without a
  // meaningful P/E gets no call: P/B says little about a software or consumer business.
  return isLender && usable("pe") ? "pe" : null;
}

// -----------------------------------------------------------------------------
// 2. MEASURE THE VALUATION GAP
// -----------------------------------------------------------------------------

export function measureValuation(i: RuleInput, metric: Metric, notes: string[]): Valuation | null {
  const V = RULES.valuation;
  const m = i[metric];
  const label = metric === "pe" ? "P/E" : "P/B";
  const current = m.current!;
  const fmt = (x: number) => x.toFixed(metric === "pe" ? 1 : 2);

  let ownMedian = m.median && m.weeks >= V.minHistoryWeeks ? m.median : null;
  const peerList = i.peers[metric].filter((x) => metric === "pb" || x <= V.maxMeaningfulPe);
  const peerMedian = peerList.length >= V.minPeers ? median(peerList) : null;

  // Guard: a huge gap to its own past means the past is a different business.
  if (ownMedian && Math.abs(current / ownMedian - 1) > V.maxOwnHistoryDeviation) {
    notes.push(`Own ${label} history (median ${fmt(ownMedian)}) skipped: too different from today to be a fair guide`);
    ownMedian = null;
  }
  const vsOwn = ownMedian ? current / ownMedian - 1 : null;
  const vsPeers = peerMedian ? current / peerMedian - 1 : null;

  // Blend into one "fair multiple" using the weights (re-balanced if a side is missing).
  const parts: { w: number; fair: number }[] = [];
  if (ownMedian) parts.push({ w: V.weights.ownHistory, fair: ownMedian });
  if (peerMedian) parts.push({ w: V.weights.peers, fair: peerMedian });
  if (!parts.length) return null;
  // Guard: own history and peers disagree → mixed evidence, treat as fair.
  const conflict =
    vsOwn != null && vsPeers != null && ((vsOwn < -V.conflictBand && vsPeers > V.conflictBand) || (vsOwn > V.conflictBand && vsPeers < -V.conflictBand));
  const wSum = parts.reduce((s, p) => s + p.w, 0);
  const fairMultiple = parts.reduce((s, p) => s + p.fair * p.w, 0) / wSum;
  const rawGap = current / fairMultiple - 1;

  if (vsOwn != null) notes.push(`${label} ${fmt(current)} vs its own ${Math.round(m.weeks / 52)}-yr median ${fmt(ownMedian!)} (${fmtPct(vsOwn, 0, true)})`);
  if (vsPeers != null) notes.push(`vs sector peers' median ${fmt(peerMedian!)} (${fmtPct(vsPeers, 0, true)})`);

  // PEG nudge (P/E only): fast growers deserve a premium, slow growers a discount.
  let gap = rawGap;
  if (metric === "pe" && i.epsCagr != null && i.epsCagr > 0 && i.epsCagr <= V.peg.maxGrowth) {
    const peg = current / (i.epsCagr * 100);
    if (peg <= V.peg.cheapBelow) {
      gap -= V.peg.nudge;
      notes.push(`PEG ${peg.toFixed(2)}: growth (${fmtPct(i.epsCagr, 0)}/yr) more than justifies the multiple`);
    } else if (peg >= V.peg.expensiveAbove) {
      gap += V.peg.nudge;
      notes.push(`PEG ${peg.toFixed(2)}: the multiple runs well ahead of growth (${fmtPct(i.epsCagr, 0)}/yr)`);
    }
  }

  if (conflict) notes.push(`Mixed evidence: own history and peers point opposite ways, so no call`);
  const verdict: Verdict = conflict
    ? "fair"
    : gap <= V.deepValue ? "deep-value" : gap <= V.undervalued ? "undervalued" : gap >= V.extreme ? "extreme" : gap >= V.overvalued ? "overvalued" : "fair";

  // Price levels implied by the fair multiple.
  const fairValue = i.price / (1 + rawGap);
  return {
    metric,
    label,
    current,
    ownMedian,
    peerMedian,
    vsOwn,
    vsPeers,
    gap,
    verdict,
    conflict,
    fairValue,
    buyBelow: fairValue * (1 + V.undervalued),
    trimAbove: fairValue * (1 + V.overvalued),
  };
}

// -----------------------------------------------------------------------------
// 3. EARNINGS QUALITY (value-trap guard)
// -----------------------------------------------------------------------------

export function checkQuality(i: RuleInput, notes: string[]) {
  const g = i.epsGrowthYoY;
  if (g != null) notes.push(`EPS ${g >= 0 ? "grew" : "fell"} ${fmtPct(Math.abs(g), 0)} last fiscal year`);
  if (i.lastSurprisePct != null && Math.abs(i.lastSurprisePct) >= 5)
    notes.push(`Last quarter ${i.lastSurprisePct > 0 ? "beat" : "missed"} EPS estimates by ${Math.abs(i.lastSurprisePct).toFixed(0)}%`);
  const earningsSpike = g != null && g >= RULES.quality.cyclicalPeakEpsJump;
  if (earningsSpike) notes.push(`EPS jumped ${fmtPct(g!, 0)} in a year: a low multiple may just be peak earnings`);
  return {
    valueTrap: g != null && g <= RULES.quality.valueTrapEpsDrop,
    deteriorating: g != null && g <= RULES.quality.sellOnEpsDrop,
    earningsSpike,
  };
}

// -----------------------------------------------------------------------------
// 4. DECIDE THE ACTION
// -----------------------------------------------------------------------------

export function decide(i: RuleInput, v: Valuation, q: { valueTrap: boolean; deteriorating: boolean; earningsSpike: boolean }): Action {
  // "Cheap" only counts when earnings are neither collapsing nor freshly spiked (cyclical peak).
  const doubtful = q.valueTrap || (q.earningsSpike && v.metric === "pe");
  const cheap = v.verdict === "deep-value" || v.verdict === "undervalued";
  const pricey = v.verdict === "overvalued" || v.verdict === "extreme";

  if (i.holding) {
    if (v.verdict === "extreme") return "SELL";
    if (pricey) return q.deteriorating ? "SELL" : "TRIM";
    if (cheap) return doubtful ? "HOLD" : "BUY"; // shown as "BUY MORE"
    return "HOLD";
  }
  if (cheap) return doubtful ? "WATCH" : "BUY";
  if (pricey) return "AVOID";
  return "WATCH";
}

// -----------------------------------------------------------------------------
// 5. TIMING ADVICE (technicals; never changes the action)
// -----------------------------------------------------------------------------

export function timingAdvice(action: Action, t: Technicals | null, $: (n: number | null | undefined) => string): string | null {
  if (!t) return null;
  const T = RULES.timing;
  const S = t.support?.price,
    R = t.resistance?.price;
  const nearS = S != null && (t.price - S) / t.price <= T.nearLevelPct;
  const nearR = R != null && (R - t.price) / t.price <= T.nearLevelPct;

  if (action === "BUY") {
    if (t.zone === "breakdown") return `Just broke ${$(t.brokenLevel)} support. Let it settle and buy in 2–3 tranches.`;
    if (nearS && nearR) return `Boxed in a tight ${$(S)}–${$(R)} range: buy near the lower end, ${$(S)}.`;
    if (nearS) return `Sitting on ${$(S)} support: a good spot to start buying.`;
    if (nearR) return `Pressing against ${$(R)} resistance: buy part now, the rest on a dip toward ${$(S)}.`;
    if (t.trend === "down") return `Still in a downtrend: accumulate in tranches rather than all at once.`;
    return S ? `Better entry nearer ${$(S)} support; otherwise buy in tranches.` : null;
  }
  if (action === "TRIM" || action === "SELL") {
    if (nearS && nearR) return `Boxed in a tight ${$(S)}–${$(R)} range: trim near the upper end, ${$(R)}.`;
    if (nearR || t.zone === "at-highs") return `Trading near ${R ? `${$(R)} resistance` : "its highs"}: a good moment to sell into strength.`;
    if (t.zone === "breakdown") return `Already breaking down below ${$(t.brokenLevel)}: don't wait for a bounce.`;
    return null;
  }
  return null;
}

// -----------------------------------------------------------------------------
// 6. PUT IT TOGETHER
// -----------------------------------------------------------------------------

const LABEL: Record<Action, (holding: boolean) => string> = {
  BUY: (h) => (h ? "BUY MORE" : "BUY"),
  HOLD: () => "HOLD",
  TRIM: () => "TRIM",
  SELL: () => "SELL",
  WATCH: () => "NO ACTION",
  AVOID: () => "EXPENSIVE",
};

export const ACTIONABLE: Action[] = ["BUY", "TRIM", "SELL"];

export function makeCall(i: RuleInput): Call {
  const $ = (n: number | null | undefined) => fmtPrice(n ?? null, i.currency);
  const notes: string[] = [];
  const noCall = (why: string): Call => ({
    action: i.holding ? "HOLD" : "WATCH",
    label: i.holding ? "HOLD" : "NO ACTION",
    actionable: false,
    headline: why,
    reasons: notes,
    timing: null,
    valuation: null,
    heldBack: null,
    plan: null,
  });

  if (i.isFund) return noCall("ETF / fund: no valuation call. See the Technical Desk for levels.");
  // Depositary receipts (e.g. GOOG.TO, TSMC34.SA): price and accounts are in different currencies and
  // Yahoo's multiples for them are unreliable. Value the primary listing instead.
  if (i.currencyMismatch)
    return noCall("Depositary receipt (price and accounts in different currencies): multiples unreliable. Track the primary listing for a value call.");

  // 1. yardstick
  const metric = chooseMetric(i);
  if (!metric) return noCall("No meaningful P/E or P/B (losses, depressed earnings or missing data). No call.");

  // 2. valuation gap
  const v = measureValuation(i, metric, notes);
  if (!v) return noCall("Not enough valuation history or peers to judge value yet. No call.");

  // 3. quality
  const q = checkQuality(i, notes);

  // 4. action
  const action = decide(i, v, q);

  // 5. timing
  const timing = timingAdvice(action, i.tech, $);

  // 6. plan & words
  const upside = v.fairValue / i.price - 1;
  const g = fmtPct(Math.abs(v.gap), 0);
  let headline: string;
  switch (action) {
    case "BUY":
      headline = `${v.verdict === "deep-value" ? "Deep value" : "Undervalued"}: ${v.label} is ${g} below fair. ${
        i.holding ? "Add to your position" : "Worth buying"
      }; fair value ≈ ${$(v.fairValue)} (${fmtPct(upside, 0, true)}).`;
      break;
    case "TRIM":
      headline = `Overvalued: ${v.label} is ${g} above fair. Book partial profits; fair value ≈ ${$(v.fairValue)}.`;
      break;
    case "SELL":
      headline = q.deteriorating
        ? `Overvalued while earnings shrink. Consider exiting; fair value ≈ ${$(v.fairValue)}.`
        : `Extremely overvalued: ${v.label} is ${g} above fair. Consider exiting most of it.`;
      break;
    case "AVOID":
      headline = `Expensive: ${v.label} is ${g} above fair. Would buy below ${$(v.buyBelow)}.`;
      break;
    case "HOLD":
      headline =
        v.gap < 0 && (q.valueTrap || q.earningsSpike) && v.verdict !== "fair"
          ? q.valueTrap
            ? `Looks cheap, but earnings are falling (possible value trap). Hold; don't add yet.`
            : `Looks cheap, but only because earnings just spiked (possible cyclical peak). Hold.`
          : `Fairly valued. Hold. Add below ${$(v.buyBelow)}, trim above ${$(v.trimAbove)}.`;
      break;
    default:
      headline =
        v.gap < 0 && (q.valueTrap || q.earningsSpike) && v.verdict !== "fair"
          ? q.valueTrap
            ? `Looks cheap, but earnings are falling (possible value trap). Watching.`
            : `Looks cheap, but only because earnings just spiked (possible cyclical peak). Watching.`
          : `Fairly valued. No action; would buy below ${$(v.buyBelow)}.`;
  }

  if (i.holding && i.avgPrice) {
    const pnl = i.price / i.avgPrice - 1;
    notes.push(`You're ${pnl >= 0 ? "up" : "down"} ${fmtPct(Math.abs(pnl), 0)} from your average ${$(i.avgPrice)}`);
  }

  let plan: Call["plan"] = null;
  if (action === "BUY") {
    const S = i.tech?.support?.price;
    const useSupport = S != null && i.tech && (i.price - S) / i.price <= RULES.timing.maxEntryDistancePct;
    plan = {
      entry: useSupport ? `${$(S)} – ${$(S! + RULES.timing.entryZoneAtr * i.tech!.atr)}` : `around ${$(i.price)}`,
      fairValue: v.fairValue,
      upsidePct: upside,
    };
  } else if (action === "TRIM" || action === "SELL") {
    plan = { fairValue: v.fairValue, upsidePct: upside };
  }

  const looksCheap = v.gap <= RULES.valuation.undervalued;
  const heldBack =
    action === "BUY"
      ? null
      : v.conflict
        ? v.vsOwn! < 0
          ? `Mixed: cheaper than its own history (${fmtPct(v.vsOwn, 0, true)}) but dearer than peers (${fmtPct(v.vsPeers, 0, true)})`
          : `Mixed: dearer than its own history (${fmtPct(v.vsOwn, 0, true)}) but cheaper than peers (${fmtPct(v.vsPeers, 0, true)})`
        : looksCheap && q.valueTrap
          ? "Held back: earnings falling (value-trap risk)"
          : looksCheap && q.earningsSpike && v.metric === "pe"
            ? "Held back: earnings just spiked (cyclical-peak risk)"
            : null;

  return {
    action,
    label: LABEL[action](i.holding),
    actionable: ACTIONABLE.includes(action),
    headline,
    reasons: notes,
    timing,
    valuation: v,
    heldBack,
    plan,
  };
}

/** Display order: actions first. */
export const ACTION_RANK: Record<Action, number> = { SELL: 0, BUY: 1, TRIM: 2, AVOID: 3, HOLD: 4, WATCH: 5 };
