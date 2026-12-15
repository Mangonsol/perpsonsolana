// Run: node --test tests/   (Node 24 strips TypeScript types natively)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  parsePhoenix, parseJupiter, parseGmTrade, parseImperial, parseFermi,
  gmDailyVolumes, imperialDailyVolumes, phoenixDayVolume, spikeFlags, canonicalSymbol, mergeByAsset, llamaSeries,
  bookCostBps, impactBps, fromCumulative,
} from "../functions/lib/venues.ts";

const fx = (n: string) => JSON.parse(readFileSync(new URL(`../fixtures/${n}.json`, import.meta.url), "utf8")).body;
const near = (a: number | null, b: number, tolPct = 1) => {
  assert.ok(a !== null, "value is null");
  assert.ok(Math.abs(a - b) / b * 100 <= tolPct, `${a} not within ${tolPct}% of ${b}`);
};

test("canonical symbols collapse aliases", () => {
  assert.equal(canonicalSymbol("WBTC"), "BTC");
  assert.equal(canonicalSymbol("AAPL/USD[USDC-USDC]"), "AAPL");
  assert.equal(canonicalSymbol("SOL-PERP"), "SOL");
});

test("mergeByAsset never leaves duplicate symbols per venue", () => {
  const rows = mergeByAsset([
    { venueId: "gmtrade", symbol: "SOL", asset: null, mark: 1, index: 1, oiUsd: 10, vol24h: 5, funding1h: 0.1 },
    { venueId: "gmtrade", symbol: "SOL", asset: null, mark: 2, index: 2, oiUsd: 30, vol24h: 7, funding1h: 0.2 },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].oiUsd, 40);
  assert.equal(rows[0].vol24h, 12);
  assert.equal(rows[0].funding1h, 0.2); // funding from the larger pool
});

test("phoenix: volume and OI match CoinGecko tickers within 1%", () => {
  const { live, markets } = parsePhoenix(fx("phoenix_stats_latest"), fx("phoenix_markets"));
  near(live.vol24h, 50_643_208);
  near(live.oi, 45_296_456);
  assert.equal(new Set(markets.map((m) => m.symbol)).size, markets.length);
  const aapl = markets.find((m) => m.symbol === "AAPL")!;
  near(aapl.funding1h!, 0.000576435323957 / 100, 0.01); // percent -> fraction
});

test("phoenix: UTC-day candle volume picks only that day", () => {
  const day = Date.UTC(2026, 11, 5);
  assert.equal(phoenixDayVolume([[{ time: day, volumeQuote: 10 }, { time: day - 864e5, volumeQuote: 99 }], [{ time: day, volumeQuote: 5 }]], day), 15);
});

test("jupiter: volume = SOL+BTC+ETH market-stats; OI from custodies", () => {
  const stats = { SOL: fx("jupiter_market_stats_So11"), BTC: fx("jupiter_market_stats_3NZ9"), ETH: fx("jupiter_market_stats_7vfC") };
  const { live } = parseJupiter(stats, fx("jupiter_jlp_info"));
  near(live.vol24h, 164_441_893.24 + 121_108_275.10 + 26_747_779.21, 0.001);
  assert.ok(live.oi! > 20e6 && live.oi! < 80e6, `jupiter OI ${live.oi} out of sane range`);
  assert.ok(live.oiShort! > 0 && live.oiLong! > live.oiShort!);
});

test("gm trade: OI = long+short, matches DefiLlama/CoinGecko", () => {
  const { live, markets } = parseGmTrade(fx("gmtrade_pairs"));
  near(live.oi, 145_557_959, 0.5);
  near(live.vol24h, 1_884_831_627, 0.5);
  assert.equal(new Set(markets.map((m) => m.symbol)).size, markets.length);
});

test("gm trade: squid daily volume scaled by 1e20", () => {
  const days = gmDailyVolumes(JSON.parse(readFileSync(new URL("../fixtures/gmtrade_squid_volume.json", import.meta.url), "utf8")));
  const d5 = days.find((d) => d.day === "2026-12-05")!;
  near(d5.volume, 2_067_544_608, 0.01);
});

test("imperial: counts only own (sunrise) fills, never routed volume", () => {
  const summary = structuredClone(fx("imperial_stats_summary"));
  summary.venues.find((v: any) => v.venue === "jupiter").volumeUsd = "999999999";
  const { live } = parseImperial(summary, fx("imperial_armada_markets"));
  near(live.vol24h, 14_086_722.103751, 0.001);
  const days = imperialDailyVolumes({ rows: [{ timestamp: "2026-12-01T00:00:00Z", totalUsd: "30", sunriseUsd: "10", jupiterUsd: "20" }] });
  assert.deepEqual(days, [{ day: "2026-12-01", volume: 10 }]);
});

test("fermi: volume, trades and unique traders", () => {
  const { live } = parseFermi(fx("fermi_volume"), fx("fermi_config"));
  near(live.vol24h, 360_538.18, 0.01);
  assert.equal(live.traders24h, 2);
  assert.equal(live.oi, null);
});

test("spike flag fires on >=3x 7d median", () => {
  const days = ["01", "02", "03", "04", "05", "06", "07", "08"].map((d, i) => ({ day: `2026-12-${d}`, volume: i === 7 ? 400 : 100 }));
  assert.equal(spikeFlags(days).get("2026-12-08"), "volume 4.0x 7d median");
  assert.equal(spikeFlags(days).size, 1);
});

test("defillama series converts timestamps to UTC days", () => {
  assert.deepEqual(llamaSeries({ totalDataChart: [[1796342400, 5]] }), [{ day: "2026-12-04", value: 5 }]);
});

test("new fields: price change, asset class, taker fee", () => {
  const phx = parsePhoenix(fx("phoenix_stats_latest"), fx("phoenix_markets"));
  const aapl = phx.markets.find((m) => m.symbol === "AAPL")!;
  near(aapl.change24h!, (346.96 / 345.04 - 1) * 100, 0.01);
  assert.equal(aapl.assetClass, "equities");
  assert.equal(aapl.takerFee, 0.00035);
  assert.equal(phx.markets.find((m) => m.symbol === "BTC")!.assetClass, "crypto");
  const gm = parseGmTrade(fx("gmtrade_pairs"), fx("cg_gmtrade").tickers);
  assert.equal(gm.markets.find((m) => m.symbol === "AAPL")!.assetClass, "equities");
  assert.equal(gm.markets.find((m) => m.symbol === "XAU")?.assetClass ?? "commodities", "commodities");
  const fermi = parseFermi(fx("fermi_volume"), fx("fermi_config"));
  near(fermi.live.takerFee!, 0.001, 0.01);
  const jup = parseJupiter({ SOL: fx("jupiter_market_stats_So11") }, fx("jupiter_jlp_info"), { SOL: { openFeePercent: "0.06" } });
  assert.equal(jup.live.takerFee, 0.0006);
  near(jup.markets[0].change24h!, 1.24500764904078, 0.001);
});

test("book cost: walks levels for $100k and averages both sides", () => {
  // mid 100; buy fills 50,250 @100.5 + 49,750 @101 → avg 100.749 → 74.9 bps.
  const bids: [number, number][] = [[99.5, 500], [99, 2000]], asks: [number, number][] = [[100.5, 500], [101, 2000]];
  near(impactBps(asks, 100, "buy"), 74.81, 0.1);
  near(bookCostBps(bids, asks, 3.5), 78.31, 0.5);
  assert.equal(bookCostBps([[99, 1]], [[101, 1]], 3.5), null, "too thin for $100k");
  assert.equal(bookCostBps([], asks, 3.5), null);
});

test("cumulative depth converts to per-level sizes", () => {
  assert.deepEqual(fromCumulative([[10, 2], [9, 5], [8, 5.5]]), [[10, 2], [9, 3], [8, 0.5]]);
});

test("imperial: open interest comes from /stats/open-interest when present", () => {
  const r = parseImperial({ venues: [{ venue: "sunrise", volumeUsd: "1000", openInterestUsd: "5" }] }, [],
    { rows: [{ label: "sunrise", longUsd: "600", shortUsd: "400", totalUsd: "1000" }] });
  assert.equal(r.live.oi, 1000); assert.equal(r.live.oiLong, 600); assert.equal(r.live.oiShort, 400);
  assert.equal(parseImperial({ venues: [{ venue: "sunrise", openInterestUsd: "5" }] }, []).live.oi, 5, "falls back to the summary");
});

test("fermi: state/markets gives OI, funding, change and a book cost", () => {
  const config = { markets: [{ market_index: 0, fees: { taker_fee: "0.001" } }] };
  const state = { items: [{ metadata: { market_index: 0, base_symbol: "SOL" },
    metrics: { mark_price_ui: 60, oracle_price_ui: 60, open_interest_base_ui: 200, funding_rate_hourly_pct: -0.0003 },
    trade_summary: { change_24h_pct: -4.2 },
    orderbook_summary: { depth_mode: "cumulative", bids: [{ price_ui: 59.9, qty_ui: 1000 }, { price_ui: 59.8, qty_ui: 3000 }], asks: [{ price_ui: 60.1, qty_ui: 1000 }, { price_ui: 60.2, qty_ui: 3000 }] } }] };
  const r = parseFermi({ dailyVolume: 5000, markets: [{ base_symbol: "SOL", total_quote_ui: 5000 }] }, config, state);
  const m = r.markets[0];
  assert.equal(m.oiUsd, 12000); assert.equal(r.live.oi, 12000);
  near(m.funding1h, -0.000003, 0.01); assert.equal(m.change24h, -4.2); assert.equal(m.vol24h, 5000);
  // $100k: 1000 @60.1 = 60,100 + 39,900 @60.2 → ~23.2 bps buy; sell symmetric; + 10 bps fee.
  assert.ok(m.allInCostBps! > 30 && m.allInCostBps! < 36, `cost ${m.allInCostBps}`);
  assert.equal(parseFermi({ dailyVolume: 1, markets: [] }, config, null).live.oi, null, "no state → OI not published");
});
