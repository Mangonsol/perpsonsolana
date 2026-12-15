// Live feeds → data.ts. Reads the JSON snapshots the data pipeline publishes (live, markets,
// daily, health) plus Phoenix's public WebSocket, converts units (USD → USD millions, fee fraction →
// bps, funding fraction → % per hour, updatedAt → freshness) and installs the result.
// Anything a feed can't supply keeps its sample value and its "Sample data" label.
import { useEffect, useMemo, useRef, useState } from "react";
import { useFeed } from "./feed";
import { MARKETS, VENUES, install, type AssetClass, type DayPoint, type HealthCheck, type Market, type Snapshot, type Venue, type VenueId, type VenueMarket } from "./data";

// Raw documents, as the backend writes them (USD units, fractions).
interface LiveDoc { id: string; vol24h?: number; oi?: number; oiLong?: number; oiShort?: number; takerFee?: number; volSource?: string; oiSource?: string; error?: string; updatedAt: number }
interface MarketDoc { id: string; venueId: string; symbol: string; asset?: string | null; allInCostBps?: number | null; mark?: number; oiUsd?: number; vol24h?: number; funding1h?: number; change24h?: number; assetClass?: string; updatedAt: number }
interface HealthDoc { id: string; venueId: string; metric: string; ours?: number | null; ref?: number | null; diffPct?: number | null; ok?: boolean; refSource?: string; checkedAt: number }
interface DailyDoc { id: string; venueId: string; day: string; volume?: number; oi?: number; updatedAt: number }

// Curated venue metadata (names, programs, fee ranges) captured before any live install.
const BASE: Venue[] = VENUES.map((v) => ({ ...v }));
const BASE_MARKETS: Record<string, Market> = { ...MARKETS };
const IDS = BASE.map((v) => v.id);
const rows = <T,>(d: unknown): T[] => (Array.isArray(d) ? (d as T[]) : []);
const M = (usd: number | undefined | null) => (usd == null || !Number.isFinite(usd) ? null : usd / 1e6);
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

// ---- Phoenix public WebSocket: ~1s market stats straight from the venue ----
interface PhxStat { symbol: string; markPrice: number; prevDayMarkPrice: number; openInterest: number; dayVolumeUsd: number; currentFundingRate: number; timestamp: number }
function usePhoenixLive() {
  const [stats, setStats] = useState<Record<string, PhxStat>>({});
  const [lastMsg, setLastMsg] = useState(0);
  const buf = useRef<Record<string, PhxStat>>({});
  useEffect(() => {
    let ws: WebSocket | null = null, closed = false, retry = 1000;
    let timer: ReturnType<typeof setTimeout>;
    // At most one re-render per second.
    const flush = setInterval(() => {
      if (Object.keys(buf.current).length) { const b = buf.current; buf.current = {}; setStats((s) => ({ ...s, ...b })); setLastMsg(Date.now()); }
    }, 1000);
    const connect = () => {
      ws = new WebSocket("wss://perp-api.phoenix.trade/v1/ws");
      ws.onopen = () => { retry = 1000; ws!.send(JSON.stringify({ type: "subscribe", subscription: { channel: "marketStatsV2" } })); };
      ws.onmessage = (e) => { let m: any; try { m = JSON.parse(e.data); } catch { return; } if (m.channel === "marketStatsV2") for (const s of m.stats ?? []) buf.current[s.symbol] = s; };
      ws.onclose = () => { if (closed) return; timer = setTimeout(connect, retry); retry = Math.min(retry * 2, 30000); };
      ws.onerror = () => ws?.close();
    };
    connect();
    return () => { closed = true; clearTimeout(timer); clearInterval(flush); ws?.close(); };
  }, []);
  return { stats, lastMsg };
}

function useNow(ms: number) {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return n;
}

// ---- Asset class: the venues' own tags, corrected where a venue tags everything "crypto" ----
const EQUITIES = new Set(["NVDA", "TSLA", "AAPL", "MSFT", "AMZN", "GOOGL", "GOOG", "META", "MSTR", "COIN", "HOOD", "CRCL", "SPY", "QQQ", "AMD", "NFLX", "PLTR"]);
const COMMODITIES = new Set(["XAU", "XAG", "WTI", "BRENT", "OIL", "NATGAS", "COPPER", "XPT"]);
const CCY = new Set(["USD", "EUR", "JPY", "GBP", "CHF", "AUD", "CAD", "NZD", "CNH", "MXN", "KRW", "SGD", "HKD"]);
const CLASS: Record<string, AssetClass> = { crypto: "Crypto", equities: "Equities", commodities: "Commodities", fx: "FX" };
function classify(sym: string, tags: (string | undefined)[]): AssetClass {
  const tagged = tags.map((t) => (t ? CLASS[t] : undefined)).find((c) => c && c !== "Crypto");
  if (tagged) return tagged;
  if (EQUITIES.has(sym)) return "Equities";
  if (COMMODITIES.has(sym)) return "Commodities";
  if (sym.length === 6 && CCY.has(sym.slice(0, 3)) && CCY.has(sym.slice(3))) return "FX";
  return "Crypto";
}
const dpFor = (p: number, fx: boolean) => (p >= 1000 ? 2 : p >= 1 ? (fx ? 4 : 2) : p >= 0.01 ? 4 : 6);

export function buildSnapshot(liveDocs: LiveDoc[], marketDocs: MarketDoc[], dailyDocs: DailyDoc[], phx: { stats: Record<string, PhxStat>; lastMsg: number }, nowMs: number, healthDocs: HealthDoc[] = []): Snapshot | null {
  const now = nowMs / 1000;
  const live = Object.fromEntries(liveDocs.map((l) => [l.id, l])) as Record<string, LiveDoc>;
  if (!IDS.some((id) => live[id]?.vol24h != null)) return null;
  const snap: Snapshot = { provenance: {} };
  const phxList = Object.values(phx.stats);
  const phxLive = phxList.length > 50 && nowMs - phx.lastMsg < 10_000;

  // ---- Daily history: last 30 complete UTC days ----
  const today = isoDay(nowMs);
  const byKey = new Map(dailyDocs.map((d) => [`${d.venueId}|${d.day}`, d]));
  const win = [...new Set(dailyDocs.map((d) => d.day))].filter((d) => d < today).sort().slice(-30);
  // 7d change: last 7 complete days vs the 7 before, only when all 14 days have volume.
  const chg7d = (id: VenueId) => {
    const last = win.slice(-14);
    if (last.length < 14) return null;
    const vals = last.map((d) => byKey.get(`${id}|${d}`)?.volume);
    if (vals.some((v) => v == null)) return null;
    const a = vals.slice(0, 7).reduce<number>((s, v) => s + v!, 0), b = vals.slice(7).reduce<number>((s, v) => s + v!, 0);
    return a > 0 ? (b / a - 1) * 100 : null;
  };
  if (win.length >= 2) {
    const venues = {} as Record<VenueId, DayPoint[]>;
    for (const id of IDS) venues[id] = win.map((d) => { const x = byKey.get(`${id}|${d}`); return { date: d, volume: M(x?.volume), oi: M(x?.oi) }; });
    const excludes = IDS.filter((id) => venues[id].some((p) => p.volume == null));
    const included = IDS.filter((id) => !excludes.includes(id));
    const network = win.map((d, i) => ({ date: d, volume: included.reduce((a, id) => a + (venues[id][i].volume ?? 0), 0) }));
    snap.daily = { network, venues, excludes };
    Object.assign(snap.provenance!, { daily: "real", venue7d: "real" });
  }

  // ---- Health cross-checks (open interest vs DefiLlama, written by the daily job) ----
  const checksOf = (id: VenueId): HealthCheck[] => healthDocs.filter((h) => h.venueId === id && h.metric === "oi").map((h) => ({
    metric: "oi", ours: M(h.ours), ref: M(h.ref), diffPct: h.diffPct ?? null, ok: !!h.ok, refSource: h.refSource ?? "", agoSec: Math.max(0, now - h.checkedAt),
  }));

  // ---- Venue totals ----
  const venues: Venue[] = BASE.map((b) => ({ ...venueOf(b), checks: checksOf(b.id) }));
  function venueOf(b: Venue): Venue {
    const l = live[b.id];
    if (!l || l.vol24h == null) return { ...b, chg7d: snap.daily ? chg7d(b.id) : b.chg7d, fresh: { kind: "daily" }, source: `Sample figure: no live feed${l?.error ? ` (${l.error})` : ""}` };
    let vol = l.vol24h, oi = l.oi, at = l.updatedAt;
    if (b.id === "phoenix" && phxLive) {
      vol = phxList.reduce((a, s) => a + (Number(s.dayVolumeUsd) || 0), 0);
      oi = phxList.reduce((a, s) => a + (Number(s.openInterest) || 0) * (Number(s.markPrice) || 0), 0);
      at = phx.lastMsg / 1000;
    }
    const fee = l.takerFee != null ? Math.round(l.takerFee * 1e6) / 100 : null;
    return {
      ...b,
      vol24h: vol / 1e6,
      oi: M(oi),
      oiLong: M(l.oiLong), oiShort: M(l.oiShort),
      takerFee: fee != null ? { lo: fee, hi: fee } : b.takerFee,
      chg7d: snap.daily ? chg7d(b.id) : b.chg7d,
      fresh: { kind: "live", agoSec: Math.max(0, now - at) },
      source: b.id === "phoenix" && phxLive ? "Phoenix WebSocket, streamed" : l.volSource ?? b.source,
      feeSource: fee != null ? "Venue API, polled each minute" : b.feeSource,
    };
  }
  snap.venues = venues;
  // Totals are only as fresh as their oldest venue feed.
  const stamps = IDS.map((id) => (id === "phoenix" && phxLive ? phx.lastMsg / 1000 : live[id]?.updatedAt)).filter((t): t is number => t != null);
  const totalsAt = Math.min(...stamps);
  snap.asOf = isoDay(Math.max(...stamps) * 1000);
  snap.totals = {
    vol24h: venues.reduce((a, v) => a + v.vol24h, 0),
    oi: venues.reduce((a, v) => a + (v.oi ?? 0), 0),
    vol30d: snap.daily && snap.daily.excludes.length === 0 ? snap.daily.network.reduce((a, d) => a + d.volume, 0) : null,
  };
  Object.assign(snap.provenance!, { venueTotals: "real", networkTotals: "real" });

  // ---- Per-market rows: each venue's latest batch, dropped entirely once older than 24h ----
  const raw = marketDocs.filter((m) => (IDS as string[]).includes(m.venueId) && m.symbol);
  const newest: Record<string, number> = {};
  for (const m of raw) newest[m.venueId] = Math.max(newest[m.venueId] ?? 0, m.updatedAt);
  const fresh = raw.filter((m) => newest[m.venueId] - m.updatedAt < 10 * 60 && now - newest[m.venueId] < 86400);
  let marketsAt = Infinity;
  if (fresh.length) {
    const vms: VenueMarket[] = [];
    const bySym = new Map<string, MarketDoc[]>();
    for (const m0 of fresh) {
      let m = m0;
      const s = m.venueId === "phoenix" && phxLive ? phx.stats[m.symbol] : undefined;
      if (s) m = { ...m, mark: Number(s.markPrice), oiUsd: s.openInterest * s.markPrice, vol24h: Number(s.dayVolumeUsd), funding1h: Number(s.currentFundingRate) / 100,
        change24h: s.prevDayMarkPrice ? (s.markPrice / s.prevDayMarkPrice - 1) * 100 : m.change24h, updatedAt: phx.lastMsg / 1000 };
      marketsAt = Math.min(marketsAt, m.updatedAt);
      const sym = m.symbol.toUpperCase().replace(/-PERP$/, "");
      vms.push({ venueId: m.venueId as VenueId, sym, vol24h: (m.vol24h ?? 0) / 1e6, funding1h: m.funding1h != null && Number.isFinite(m.funding1h) ? m.funding1h * 100 : null, oi: M(m.oiUsd), allInCostBps: m.allInCostBps ?? null });
      bySym.set(sym, [...(bySym.get(sym) ?? []), m]);
    }
    const markets: Record<string, Market> = {};
    for (const [sym, docs] of bySym) {
      const priced = docs.filter((d) => d.mark != null && d.mark > 0).sort((a, b) => (b.vol24h ?? 0) - (a.vol24h ?? 0));
      const ref = priced[0] ?? docs[0];
      const cls = classify(sym, docs.map((d) => d.assetClass));
      // Volume-weighted over the venues that publish funding; null when none do.
      const fd = docs.filter((d) => d.funding1h != null && Number.isFinite(d.funding1h));
      const fv = fd.reduce((a, d) => a + (d.vol24h ?? 0), 0);
      const funding = !fd.length ? null : fv > 0 ? fd.reduce((a, d) => a + d.funding1h! * (d.vol24h ?? 0), 0) / fv : fd.reduce((a, d) => a + d.funding1h!, 0) / fd.length;
      const price = ref.mark ?? BASE_MARKETS[sym]?.price ?? 0;
      const cgId = docs.find((d) => d.asset)?.asset ?? undefined;
      markets[sym] = { sym, cls, cgId, price, priceDp: dpFor(price, cls === "FX"), usd: cls !== "FX",
        chg24h: ref.change24h ?? docs.find((d) => d.change24h != null)?.change24h ?? 0, funding1h: funding == null ? null : funding * 100 };
    }
    snap.markets = markets;
    snap.venueMarkets = vms.sort((a, b) => b.vol24h - a.vol24h);
    Object.assign(snap.provenance!, { markets: "real", venueMarkets: "real", allInCost: "real" });
  }

  const ago = (t: number) => ({ kind: "live" as const, agoSec: Math.max(0, now - t) });
  snap.fresh = { totals: ago(totalsAt), price: Number.isFinite(marketsAt) ? ago(marketsAt) : { kind: "daily" }, funding: Number.isFinite(marketsAt) ? ago(marketsAt) : { kind: "daily" } };
  return snap;
}

/** Call once at the app root. Re-renders the tree on every feed change and every 5s (freshness). */
export function useLiveData() {
  const qLive = useFeed("live");
  const qMarkets = useFeed("markets");
  const qDaily = useFeed("daily");
  const qHealth = useFeed("health");
  const phx = usePhoenixLive();
  const now = useNow(5000);
  // Installed during render so children read the new values in this same pass.
  return useMemo(() => {
    const s = buildSnapshot(rows<LiveDoc>(qLive.data), rows<MarketDoc>(qMarkets.data), rows<DailyDoc>(qDaily.data), phx, now, rows<HealthDoc>(qHealth.data));
    if (s) install(s);
    return { connected: !!s, error: qLive.error ?? null };
  }, [qLive.data, qLive.error, qMarkets.data, qDaily.data, qHealth.data, phx, now]);
}
