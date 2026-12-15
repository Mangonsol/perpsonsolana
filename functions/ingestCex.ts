// Solana vs CEX perps, hourly. All third-party data comes from CoinGecko:
//   /derivatives/exchanges (all pages)                       OI + 24h volume per exchange
//   /derivatives/exchanges/{id}?include_tickers=unexpired    every perp on Binance, OKX, Bybit, Hyperliquid
//   /simple/price                                            spot, for the Solana premium
// plus Hyperliquid's public /info for exact hourly funding (CoinGecko rounds it to 0.001%).
// Solana's side comes from our own market rows (args.markets). The caller replaces the
// cex/* and cexvenues/* collections with the returned docs.
import { cgClient } from "./lib/coingecko.ts";
import { aggregateTickers, buildDocs, EXCHANGES, parseHlFunding, selectDocs, solGroups, type ExAgg, type ExKey, type MarketDoc } from "./lib/cex.ts";

export interface VenueDoc { name: string; kind: "solana" | "cex" | "onchain" | "all"; oiUsd: number | null; vol24hUsd: number | null; pairs: number | null }

export default async function (args: { markets: MarketDoc[] }, ctx: any) {
  const now = Math.floor(Date.now() / 1000);
  const errors: string[] = [];
  const key = (await ctx.secrets?.get?.("COINGECKO_API_KEY").catch(() => null)) ?? null;
  const cg = cgClient(key || null);
  const rows = args.markets ?? [];

  // Exchange totals, all pages (BTC-denominated on CoinGecko).
  const exList: any[] = [];
  for (let page = 1; page <= 6; page++) {
    try {
      const p = await cg.get(`/derivatives/exchanges?order=open_interest_btc_desc&per_page=100&page=${page}`);
      exList.push(...p);
      if (p.length < 100) break;
    } catch (e: any) { errors.push(e.message); break; }
  }

  // Every perp on the four comparison exchanges.
  const ex: Partial<Record<ExKey, Map<string, ExAgg>>> = {};
  for (const e of EXCHANGES) {
    try { ex[e.key] = aggregateTickers((await cg.get(`/derivatives/exchanges/${e.id}?include_tickers=unexpired`)).tickers); }
    catch (err: any) { errors.push(`${e.name}: ${err.message}`); }
  }

  const sol = solGroups(rows, now);
  const spot: Record<string, number | null> = {};
  const ids = [...new Set(["bitcoin", ...sol.map((g) => g.cgId)])];
  for (let i = 0; i < ids.length; i += 100) {
    try { for (const [id, v] of Object.entries<any>(await cg.get(`/simple/price?ids=${ids.slice(i, i + 100).join(",")}&vs_currencies=usd`))) spot[id] = Number(v?.usd) || null; }
    catch (e: any) { errors.push(e.message); }
  }
  const btc = spot.bitcoin ?? null;

  let hlFunding = new Map<string, number>();
  try {
    const r = await fetch("https://api.hyperliquid.xyz/info", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "metaAndAssetCtxs" }), signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`hyperliquid ${r.status}`);
    hlFunding = parseHlFunding(await r.json());
  } catch (e: any) { errors.push(`Hyperliquid funding: ${e.message}`); }

  const docs = selectDocs(buildDocs(sol, ex, spot, hlFunding)).map((d) => ({ ...d, updatedAt: now }));

  // Venue totals. Solana is crypto markets only, so it compares like for like with CEX perps.
  const venues: Record<string, VenueDoc & { updatedAt: number }> = {};
  const fromBtc = (x: any) => (btc && Number.isFinite(Number(x)) ? Number(x) * btc : null);
  for (const e of EXCHANGES) {
    const x = exList.find((y) => y.id === e.id);
    if (x) venues[e.key] = { name: e.name, kind: e.kind, oiUsd: fromBtc(x.open_interest_btc), vol24hUsd: fromBtc(x.trade_volume_24h_btc), pairs: x.number_of_perpetual_pairs ?? null, updatedAt: now };
  }
  if (exList.length && btc) {
    venues.all = { name: "All exchanges tracked by CoinGecko", kind: "all", oiUsd: exList.reduce((a, y) => a + (fromBtc(y.open_interest_btc) ?? 0), 0), vol24hUsd: exList.reduce((a, y) => a + (fromBtc(y.trade_volume_24h_btc) ?? 0), 0), pairs: exList.length, updatedAt: now };
  }
  const solRows = rows.filter((r) => now - r.updatedAt < 2 * 3600 && (!r.assetClass || r.assetClass === "crypto"));
  venues.solana = { name: "Solana perps (crypto markets)", kind: "solana", oiUsd: solRows.reduce((a, r) => a + (r.oiUsd ?? 0), 0), vol24hUsd: solRows.reduce((a, r) => a + (r.vol24h ?? 0), 0), pairs: sol.length, updatedAt: now };

  return { ok: errors.length === 0 || docs.length > 0, tier: cg.tier, docs, venues, onSolana: sol.length, missing: docs.filter((d) => !d.onSolana).length, exchanges: Object.keys(ex), errors };
}
