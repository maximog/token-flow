// Formatting helpers — Spanish/Argentina locale, UTC-3 timestamps, explicit missing/dust handling.

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export function shortAddr(addr) {
  if (!addr || typeof addr !== "string") return "—";
  if (addr.length < 12) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function formatCompactUsd(value, { signed = false } = {}) {
  if (!Number.isFinite(value)) return "—";
  const sign = signed ? (value > 0 ? "+" : value < 0 ? "−" : "") : value < 0 ? "−" : "";
  const abs = Math.abs(value);
  if (abs === 0) return `${sign}$0`;
  if (abs < 1_000) return `${sign}$${abs.toFixed(0)}`;
  if (abs < 1_000_000) {
    const k = abs / 1_000;
    return `${sign}$${k >= 100 ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  if (abs < 1_000_000_000) {
    const m = abs / 1_000_000;
    return `${sign}$${m >= 100 ? m.toFixed(1) : m.toFixed(2)}M`;
  }
  return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
}

export function formatExactUsd(value, { signed = false } = {}) {
  if (!Number.isFinite(value)) return "—";
  const sign = signed ? (value > 0 ? "+" : value < 0 ? "−" : "") : value < 0 ? "−" : "";
  return `${sign}$${Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCompactTokens(value, symbol = "", { signed = false } = {}) {
  if (!Number.isFinite(value)) return "—";
  const sign = signed ? (value > 0 ? "+" : value < 0 ? "−" : "") : value < 0 ? "−" : "";
  const abs = Math.abs(value);
  let numStr;
  if (abs < 1_000) numStr = abs.toFixed(abs < 10 ? 2 : 0);
  else if (abs < 1_000_000) numStr = `${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}k`;
  else if (abs < 1_000_000_000) numStr = `${(abs / 1_000_000).toFixed(abs >= 100_000_000 ? 1 : 2)}M`;
  else numStr = `${(abs / 1_000_000_000).toFixed(2)}B`;
  return symbol ? `${sign}${numStr} ${symbol}` : `${sign}${numStr}`;
}

export function formatExactTokens(value, symbol = "") {
  if (!Number.isFinite(value)) return "—";
  const str = value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return symbol ? `${str} ${symbol}` : str;
}

export function formatPct(ratio, digits = 1) {
  if (!Number.isFinite(ratio)) return "—";
  const pct = ratio * 100;
  if (pct > 0 && pct < 0.05) return "<0.1%";
  return `${pct.toFixed(digits)}%`;
}

// Always display timestamps in UTC-3 (Argentina / America/Argentina/Buenos_Aires).
const fmtTimeShort = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const fmtHourOnly = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const fmtDayHour = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  hour12: false,
});

const fmtDayMonth = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  day: "2-digit",
  month: "2-digit",
});

export function formatDexPrice(value, quoteSymbol = "") {
  if (!Number.isFinite(value) || value <= 0) return "—";
  const abs = Math.abs(value);
  const digits = abs >= 100 ? 2 : abs >= 0.01 ? 4 : 6;
  const numStr = value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return quoteSymbol ? `${numStr} ${quoteSymbol}` : numStr;
}

export function formatTimestampArg(unixSec) {
  if (!Number.isFinite(unixSec) || unixSec <= 0) return "—";
  return `${fmtTimeShort.format(new Date(unixSec * 1000))} ART`;
}

export function formatBucketLabelArg(unixSec, spanHours) {
  if (!Number.isFinite(unixSec)) return "";
  const d = new Date(unixSec * 1000);
  if (spanHours <= 24) return fmtHourOnly.format(d);
  return `${fmtDayHour.format(d)}h`;
}

export function formatPriceAxisLabelArg(unixSec, rangeId) {
  if (!Number.isFinite(unixSec)) return "";
  const d = new Date(unixSec * 1000);
  if (rangeId === "6h" || rangeId === "24h") return fmtHourOnly.format(d);
  if (rangeId === "30d" || rangeId === "90d") return fmtDayMonth.format(d);
  return `${fmtDayHour.format(d)}h`;
}

export function formatRelativeTime(unixSec, nowSec = Math.floor(Date.now() / 1000), lang = "es") {
  if (!Number.isFinite(unixSec)) return "—";
  const diff = Math.max(0, nowSec - unixSec);
  if (lang === "en") {
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  }
  if (diff < 60) return `hace ${diff}s`;
  if (diff < 3600) return `hace ${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `hace ${Math.floor(diff / 3600)}h`;
  return `hace ${Math.floor(diff / 86400)}d`;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
