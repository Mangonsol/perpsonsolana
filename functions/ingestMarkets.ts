// Per-market rows (mark, OI, 24h volume, hourly funding) into markets/<venue>__<SYMBOL>.
// Scheduled through ingestTick.
import { snapshotAll, type Snapshot } from "./lib/fetchers.ts";
import { safeId } from "./lib/venues.ts";
import { clean, type Write } from "./ingestLive.ts";

const MAX_PER_VENUE = 60; // keep the long tail of tiny Imperial/GM listings out of the UI

export default async function (_args: unknown, ctx: any) {
  const writes = marketWrites(await snapshotAll(), Math.floor(Date.now() / 1000));
  for (let i = 0; i < writes.length; i += 50) await ctx.bounded.setMany(writes.slice(i, i + 50));
  return { ok: true, markets: writes.length };
}

export function marketWrites(snaps: Record<string, Snapshot | { error: string }>, now: number): Write[] {
  const writes: Write[] = [];
  // 24h price change belongs to the asset, not the venue. When a venue doesn't report it
  // (GM Trade's only source, CoinGecko, blocks this runtime), borrow it from the same asset
  // on a venue that does, and record which one in changeRef.
  const ref = new Map<string, { v: number; venue: string }>();
  for (const venue of ["phoenix", "imperial", "jupiter"]) {
    const s = snaps[venue];
    if (!s || "error" in s) continue;
    for (const m of s.markets) if (m.change24h !== null && m.change24h !== undefined && !ref.has(m.symbol)) ref.set(m.symbol, { v: m.change24h, venue });
  }
  for (const [venueId, s] of Object.entries(snaps)) {
    if ("error" in s) continue;
    for (const m of s.markets) {
      if ((m.change24h === null || m.change24h === undefined) && ref.has(m.symbol)) { m.change24h = ref.get(m.symbol)!.v; (m as any).changeRef = ref.get(m.symbol)!.venue; }
    }
    const top = [...s.markets].sort((a, b) => (b.vol24h ?? 0) + (b.oiUsd ?? 0) - (a.vol24h ?? 0) - (a.oiUsd ?? 0)).slice(0, MAX_PER_VENUE);
    for (const m of top) writes.push({ path: `markets/${safeId(`${venueId}__${m.symbol}`)}`, document: { ...clean(m as any), updatedAt: now } });
  }
  return writes;
}
