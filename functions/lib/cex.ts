// Solana perps vs CEX perps: joins our Solana markets with CoinGecko derivatives data for
// Binance, OKX, Bybit (centralized) and Hyperliquid (the largest onchain rival).
// Pure functions only; the network layer lives in functions/ingestCex.ts.
//
// Funding is only comparable when both sides use the same period. CoinGecko reports CEX funding
// per settlement period without saying how long it is (Binance settles many altcoins every 4h,
// majors every 8h), so CEX funding is kept only for MAJORS, which settle every 8h on all three.
// Hyperliquid settles hourly on every market. For all other tokens the comparison uses the
// perp's premium over its index, which does not depend on the settlement period.

export const EXCHANGES = [
  { id: "binance_futures", key: "bin", name: "Binance", kind: "cex" },
  { id: "okex_swap", key: "okx", name: "OKX", kind: "cex" },
  { id: "bybit", key: "byb", name: "Bybit", kind: "cex" },
  { id: "hyperliquid", key: "hl", name: "Hyperliquid", kind: "onchain" },
] as const;
export type ExKey = (typeof EXCHANGES)[number]["key"];
export const CEX_KEYS: ExKey[] = ["bin", "okx", "byb"];

/** Coins whose funding settles every 8h on Binance, OKX and Bybit (checked 2026-12-15). */
export const MAJORS = new Set(["bitcoin", "ethereum", "solana"]);

// CoinGecko ids for Solana perps symbols no venue labels. Each was checked against
// /coins/markets (id and symbol match) on 2026-12-15. Not BB: Imperial's BB is a stock.
export const EXTRA_CG: Record<string, string> = {
  DOT: "polkadot", HBAR: "hedera-hashgraph", KAITO: "kaito", PENGU: "pudgy-penguins", SEI: "sei-network",
  STRK: "starknet", AERO: "aerodrome-finance", NMR: "numeraire", USELESS: "useless-3",
  PAXG: "pax-gold", "1000SHIB": "shiba-inu",
};
/** Perps quoted per 1000 tokens: the spot price is scaled before comparing. */
export const PRICE_SCALE: Record<string, number> = { "1000SHIB": 1000, KPEPE: 1000 };
/** A perp more than 20% from spot is a mismatched asset sharing a ticker, not a premium. */
export const MAX_PREMIUM_BPS = 2000;
/** Venues whose funding1h is real funding. Jupiter's is a borrow fee paid by both sides. */
const FUNDING_VENUES = new Set(["phoenix", "gmtrade", "imperial", "fermi"]);

const num = (x: any): number | null => { const n = Number(x); return x === null || x === undefined || x === "" || !Number.isFinite(n) ? null : n; };
const r1 = (x: number) => Math.round(x * 10) / 10;

export interface MarketDoc { venueId: string; symbol: string; asset?: string | null; mark?: number | null; oiUsd?: number | null; vol24h?: number | null; funding1h?: number | null; assetClass?: string | null; updatedAt: number }

export interface SolGroup { symbol: string; cgId: string; oi: number; vol: number; venues: string[]; funding1h: number | null; marks: Record<string, { mark: number; w: number }> }

/** One group per Solana crypto symbol with a CoinGecko id, from rows updated in the last maxAgeS. */
export function solGroups(rows: MarketDoc[], now: number, maxAgeS = 2 * 3600): SolGroup[] {
  const by = new Map<string, SolGroup & { fw: number; fs: number }>();
  for (const r of rows) {
    if (now - r.updatedAt > maxAgeS) continue;
    if (r.assetClass && r.assetClass !== "crypto") continue;
    const cgId = r.asset || EXTRA_CG[r.symbol];
    if (!cgId) continue;
    let g = by.get(cgId);
    if (!g) { g = { symbol: r.symbol, cgId, oi: 0, vol: 0, venues: [], funding1h: null, marks: {}, fw: 0, fs: 0 }; by.set(cgId, g); }
    const oi = num(r.oiUsd) ?? 0, vol = num(r.vol24h) ?? 0;
    g.oi += oi; g.vol += vol;
    if (!g.venues.includes(r.venueId)) g.venues.push(r.venueId);
    const f = num(r.funding1h);
    if (f !== null && FUNDING_VENUES.has(r.venueId) && oi > 0) { g.fs += f * oi; g.fw += oi; }
    const m = num(r.mark);
    if (m !== null && m > 0) g.marks[r.venueId] = { mark: m / (PRICE_SCALE[r.symbol] ?? 1), w: Math.max(oi, 1) };
  }
  return [...by.values()].map(({ fw, fs, ...g }) => ({ ...g, funding1h: fw > 0 ? fs / fw : null }));
}

/** OI-weighted Solana premium over CoinGecko spot, in bps; null when no usable mark. */
export function solPremiumBps(g: SolGroup, spot: number | null): number | null {
  if (!spot) return null;
  let s = 0, w = 0;
  for (const { mark, w: wt } of Object.values(g.marks)) {
    const b = (mark / spot - 1) * 1e4;
    if (Math.abs(b) > MAX_PREMIUM_BPS) continue;
    s += b * wt; w += wt;
  }
  return w ? r1(s / w) : null;
}

export interface ExAgg { symbol: string; oi: number; vol: number; basisBps: number | null; funding: number | null }

/** CoinGecko /derivatives/exchanges/{id}?include_tickers=unexpired -> per coin: OI, volume,
 * OI-weighted basis (bps) and funding (CoinGecko's % per period, as a fraction). */
export function aggregateTickers(tickers: any[]): Map<string, ExAgg> {
  const acc = new Map<string, ExAgg & { bw: number; bs: number; fw: number; fs: number }>();
  for (const t of tickers ?? []) {
    if (t?.contract_type !== "perpetual" || !t.coin_id || t.rwa_id || t.expired_at) continue;
    const oi = num(t.open_interest_usd) ?? 0, vol = num(t.converted_volume?.usd) ?? 0;
    let a = acc.get(t.coin_id);
    if (!a) { a = { symbol: String(t.base ?? "").toUpperCase(), oi: 0, vol: 0, basisBps: null, funding: null, bw: 0, bs: 0, fw: 0, fs: 0 }; acc.set(t.coin_id, a); }
    a.oi += oi; a.vol += vol;
    const b = num(t.index_basis_percentage), f = num(t.funding_rate), w = Math.max(oi, 1);
    if (b !== null && Math.abs(b * 100) <= MAX_PREMIUM_BPS) { a.bs += b * 100 * w; a.bw += w; }
    if (f !== null) { a.fs += (f / 100) * w; a.fw += w; }
  }
  const out = new Map<string, ExAgg>();
  for (const [id, { bw, bs, fw, fs, ...a }] of acc) out.set(id, { ...a, basisBps: bw ? r1(bs / bw) : null, funding: fw ? fs / fw : null });
  return out;
}

export interface CexDoc {
  symbol: string; cgId: string; onSolana: boolean;
  solOi: number | null; solVol: number | null; solVenues: number; solFunding1h: number | null; solPremBps: number | null;
  binOi: number | null; okxOi: number | null; bybOi: number | null; hlOi: number | null;
  cexOi: number; cexVol: number; hlVol: number | null;
  cexBasisBps: number | null; hlBasisBps: number | null;
  /** Fraction per 8h, majors only (see MAJORS). */ cexFunding8h: number | null;
  /** Fraction per hour, from Hyperliquid's own API (CoinGecko rounds it to 0.001%). */ hlFunding1h: number | null;
  solShareOi: number | null; exchanges: number;
}

/** One doc per coin: every Solana market, plus coins listed elsewhere but not on Solana. */
export function buildDocs(sol: SolGroup[], ex: Partial<Record<ExKey, Map<string, ExAgg>>>, spot: Record<string, number | null>, hlFunding: Map<string, number> = new Map()): CexDoc[] {
  const ids = new Set<string>([...sol.map((g) => g.cgId), ...Object.values(ex).flatMap((m) => [...(m?.keys() ?? [])])]);
  const solBy = new Map(sol.map((g) => [g.cgId, g]));
  const docs: CexDoc[] = [];
  for (const id of ids) {
    const g = solBy.get(id);
    const at = (k: ExKey) => ex[k]?.get(id) ?? null;
    const cex = CEX_KEYS.map(at).filter((x): x is ExAgg => !!x);
    const hl = at("hl");
    const cexOi = cex.reduce((a, x) => a + x.oi, 0), cexVol = cex.reduce((a, x) => a + x.vol, 0);
    const wavg = (pick: (x: ExAgg) => number | null) => {
      let s = 0, w = 0;
      for (const x of cex) { const v = pick(x); if (v !== null) { s += v * Math.max(x.oi, 1); w += Math.max(x.oi, 1); } }
      return w ? s / w : null;
    };
    const basis = wavg((x) => x.basisBps);
    const symbol = g?.symbol ?? cex[0]?.symbol ?? hl?.symbol ?? id;
    const total = (g?.oi ?? 0) + cexOi + (hl?.oi ?? 0);
    docs.push({
      symbol, cgId: id, onSolana: !!g,
      solOi: g ? g.oi : null, solVol: g ? g.vol : null, solVenues: g?.venues.length ?? 0, solFunding1h: g?.funding1h ?? null,
      solPremBps: g ? solPremiumBps(g, spot[id] ?? null) : null,
      binOi: at("bin")?.oi ?? null, okxOi: at("okx")?.oi ?? null, bybOi: at("byb")?.oi ?? null, hlOi: hl?.oi ?? null,
      cexOi, cexVol, hlVol: hl?.vol ?? null,
      cexBasisBps: basis === null ? null : r1(basis), hlBasisBps: hl?.basisBps ?? null,
      cexFunding8h: MAJORS.has(id) ? wavg((x) => x.funding) : null,
      hlFunding1h: hl ? hlFunding.get(hl.symbol) ?? null : null,
      solShareOi: g && total > 0 ? g.oi / total : null,
      exchanges: cex.length + (hl ? 1 : 0),
    });
  }
  return docs;
}

/** Keep every Solana coin, and the largest coins Solana does not list (by OI elsewhere). */
export function selectDocs(docs: CexDoc[], missingTop = 40, minOi = 1e6): CexDoc[] {
  const sol = docs.filter((d) => d.onSolana);
  // A coin whose ticker Solana already lists is not "missing", even if the two sources file it
  // under different CoinGecko ids (e.g. AERO): stay conservative.
  const listed = new Set(sol.map((d) => d.symbol.toUpperCase().replace(/^(1000|K)(?=[A-Z])/, "")));
  const bare = (s: string) => s.toUpperCase().replace(/^(1000|K)(?=[A-Z]{3,})/, "");
  const missing = docs.filter((d) => !d.onSolana && !listed.has(bare(d.symbol)) && !listed.has(d.symbol.toUpperCase()) && d.cexOi + (d.hlOi ?? 0) >= minOi)
    .sort((a, b) => b.cexOi + (b.hlOi ?? 0) - (a.cexOi + (a.hlOi ?? 0))).slice(0, missingTop);
  return [...sol, ...missing];
}

/** Hyperliquid /info metaAndAssetCtxs -> hourly funding (fraction) by upper-case coin name. */
export function parseHlFunding(res: any): Map<string, number> {
  const out = new Map<string, number>();
  const [meta, ctxs] = Array.isArray(res) ? res : [];
  (meta?.universe ?? []).forEach((u: any, i: number) => { const f = num(ctxs?.[i]?.funding); if (u?.name && f !== null) out.set(String(u.name).toUpperCase(), f); });
  return out;
}
