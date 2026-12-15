import type { Freshness, Market } from "./data";

export const DASH = "—";

/** USD millions → "$1.53B" / "$690.7M" / "$0.51M". */
export function fmtM(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return DASH;
  if (v >= 1000) return `$${(v / 1000).toFixed(2)}B`;
  if (v >= 1) return `$${v.toFixed(1)}M`;
  return `$${v.toFixed(2)}M`;
}

/** Split for the big "value + muted unit" displays: "$1.53" + "B". */
export function splitM(v: number | null | undefined): { main: string; unit: string } {
  const s = fmtM(v);
  if (s === DASH) return { main: DASH, unit: "" };
  return { main: s.slice(0, -1), unit: s.slice(-1) };
}

export const signed = (v: number, d: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d)}%`;
/** signed(), or "—" when the value isn't published. */
export const signedOr = (v: number | null | undefined, d: number) => (v == null ? DASH : signed(v, d));
/** "up"/"down" class for a signed value; none when missing. */
export const tone = (v: number | null | undefined) => (v == null ? "" : v >= 0 ? "up" : "down");
export const arrow = (v: number) => `${v >= 0 ? "▲" : "▼"} ${Math.abs(v).toFixed(1)}%`;

export function fmtPrice(m: Market): string {
  const n = m.price.toLocaleString("en-US", { minimumFractionDigits: m.priceDp, maximumFractionDigits: m.priceDp });
  return m.usd ? `$${n}` : n;
}

export function fmtFee(f: { lo: number; hi: number } | null): string {
  if (!f) return DASH;
  return f.lo === f.hi ? `${f.lo} bps` : `${f.lo}–${f.hi} bps`;
}

export function ago(sec: number): string {
  if (sec < 60) return `${Math.round(sec)}s ago`;
  if (sec < 3600) return `${Math.round(sec / 60)}m ago`;
  if (sec < 172800) return `${Math.round(sec / 3600)}h ago`;
  return `${Math.round(sec / 86400)}d ago`;
}

export const freshLabel = (f: Freshness) => (f.kind === "daily" ? "daily" : ago(f.agoSec));

export function pctLabel(p: number): string {
  if (p > 0 && p < 0.1) return "<0.1%";
  return `${p.toFixed(1)}%`;
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function dayLabel(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${MON[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
