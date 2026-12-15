import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRisk, coinMeta, groupMarkets, parseTokens, premiumBps, WSOL } from "../functions/lib/risk.ts";

const now = 1_800_000_000;
const row = (venueId: string, symbol: string, o: any = {}) => ({ venueId, symbol, updatedAt: now, assetClass: "crypto", ...o });

test("groups crypto markets by symbol, sums OI, skips stale and non-crypto rows", () => {
  const g = groupMarkets([
    row("phoenix", "BONK", { asset: "bonk", mark: 2e-6, oiUsd: 300_000 }),
    row("imperial", "BONK", { asset: null, mark: 2.1e-6, oiUsd: 100_000 }),
    row("jupiter", "BONK", { asset: "bonk", oiUsd: 50_000, updatedAt: now - 3 * 3600 }), // stale
    row("gmtrade", "AAPL", { assetClass: "stocks", oiUsd: 1 }),
    row("imperial", "PENGU", { oiUsd: 10 }), // id from EXTRA_CG
    row("imperial", "XTEN", { oiUsd: 10 }), // no id anywhere: dropped
  ], now);
  assert.deepEqual(g.map((x) => x.symbol).sort(), ["BONK", "PENGU"]);
  const b = g.find((x) => x.symbol === "BONK")!;
  assert.equal(b.oiUsd, 400_000); assert.equal(b.venueCount, 2); assert.equal(b.cgId, "bonk");
  assert.equal(g.find((x) => x.symbol === "PENGU")!.cgId, "pudgy-penguins");
});

test("home chain: Solana only when CoinGecko's platform is solana with a mint; SOL maps to wSOL", () => {
  assert.deepEqual(coinMeta("bonk", { asset_platform_id: "solana", platforms: { solana: "Dez", ethereum: "0x1" } }), { home: "solana", mint: "Dez" });
  assert.deepEqual(coinMeta("arbitrum", { asset_platform_id: "ethereum", platforms: { solana: "Arb1" } }), { home: "other", mint: "Arb1" });
  assert.deepEqual(coinMeta("bitcoin", { asset_platform_id: null, platforms: { "": "" } }), { home: "other", mint: null });
  assert.deepEqual(coinMeta("solana", null), { home: "solana", mint: WSOL });
});

test("risk doc: OI / Solana DEX liquidity and premium per venue", () => {
  const tok = parseTokens({ data: [{ attributes: { address: "Dez", total_reserve_in_usd: "1250000.123", volume_usd: { h24: "333630.7" }, price_usd: "0.0000018" } }] });
  const d = buildRisk({ symbol: "BONK", cgId: "bonk", oiUsd: 400_000, venueCount: 2, marks: { phoenix: 2.02e-6, imperial: 1.98e-6 } },
    { usd: 2e-6, usd_24h_change: -4.8, usd_market_cap: 1.5e8 }, { home: "solana", mint: "Dez" }, tok.get("Dez"));
  assert.equal(d.dexLiqUsd, 1250000.123);
  assert.equal(d.oiToLiq, 0.32);
  assert.equal(d.premPhoenix, 100); assert.equal(d.premImperial, -100); assert.equal(d.premJupiter, null);
  assert.equal(d.maxAbsPremBps, 100);
});

test("non-Solana token: premium only, no liquidity ratio; 1000SHIB spot is scaled", () => {
  const d = buildRisk({ symbol: "1000SHIB", cgId: "shiba-inu", oiUsd: 5e5, venueCount: 1, marks: { imperial: 0.00314 } },
    { usd: 3.14e-6 }, { home: "other", mint: null }, { liq: 9e9, vol24h: 1, price: 1 });
  assert.equal(d.dexLiqUsd, null); assert.equal(d.oiToLiq, null);
  assert.equal(d.spot, 0.00314); assert.equal(d.premImperial, 0);
  assert.equal(premiumBps(101, 100), 100);
});

test("SOL gets no liquidity ratio (it pairs with nearly every pool)", () => {
  const d = buildRisk({ symbol: "SOL", cgId: "solana", oiUsd: 3e7, venueCount: 5, marks: {} }, { usd: 55 }, { home: "solana", mint: WSOL }, { liq: 1.5e10, vol24h: 1, price: 55 });
  assert.equal(d.dexLiqUsd, null); assert.equal(d.oiToLiq, null); assert.equal(d.liqSource, null);
});

test("premiums beyond 20% are treated as a mismatched asset and dropped", () => {
  const d = buildRisk({ symbol: "XYZ", cgId: "xyz", oiUsd: 1, venueCount: 2, marks: { imperial: 11.25, phoenix: 0.0036 } }, { usd: 0.00356 }, { home: "other", mint: null }, undefined);
  assert.equal(d.premImperial, null); assert.equal(d.premPhoenix, 112.4); assert.equal(d.maxAbsPremBps, 112.4);
});
