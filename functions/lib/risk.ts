// Perps risk radar: joins our perps markets (open interest, marks per venue) with CoinGecko
// spot data (price, and for Solana-native tokens the onchain DEX liquidity on Solana).
// Pure functions only; the network layer lives in functions/ingestRisk.ts.

export const VENUES = ["phoenix", "jupiter", "gmtrade", "imperial", "fermi"] as const;
export const WSOL = "So11111111111111111111111111111111111111112";

// CoinGecko ids for perps symbols no venue labels. Each was checked against
// /coins/markets (id and symbol match) on 2026-12-15. Not BB: Imperial's BB is a stock.
export const EXTRA_CG: Record<string, string> = {
  DOT: "polkadot", HBAR: "hedera-hashgraph", KAITO: "kaito", PENGU: "pudgy-penguins", SEI: "sei-network",
  STRK: "starknet", AERO: "aerodrome-finance", NMR: "numeraire", USELESS: "useless-3",
  PAXG: "pax-gold", "1000SHIB": "shiba-inu",
};
// Perps quoted per 1000 tokens: the spot price is scaled before comparing.
export const PRICE_SCALE: Record<string, number> = { "1000SHIB": 1000, KPEPE: 1000 };
// A perp more than 20% away from CoinGecko spot is a mismatched asset (e.g. a stock ticker that
// shares a token's symbol), not a premium: such values are dropped.
export const MAX_PREMIUM_BPS = 2000;

export interface MarketDoc { venueId: string; symbol: string; asset?: string | null; mark?: number | null; oiUsd?: number | null; assetClass?: string | null; updatedAt: number }
export interface Group { symbol: string; cgId: string; oiUsd: number | null; marks: Partial<Record<string, number>>; venueCount: number }

const num = (x: any): number | null => { const n = Number(x); return x === null || x === undefined || x === "" || !Number.isFinite(n) ? null : n; };

/** One group per crypto symbol with a CoinGecko id, from market rows updated in the last maxAgeS. */
export function groupMarkets(rows: MarketDoc[], now: number, maxAgeS = 2 * 3600): Group[] {
  const by = new Map<string, Group>();
  for (const r of rows) {
    if (now - r.updatedAt > maxAgeS) continue;
    if (r.assetClass && r.assetClass !== "crypto") continue;
    const cgId = r.asset || EXTRA_CG[r.symbol];
    let g = by.get(r.symbol);
    if (!g) { g = { symbol: r.symbol, cgId: cgId ?? "", oiUsd: null, marks: {}, venueCount: 0 }; by.set(r.symbol, g); }
    if (!g.cgId && cgId) g.cgId = cgId;
    g.venueCount++;
    const oi = num(r.oiUsd);
    if (oi !== null) g.oiUsd = (g.oiUsd ?? 0) + oi;
    const m = num(r.mark);
    if (m !== null && m > 0) g.marks[r.venueId] = m;
  }
  return [...by.values()].filter((g) => g.cgId);
}

export interface CoinMeta { home: "solana" | "other"; mint: string | null }
/** From /coins/{id}: is the token's home chain Solana, and its Solana mint (if any). */
export function coinMeta(id: string, coin: any): CoinMeta {
  if (id === "solana") return { home: "solana", mint: WSOL };
  const mint = coin?.platforms?.solana || coin?.detail_platforms?.solana?.contract_address || null;
  return { home: coin?.asset_platform_id === "solana" && mint ? "solana" : "other", mint: mint || null };
}

export interface TokenStats { liq: number | null; vol24h: number | null; price: number | null }
/** /onchain/networks/solana/tokens/multi/{addrs} -> stats per mint. */
export function parseTokens(res: any): Map<string, TokenStats> {
  const out = new Map<string, TokenStats>();
  for (const t of res?.data ?? []) {
    const a = t?.attributes ?? {};
    if (!a.address) continue;
    out.set(a.address, { liq: num(a.total_reserve_in_usd), vol24h: num(a.volume_usd?.h24), price: num(a.price_usd) });
  }
  return out;
}

export const premiumBps = (mark: number, spot: number) => Math.round((mark / spot - 1) * 1e4 * 10) / 10;

export interface RiskDoc {
  symbol: string; cgId: string; home: string; mint: string | null;
  spot: number | null; spotChange24h: number | null; mcap: number | null;
  oiUsd: number | null; venueCount: number;
  dexLiqUsd: number | null; dexVol24h: number | null; oiToLiq: number | null;
  premPhoenix: number | null; premJupiter: number | null; premGmtrade: number | null; premImperial: number | null; premFermi: number | null;
  maxAbsPremBps: number | null;
  spotSource: string; liqSource: string | null;
}

export function buildRisk(g: Group, price: any, meta: CoinMeta, tok: TokenStats | undefined): RiskDoc {
  const scale = PRICE_SCALE[g.symbol] ?? 1;
  const spotRaw = num(price?.usd);
  const spot = spotRaw === null ? null : spotRaw * scale;
  const prem = (v: string) => { if (!spot || !g.marks[v]) return null; const b = premiumBps(g.marks[v]!, spot); return Math.abs(b) > MAX_PREMIUM_BPS ? null : b; };
  const p = { premPhoenix: prem("phoenix"), premJupiter: prem("jupiter"), premGmtrade: prem("gmtrade"), premImperial: prem("imperial"), premFermi: prem("fermi") };
  const ps = Object.values(p).filter((x): x is number => x !== null);
  // SOL is one side of nearly every Solana pool, so its pool total is not comparable: no ratio.
  const comparable = meta.home === "solana" && g.cgId !== "solana";
  const liq = comparable ? tok?.liq ?? null : null;
  return {
    symbol: g.symbol, cgId: g.cgId, home: meta.home, mint: meta.mint,
    spot, spotChange24h: num(price?.usd_24h_change), mcap: num(price?.usd_market_cap),
    oiUsd: g.oiUsd, venueCount: g.venueCount,
    dexLiqUsd: liq, dexVol24h: comparable ? tok?.vol24h ?? null : null,
    oiToLiq: liq && g.oiUsd !== null ? Math.round((g.oiUsd / liq) * 1000) / 1000 : null,
    ...p,
    maxAbsPremBps: ps.length ? Math.max(...ps.map(Math.abs)) : null,
    spotSource: "CoinGecko /simple/price",
    liqSource: comparable ? "CoinGecko onchain /networks/solana/tokens total_reserve_in_usd" : null,
  };
}
