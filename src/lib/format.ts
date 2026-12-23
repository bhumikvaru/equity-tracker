const SYMBOLS: Record<string, string> = { USD: "$", INR: "₹", EUR: "€", GBP: "£", JPY: "¥", GBp: "p", CAD: "C$", BRL: "R$", TWD: "NT$", HKD: "HK$" };

export function fmtPrice(n: number | null | undefined, currency = "USD") {
  if (n == null || !Number.isFinite(n)) return "—";
  const sym = SYMBOLS[currency] ?? "";
  const digits = n >= 1000 ? 0 : n >= 100 ? 1 : 2;
  const locale = currency === "INR" ? "en-IN" : "en-US";
  return `${sym}${n.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function fmtPct(n: number | null | undefined, digits = 1, signed = false) {
  if (n == null || !Number.isFinite(n)) return "—";
  const s = (n * 100).toFixed(digits);
  return `${signed && n > 0 ? "+" : ""}${s}%`;
}

export function fmtBig(n: number | null | undefined, currency = "USD") {
  if (n == null) return "—";
  const sym = SYMBOLS[currency] ?? "";
  if (currency === "INR") {
    if (n >= 1e7) return `${sym}${(n / 1e7).toLocaleString("en-IN", { maximumFractionDigits: 0 })} Cr`;
    return `${sym}${n.toLocaleString("en-IN")}`;
  }
  if (n >= 1e12) return `${sym}${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `${sym}${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${sym}${(n / 1e6).toFixed(1)}M`;
  return `${sym}${n.toLocaleString()}`;
}

export function fmtDate(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-GB", opts);
}

export function timeAgo(iso: string, now = Date.now()) {
  const m = Math.round((now - +new Date(iso)) / 60000);
  if (m < 60) return `${Math.max(m, 1)}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return `${d}d ago`;
}

export const symbolHref = (s: string) => `/stock/${encodeURIComponent(s)}`;
