import { useEffect, useState } from "react";
import { VENUE_BY_ID, VENUE_MARKETS, type VenueId } from "./data";

// All-in cost of a $100k market order = taker fee + spread and impact, walked through a real
// order book. Phoenix and Imperial books are fetched here (both CORS-open, documented REST);
// Fermi's book isn't browser-readable, so the backend computes its cost into the market row.
// Pool venues (GM Trade, Jupiter) price impact from pool state; those models aren't
// implemented, so they show —.
export const ORDER_USD = 100_000;
type Level = [number, number]; // [price, size in base units]

/** Average fill vs mid, in bps, for one side; null when the book is too thin. */
export function impactBps(levels: Level[], mid: number, side: "buy" | "sell", usd = ORDER_USD): number | null {
  let notional = 0, qty = 0;
  for (const [p, s] of levels) {
    if (!(p > 0) || !(s > 0)) continue;
    const take = Math.min(s, (usd - notional) / p);
    notional += take * p; qty += take;
    if (notional >= usd - 1e-6) break;
  }
  if (notional < usd - 1e-6 || qty <= 0) return null;
  const avg = notional / qty;
  return side === "buy" ? (avg / mid - 1) * 1e4 : (1 - avg / mid) * 1e4;
}

export function costFromBook(bids: Level[], asks: Level[], feeBps: number): number | null {
  const b = [...bids].sort((x, y) => y[0] - x[0]), a = [...asks].sort((x, y) => x[0] - y[0]);
  if (!b.length || !a.length) return null;
  const mid = (b[0][0] + a[0][0]) / 2;
  const buy = impactBps(a, mid, "buy"), sell = impactBps(b, mid, "sell");
  return buy == null || sell == null ? null : feeBps + (buy + sell) / 2;
}

const BOOKS: Partial<Record<VenueId, (sym: string) => Promise<{ bids: Level[]; asks: Level[] } | null>>> = {
  async phoenix(sym) {
    const r = await fetch(`https://perp-api.phoenix.trade/v1/view/orderbook/${encodeURIComponent(sym)}`);
    if (!r.ok) return null;
    const j = await r.json();
    return { bids: j.bids ?? [], asks: j.asks ?? [] };
  },
  async imperial(sym) {
    const r = await fetch(`https://api.imperial.trade/api/v1/armada/orderbook?asset=${encodeURIComponent(sym)}&depth=200`);
    if (!r.ok) return null;
    const j = await r.json();
    const lv = (xs: any[]) => (xs ?? []).map((x) => [Number(x.price), Number(x.size)] as Level);
    return { bids: lv(j.bids), asks: lv(j.asks) };
  },
};

const cache = new Map<string, { at: number; bps: number | null }>();
const TTL = 60_000;

/** All-in cost per venue for one symbol (bps), for venues whose book the browser can read. */
export function useAllInCost(sym: string): Partial<Record<VenueId, number | null>> {
  const venues = (Object.keys(BOOKS) as VenueId[]).filter((v) => VENUE_MARKETS.some((m) => m.venueId === v && m.sym === sym));
  const key = `${sym}|${venues.join(",")}`;
  const read = () => Object.fromEntries(venues.flatMap((v) => { const c = cache.get(`${v}|${sym}`); return c ? [[v, c.bps]] : []; }));
  const [out, setOut] = useState<Partial<Record<VenueId, number | null>>>(read);
  useEffect(() => {
    let off = false;
    setOut(read());
    for (const v of venues) {
      const c = cache.get(`${v}|${sym}`);
      if (c && Date.now() - c.at < TTL) continue;
      BOOKS[v]!(sym).catch(() => null).then((book) => {
        const fee = VENUE_BY_ID[v]?.takerFee?.hi ?? null;
        const bps = book && fee != null ? costFromBook(book.bids, book.asks, fee) : null;
        cache.set(`${v}|${sym}`, { at: Date.now(), bps });
        if (!off) setOut((o) => ({ ...o, [v]: bps }));
      });
    }
    return () => { off = true; };
  }, [key]);
  return out;
}

/** Why a venue shows — for all-in cost. */
export function costWhy(v: VenueId): string {
  return v === "gmtrade" || v === "jupiter" ? "Pool venue: price-impact model not implemented yet" : "Order book too thin for a $100k order, or not loaded";
}
