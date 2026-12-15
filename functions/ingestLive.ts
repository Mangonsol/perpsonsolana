// Venue-level 24h volume / OI into live/<venue>. Scheduled through ingestTick, which
// shares one fetch of every venue with the per-market writes.
import { snapshotAll, type Snapshot } from "./lib/fetchers.ts";

export type Write = { path: string; document: Record<string, unknown> };

export default async function (_args: unknown, ctx: any) {
  const snaps = await snapshotAll();
  const writes = await liveWrites(snaps, ctx, Math.floor(Date.now() / 1000));
  await ctx.bounded.setMany(writes);
  return { ok: true, venues: writes.length, errors: errorsOf(snaps) };
}

export function errorsOf(snaps: Record<string, Snapshot | { error: string }>) {
  return Object.entries(snaps).filter(([, s]) => "error" in s).map(([v, s]: any) => `${v}: ${s.error}`);
}

export async function liveWrites(snaps: Record<string, Snapshot | { error: string }>, ctx: any, now: number): Promise<Write[]> {
  const writes: Write[] = [];
  for (const [venueId, s] of Object.entries(snaps)) {
    if ("error" in s) {
      // Keep the last good numbers; only record the error.
      const prev = (await ctx.bounded.get(`live/${venueId}`).catch(() => null)) ?? {};
      writes.push({ path: `live/${venueId}`, document: { ...strip(prev), error: s.error, updatedAt: prev.updatedAt ?? now } });
      continue;
    }
    const { venueId: _v, ...live } = s.live;
    writes.push({ path: `live/${venueId}`, document: { ...clean(live), error: "", updatedAt: now } });
  }
  return writes;
}

// Drop nulls so optional fields stay "missing" instead of typed null.
export function clean(o: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && !(typeof v === "number" && !Number.isFinite(v))));
}
function strip(doc: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(doc).filter(([k]) => !k.startsWith("_") && k !== "id"));
}
