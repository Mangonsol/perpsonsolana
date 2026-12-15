import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregateTickers, buildDocs, parseHlFunding, selectDocs, solGroups, solPremiumBps } from "../functions/lib/cex.ts";

const now = 1_800_000_000;
const row = (venueId: string, symbol: string, o: any = {}) => ({ venueId, symbol, updatedAt: now, assetClass: "crypto", ...o });
const tick = (o: any) => ({ contract_type: "perpetual", target: "USDT", expired_at: null, rwa_id: null, ...o });

test("Solana groups: crypto only, OI-weighted funding without Jupiter's borrow fee", () => {
  const g = solGroups([
    row("phoenix", "SOL", { asset: "solana", oiUsd: 300, vol24h: 10, funding1h: 0.0001, mark: 101 }),
    row("gmtrade", "SOL", { asset: "solana", oiUsd: 100, vol24h: 5, funding1h: 0.0005, mark: 99 }),
    row("jupiter", "SOL", { asset: "solana", oiUsd: 1000, vol24h: 50, funding1h: 0.01 }), // borrow, not funding
    row("gmtrade", "AAPL", { assetClass: "equities", asset: "apple", oiUsd: 1 }),
    row("imperial", "PENGU", { oiUsd: 10 }), // id from EXTRA_CG
    row("phoenix", "OLD", { asset: "old", updatedAt: now - 3 * 3600 }),
  ], now);
  assert.deepEqual(g.map((x) => x.cgId).sort(), ["pudgy-penguins", "solana"]);
  const s = g.find((x) => x.cgId === "solana")!;
  assert.equal(s.oi, 1400); assert.equal(s.vol, 65); assert.equal(s.venues.length, 3);
  assert.equal(s.funding1h, (0.0001 * 300 + 0.0005 * 100) / 400);
});

test("Solana premium: OI-weighted vs spot, 1000-quoted marks scaled, mismatched assets dropped", () => {
  const [g] = solGroups([row("phoenix", "1000SHIB", { oiUsd: 100, mark: 0.0101 }), row("imperial", "1000SHIB", { oiUsd: 100, mark: 0.05 })], now);
  assert.equal(g.cgId, "shiba-inu");
  assert.equal(solPremiumBps(g, 0.00001), 100); // Imperial's mark is 400% off: dropped
  assert.equal(solPremiumBps(g, null), null);
});

test("CEX tickers: perps only, OI-weighted basis (bps) and funding (fraction per period)", () => {
  const m = aggregateTickers([
    tick({ coin_id: "bitcoin", base: "BTC", open_interest_usd: 300, converted_volume: { usd: "30" }, index_basis_percentage: 0.02, funding_rate: 0.01 }),
    tick({ coin_id: "bitcoin", base: "BTC", target: "USD", open_interest_usd: 100, converted_volume: { usd: "10" }, index_basis_percentage: 0.06, funding_rate: 0.03 }),
    tick({ coin_id: "bitcoin", contract_type: "futures", open_interest_usd: 999 }),
    tick({ coin_id: "apple", rwa_id: "aapl", open_interest_usd: 5 }),
    tick({ coin_id: null, open_interest_usd: 5 }),
  ]);
  assert.deepEqual([...m.keys()], ["bitcoin"]);
  const b = m.get("bitcoin")!;
  assert.equal(b.oi, 400); assert.equal(b.vol, 40);
  assert.equal(b.basisBps, 3); // (2*300 + 6*100) / 400
  assert.equal(b.funding, (0.0001 * 300 + 0.0003 * 100) / 400);
});

test("docs: Solana share of OI, CEX funding only for majors, unlisted coins ranked by OI", () => {
  const sol = solGroups([row("phoenix", "BTC", { asset: "bitcoin", oiUsd: 100, mark: 100 }), row("phoenix", "BONK", { asset: "bonk", oiUsd: 50, mark: 1 }), row("imperial", "AERO", { oiUsd: 5 })], now);
  const agg = (coin: string, oi: number, f = 0.01, base = coin.toUpperCase()) => aggregateTickers([tick({ coin_id: coin, base, open_interest_usd: oi, index_basis_percentage: 0.01, funding_rate: f })]);
  const bin = new Map([...agg("bitcoin", 700), ...agg("bonk", 450, 0.005), ...agg("hype", 5e6), ...agg("tiny", 10), ...agg("aero", 9e6)]);
  const hl = new Map([...agg("bitcoin", 200, 0.001, "BTC")]);
  const hlFunding = parseHlFunding([{ universe: [{ name: "BTC" }, { name: "kPEPE" }] }, [{ funding: "0.0000125" }, { funding: "-0.00002" }]]);
  assert.equal(hlFunding.get("KPEPE"), -0.00002);
  const docs = buildDocs(sol, { bin, hl }, { bitcoin: 100, bonk: 1 }, hlFunding);
  const btc = docs.find((d) => d.cgId === "bitcoin")!;
  assert.equal(btc.solShareOi, 0.1); // 100 / (100 + 700 + 200)
  assert.equal(btc.cexFunding8h, 0.0001); assert.equal(btc.hlFunding1h, 0.0000125); assert.equal(btc.exchanges, 2);
  assert.equal(docs.find((d) => d.cgId === "bonk")!.cexFunding8h, null); // period unknown for altcoins
  const sel = selectDocs(docs);
  // TINY is under $1M OI; AERO is listed on Solana under another CoinGecko id
  assert.deepEqual(sel.filter((d) => !d.onSolana).map((d) => d.symbol), ["HYPE"]);
});
