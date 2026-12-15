import { snapshotAll } from "./lib/fetchers.ts";
import { errorsOf, liveWrites } from "./ingestLive.ts";
import { marketWrites } from "./ingestMarkets.ts";

// One fetch per minute feeds both collections. Venue totals (5 docs) are written every
// run; per-market rows (~185 docs) only every MARKETS_EVERY_MIN minutes to cut write cost.
export const MARKETS_EVERY_MIN = 5;

export default async function (args: any, ctx: any) {
  const now = Math.floor(Date.now() / 1000);
  const snaps = await snapshotAll();
  const withMarkets = args?.force === true || Math.floor(now / 60) % MARKETS_EVERY_MIN === 0;
  const writes = [...(await liveWrites(snaps, ctx, now)), ...(withMarkets ? marketWrites(snaps, now) : [])];
  for (let i = 0; i < writes.length; i += 50) await ctx.bounded.setMany(writes.slice(i, i + 50));
  return { ok: true, docs: writes.length, markets: withMarkets, errors: errorsOf(snaps) };
}
