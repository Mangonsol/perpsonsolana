// Typed data layer. Every figure the UI shows comes from here, so a real feed can replace
// the sample numbers one export at a time without touching components.
//
// Units: money is USD millions, fees and costs are basis points, changes are percent,
// funding is percent per hour.
//
// Provenance (from the design handoff, Dec 5 2026):
//   real   — venue 24h volume, venue OI, taker fees, network totals.
//   sample — per-market splits, prices, 24h changes, funding, venue 7d changes,
//            daily series, all-in costs.
// Keep the "Sample data" labels in the UI until each sample export is fed for real.

export type VenueId = "gmtrade" | "jupiter" | "phoenix" | "imperial" | "fermi";
export type VenueType = "Onchain" | "Hybrid";
export type AssetClass = "Crypto" | "Equities" | "Commodities" | "FX";
export type Scope = "onchain" | "all";
export type Provenance = "real" | "sample";

export type Freshness = { kind: "live"; agoSec: number } | { kind: "daily" };

export interface Market {
  sym: string;
  cls: AssetClass;
  price: number;
  priceDp: number;
  usd: boolean;
  chg24h: number;
  /** CoinGecko coin id, when a venue maps the market to one (used for price history). */
  cgId?: string;
  /** Reference funding rate, % per hour; null when no venue publishes one. */
  funding1h: number | null;
}

/** A backend cross-check of one of our figures against an outside reference. */
export interface HealthCheck {
  metric: "oi";
  ours: number | null; // USD millions
  ref: number | null; // USD millions
  diffPct: number | null;
  ok: boolean;
  refSource: string;
  agoSec: number;
}

export interface Venue {
  id: VenueId;
  name: string;
  type: VenueType;
  vol24h: number;
  oi: number | null;
  /** Long / short open interest, $M, for pool venues that report it. Order books match every
   * long with a short, so they have no split. */
  oiLong?: number | null;
  oiShort?: number | null;
  /** Taker fee in bps; a range when the venue tiers it. */
  takerFee: { lo: number; hi: number } | null;
  chg7d: number | null;
  fresh: Freshness;
  programId: string | null;
  tradeUrl: string | null;
  source: string;
  feeSource: string;
  /** Cross-checks from the backend's health collection (none until the feed connects). */
  checks?: HealthCheck[];
}

export interface VenueMarket {
  venueId: VenueId;
  sym: string;
  vol24h: number;
  /** % per hour; null when the venue doesn't publish funding for this market. */
  funding1h: number | null;
  oi: number | null;
  /** Taker fee + est. spread and impact on a $100k market order. */
  allInCostBps: number | null;
}

export interface DayPoint {
  date: string; // YYYY-MM-DD, UTC
  volume: number | null;
  oi: number | null;
}

export let DATA_AS_OF = "2026-12-05";

export type ProvenanceKey = "venueTotals" | "networkTotals" | "markets" | "venueMarkets" | "venue7d" | "daily" | "allInCost" | "phoenixProgramId";
export const PROVENANCE: Record<ProvenanceKey, Provenance> = {
  venueTotals: "real",
  networkTotals: "real",
  markets: "sample",
  venueMarkets: "sample",
  venue7d: "sample",
  daily: "sample",
  allInCost: "sample",
  phoenixProgramId: "real",
};
/** " · Sample data" while a figure is still sample, "" once its feed is real. */
export const sampleTag = (k: ProvenanceKey, text = " · Sample data") => (PROVENANCE[k] === "sample" ? text : "");

// ── Markets (sample) ──────────────────────────────────────────────────────────
export let MARKETS: Record<string, Market> = {
  BTC: { sym: "BTC", cls: "Crypto", price: 97412.5, priceDp: 2, usd: true, chg24h: 2.4, funding1h: 0.0012 },
  SOL: { sym: "SOL", cls: "Crypto", price: 238.41, priceDp: 2, usd: true, chg24h: 5.8, funding1h: 0.0031 },
  ETH: { sym: "ETH", cls: "Crypto", price: 3912.08, priceDp: 2, usd: true, chg24h: 1.1, funding1h: 0.0008 },
  XAU: { sym: "XAU", cls: "Commodities", price: 2684.2, priceDp: 2, usd: true, chg24h: 0.4, funding1h: 0.0004 },
  HYPE: { sym: "HYPE", cls: "Crypto", price: 31.27, priceDp: 2, usd: true, chg24h: -6.2, funding1h: -0.0042 },
  ZEC: { sym: "ZEC", cls: "Crypto", price: 58.9, priceDp: 2, usd: true, chg24h: 9.1, funding1h: 0.0065 },
  EURUSD: { sym: "EURUSD", cls: "FX", price: 1.0542, priceDp: 4, usd: false, chg24h: -0.2, funding1h: -0.0002 },
  NVDA: { sym: "NVDA", cls: "Equities", price: 142.35, priceDp: 2, usd: true, chg24h: -1.8, funding1h: 0.001 },
  DOGE: { sym: "DOGE", cls: "Crypto", price: 0.4123, priceDp: 4, usd: true, chg24h: -3.4, funding1h: -0.0021 },
  MSTR: { sym: "MSTR", cls: "Equities", price: 412.6, priceDp: 2, usd: true, chg24h: 3.9, funding1h: 0.0018 },
  LINK: { sym: "LINK", cls: "Crypto", price: 24.86, priceDp: 2, usd: true, chg24h: -0.9, funding1h: -0.0006 },
  USDJPY: { sym: "USDJPY", cls: "FX", price: 151.42, priceDp: 2, usd: false, chg24h: 0.3, funding1h: 0.0001 },
};

// ── Venues (24h volume, OI and fees are real; 7d change is sample) ────────────
// Velocity is intentionally absent: it was removed from the site.
export let VENUES: Venue[] = [
  { id: "gmtrade", name: "GM Trade", type: "Onchain", vol24h: 690.7, oi: 145.4, takerFee: { lo: 4, hi: 6 }, chg7d: 14.2, fresh: { kind: "live", agoSec: 40 },
    programId: "Gmso1uvJnLbawvw7yezdfCDcPydwW2s2iqG3w6MDucLo", tradeUrl: "https://gmtrade.xyz", source: "Onchain program accounts", feeSource: "Fee schedule, checked daily" },
  { id: "jupiter", name: "Jupiter", type: "Onchain", vol24h: 457.1, oi: 32.1, takerFee: { lo: 6, hi: 6 }, chg7d: 9.8, fresh: { kind: "live", agoSec: 40 },
    programId: "PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu", tradeUrl: "https://jup.ag/perps", source: "Onchain program accounts", feeSource: "Fee schedule, checked daily" },
  { id: "phoenix", name: "Phoenix", type: "Onchain", vol24h: 100.5, oi: 45.5, takerFee: { lo: 3.5, hi: 3.5 }, chg7d: 21.3, fresh: { kind: "live", agoSec: 60 },
    // Owner of Phoenix's market and global-config accounts (checked onchain, Dec 8 2026).
    programId: "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih", tradeUrl: null, source: "Onchain program accounts", feeSource: "Fee schedule, checked daily" },
  { id: "imperial", name: "Imperial", type: "Hybrid", vol24h: 20.6, oi: null, takerFee: { lo: 1, hi: 1 }, chg7d: -4.1, fresh: { kind: "live", agoSec: 300 },
    programId: "ARmavNtb6xs7SpH3geahw434fwTrVw5BSvJf36CAbWKB", tradeUrl: null, source: "Own fills only (onchain settlement)", feeSource: "Fee schedule, checked daily" },
  { id: "fermi", name: "Fermi", type: "Onchain", vol24h: 0.51, oi: null, takerFee: null, chg7d: null, fresh: { kind: "daily" },
    programId: "FRMiX94PWHbndvySq8xyRx185GvPeggUeKaLmZgVdd4", tradeUrl: null, source: "Venue fills API", feeSource: "Not published" },
];

export let VENUE_BY_ID = Object.fromEntries(VENUES.map((v) => [v.id, v])) as Record<VenueId, Venue>;

// ── Per-venue markets (sample) ────────────────────────────────────────────────
// 24h volume per market. Each venue's markets add up to its real 24h volume.
const VENUE_MARKET_VOL: Record<VenueId, Record<string, number>> = {
  gmtrade: { BTC: 240, SOL: 165, ETH: 98, XAU: 52, HYPE: 38, ZEC: 26, EURUSD: 22, NVDA: 18, DOGE: 14, MSTR: 9, LINK: 6, USDJPY: 2.7 },
  jupiter: { SOL: 190, BTC: 140, ETH: 85, DOGE: 18, LINK: 12, HYPE: 12.1 },
  phoenix: { SOL: 52, BTC: 24, ETH: 12, ZEC: 6.5, HYPE: 6 },
  imperial: { NVDA: 6.2, XAU: 5.1, MSTR: 4.0, EURUSD: 3.1, USDJPY: 2.2 },
  fermi: {},
};
const FUNDING_FACTOR: Record<VenueId, number> = { gmtrade: 1, jupiter: 1.3, phoenix: 0.8, imperial: 0.6, fermi: 1 };
const MARKET_OI: Partial<Record<VenueId, Record<string, number>>> = {
  gmtrade: { BTC: 58.2 },
  jupiter: { BTC: 14.9 },
  phoenix: { SOL: 22.1, BTC: 12.4, ETH: 6.3, ZEC: 2.5, HYPE: 2.2 },
};
const ALL_IN_COST: Partial<Record<VenueId, Record<string, number>>> = {
  gmtrade: { BTC: 6.1 },
  jupiter: { BTC: 7.8 },
  phoenix: { BTC: 4.6 },
};

export let VENUE_MARKETS: VenueMarket[] = VENUES.flatMap((v) =>
  Object.entries(VENUE_MARKET_VOL[v.id])
    .map(([sym, vol]) => ({
      venueId: v.id,
      sym,
      vol24h: vol,
      funding1h: Math.round((MARKETS[sym].funding1h ?? 0) * FUNDING_FACTOR[v.id] * 1e4) / 1e4,
      oi: MARKET_OI[v.id]?.[sym] ?? null,
      allInCostBps: ALL_IN_COST[v.id]?.[sym] ?? null,
    }))
    .sort((a, b) => b.vol24h - a.vol24h),
);

// ── Network totals (real) ─────────────────────────────────────────────────────
// Totals include volume from markets not attributed to a listed venue ("Other").
export let NETWORK_TOTALS: { vol24h: number; oi: number; vol30d: number | null } = { vol24h: 1530, oi: 223.4, vol30d: 24080 };
/** Venues whose daily history is missing days in the window, so NETWORK_DAILY leaves them out. */
export let NETWORK_DAILY_EXCLUDES: VenueId[] = [];

// ── Daily series (sample shape; the network series sums to the real 30d total) ─
const NETWORK_DAILY_VOL = [742, 801, 768, 815, 790, 756, 812, 834, 771, 745, 798, 826, 760, 739, 781, 734, 752, 790, 805, 771, 768, 802, 772, 748, 781, 812, 739, 756, 782, 1530];

function dayStr(i: number): string {
  const end = Date.UTC(2026, 11, 5);
  return new Date(end - (NETWORK_DAILY_VOL.length - 1 - i) * 86400000).toISOString().slice(0, 10);
}

export let NETWORK_DAILY: { date: string; volume: number }[] = NETWORK_DAILY_VOL.map((v, i) => ({ date: dayStr(i), volume: v }));

function seeded(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

/** Daily volume and OI per venue (sample). The last day equals the venue's real 24h volume. */
export let VENUE_DAILY: Record<VenueId, DayPoint[]> = (() => {
  const rnd = seeded(7);
  const out = {} as Record<VenueId, DayPoint[]>;
  for (const v of VENUES) {
    const share = v.vol24h / NETWORK_TOTALS.vol24h;
    out[v.id] = NETWORK_DAILY_VOL.map((s, i) => {
      let vol = s * share * (0.82 + rnd() * 0.36);
      if (v.id === "phoenix" && i === 12) vol *= 2.4;
      const oi = v.oi == null ? null : v.oi * (0.9 + (i / 29) * 0.1) * (0.96 + rnd() * 0.08);
      return { date: dayStr(i), volume: vol, oi };
    });
    out[v.id][out[v.id].length - 1] = { date: dayStr(NETWORK_DAILY_VOL.length - 1), volume: v.vol24h, oi: v.oi };
  }
  return out;
})();

/** 24h price path for the detail sparkline (sample, deterministic per symbol). */
export function samplePriceSeries(sym: string): number[] {
  let seed = 0;
  for (let k = 0; k < sym.length; k++) seed = seed * 31 + sym.charCodeAt(k);
  const rnd = seeded((seed % 2147483646) + 1);
  const chg = MARKETS[sym]?.chg24h ?? 0;
  const pts: number[] = [];
  let p = 100;
  for (let j = 0; j < 48; j++) { p += (rnd() - 0.5) * 1.6 + (chg / 48) * 1.2; pts.push(p); }
  return pts;
}

// ── Scoped selectors: the header's Onchain / All venues filter goes through these ─
export const inScope = (v: Venue, scope: Scope) => scope === "all" || v.type === "Onchain";
export const scopedVenues = (scope: Scope) => VENUES.filter((v) => inScope(v, scope));
export const scopedVenueMarkets = (scope: Scope) => VENUE_MARKETS.filter((m) => inScope(VENUE_BY_ID[m.venueId], scope));

const excluded = (scope: Scope) => VENUES.filter((v) => !inScope(v, scope));

export function scopedTotals(scope: Scope) {
  const out = excluded(scope);
  const byDate = (id: VenueId) => new Map(VENUE_DAILY[id].map((p) => [p.date, p.volume ?? 0]));
  const outDaily = out.filter((v) => !NETWORK_DAILY_EXCLUDES.includes(v.id)).map((v) => byDate(v.id));
  const daily = NETWORK_DAILY.map((d) => ({ date: d.date, volume: d.volume - outDaily.reduce((a, m) => a + (m.get(d.date) ?? 0), 0) }));
  // 30d volume and week-over-week change only when every in-scope venue has full history.
  const complete = !NETWORK_DAILY_EXCLUDES.some((id) => inScope(VENUE_BY_ID[id], scope));
  const vol30d = daily.reduce((a, d) => a + d.volume, 0);
  const last7 = daily.slice(-7).reduce((a, d) => a + d.volume, 0);
  const prev7 = daily.slice(-14, -7).reduce((a, d) => a + d.volume, 0);
  return {
    vol24h: NETWORK_TOTALS.vol24h - out.reduce((a, v) => a + v.vol24h, 0),
    oi: NETWORK_TOTALS.oi - out.reduce((a, v) => a + (v.oi ?? 0), 0),
    vol30d: !complete ? null : scope === "all" && NETWORK_TOTALS.vol30d != null ? NETWORK_TOTALS.vol30d : vol30d,
    weekChange: complete && prev7 && daily.length >= 14 ? (last7 / prev7 - 1) * 100 : null,
    daily,
    /** In-scope venues the daily series leaves out (history not captured yet). */
    dailyExcludes: NETWORK_DAILY_EXCLUDES.filter((id) => inScope(VENUE_BY_ID[id], scope)).map((id) => VENUE_BY_ID[id].name),
  };
}

/** 24h volume by asset class ($M). Each venue's total is split by its own markets' class mix,
 * so the parts add up to the headline. */
export function scopedClassVolume(scope: Scope): { cls: AssetClass; vol: number; top: string | null }[] {
  const out = new Map<AssetClass, number>();
  const per = new Map<AssetClass, Map<string, number>>();
  for (const v of scopedVenues(scope)) {
    const ms = VENUE_MARKETS.filter((m) => m.venueId === v.id && MARKETS[m.sym]);
    const sum = ms.reduce((a, m) => a + m.vol24h, 0);
    if (!sum) continue;
    for (const m of ms) {
      const c = MARKETS[m.sym].cls, x = (m.vol24h / sum) * v.vol24h;
      out.set(c, (out.get(c) ?? 0) + x);
      const pv = per.get(c) ?? new Map<string, number>(); pv.set(v.name, (pv.get(v.name) ?? 0) + x); per.set(c, pv);
    }
  }
  return ASSET_CLASSES.map((cls) => {
    const vol = out.get(cls) ?? 0;
    const lead = [...(per.get(cls) ?? new Map()).entries()].sort((a, b) => b[1] - a[1])[0];
    return { cls, vol, top: lead && lead[1] / vol > 0.5 ? lead[0] : null };
  }).filter((x) => x.vol > 0);
}

export interface ShareSlice { id: VenueId | "other"; name: string; pct: number }

/** 24h volume share by venue, venues under 0.1% folded into one slice, plus unattributed "Other". */
export function scopedShare(scope: Scope): ShareSlice[] {
  const total = scopedTotals(scope).vol24h;
  const venues = scopedVenues(scope);
  const big = venues.filter((v) => v.vol24h / total >= 0.001);
  const tiny = venues.filter((v) => v.vol24h / total < 0.001);
  const slices: ShareSlice[] = big.map((v) => ({ id: v.id, name: v.name, pct: (v.vol24h / total) * 100 }));
  if (tiny.length) slices.push({ id: tiny[0].id, name: tiny.map((v) => v.name).join(" + "), pct: (tiny.reduce((a, v) => a + v.vol24h, 0) / total) * 100 });
  const attributed = venues.reduce((a, v) => a + v.vol24h, 0);
  const other = ((total - attributed) / total) * 100;
  if (other >= 0.05) slices.push({ id: "other", name: "Other", pct: other });
  return slices;
}

export const ASSET_CLASSES: AssetClass[] = ["Crypto", "Equities", "Commodities", "FX"];

/** Freshness of the network totals and per-market feeds (sample until feeds connect). */
export let FRESH: Record<"totals" | "price" | "funding", Freshness> = {
  totals: { kind: "live", agoSec: 40 },
  price: { kind: "live", agoSec: 40 },
  funding: { kind: "live", agoSec: 3600 },
};

// ── Live install ──────────────────────────────────────────────────────────────
// lib/live.ts builds a snapshot from the stored feeds; install() swaps it in and bumps
// a version so the app re-renders. Any field left out keeps its current (sample) value.
export interface Snapshot {
  asOf?: string;
  markets?: Record<string, Market>;
  venues?: Venue[];
  venueMarkets?: VenueMarket[];
  totals?: typeof NETWORK_TOTALS;
  daily?: { network: typeof NETWORK_DAILY; venues: typeof VENUE_DAILY; excludes: VenueId[] };
  fresh?: typeof FRESH;
  provenance?: Partial<typeof PROVENANCE>;
}

let version = 0;
const listeners = new Set<() => void>();
export const subscribeData = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const getDataVersion = () => version;

export function install(s: Snapshot) {
  if (s.asOf) DATA_AS_OF = s.asOf;
  if (s.markets) MARKETS = s.markets;
  if (s.venues) { VENUES = s.venues; VENUE_BY_ID = Object.fromEntries(VENUES.map((v) => [v.id, v])) as Record<VenueId, Venue>; }
  if (s.venueMarkets) VENUE_MARKETS = s.venueMarkets;
  if (s.totals) NETWORK_TOTALS = s.totals;
  if (s.daily) { NETWORK_DAILY = s.daily.network; VENUE_DAILY = s.daily.venues; NETWORK_DAILY_EXCLUDES = s.daily.excludes; }
  if (s.fresh) FRESH = s.fresh;
  if (s.provenance) Object.assign(PROVENANCE, s.provenance);
  version++;
  for (const f of listeners) f();
}
