// Pure parsers: raw venue/API JSON -> normalized rows. No I/O here, so every
// function is tested against fixtures/ (see tests/parsers.test.ts).
//
// Conventions (all normalized values):
//   USD amounts are plain dollars (Float).
//   funding1h is a FRACTION per hour (0.0001 = 0.01%/h). Positive = longs pay.
//   Order-book OI (Phoenix, Fermi, Imperial) = one side's notional, counted once.
//   Pool OI (Jupiter, GM Trade) = long + short notional; each position is its own
//   contract against the pool, the same rule DefiLlama's adapters use.

export type VenueId = "jupiter" | "gmtrade" | "phoenix" | "fermi" | "imperial";

export interface VenueLive {
  venueId: VenueId;
  takerFee?: number | null; // venue's base taker fee, fraction
  vol24h: number | null;
  oi: number | null;
  oiLong: number | null;
  oiShort: number | null;
  trades24h: number | null;
  traders24h: number | null;
  markets: number;
  volSource: string;
  oiSource: string;
}

export interface MarketRow {
  venueId: VenueId;
  symbol: string; // canonical base symbol, e.g. BTC
  asset: string | null; // CoinGecko id when known
  mark: number | null;
  index: number | null;
  oiUsd: number | null;
  vol24h: number | null;
  funding1h: number | null;
  change24h?: number | null; // 24h price change, PERCENT (2.5 = +2.5%)
  assetClass?: AssetClass;
  takerFee?: number | null; // fraction (0.00035 = 3.5 bps)
  allInCostBps?: number | null; // taker fee + spread/impact of a $100k market order, from the venue's book
}

type Level = [number, number]; // [price, size in base units]

/** Average fill of a market order of `usd` notional vs mid, in bps; null when the book can't fill it. */
export function impactBps(levels: Level[], mid: number, side: "buy" | "sell", usd = 100_000): number | null {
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

/** All-in cost in bps: taker fee + the average of buy-side and sell-side impact for `usd`. */
export function bookCostBps(bids: Level[], asks: Level[], feeBps: number, usd = 100_000): number | null {
  const b = [...bids].sort((x, y) => y[0] - x[0]), a = [...asks].sort((x, y) => x[0] - y[0]);
  if (!b.length || !a.length) return null;
  const mid = (b[0][0] + a[0][0]) / 2;
  const buy = impactBps(a, mid, "buy", usd), sell = impactBps(b, mid, "sell", usd);
  return buy === null || sell === null ? null : Math.round((feeBps + (buy + sell) / 2) * 100) / 100;
}

/** Cumulative depth levels ([price, running total]) → per-level sizes. */
export function fromCumulative(levels: Level[]): Level[] {
  return levels.map(([p, total], i) => [p, Math.max(0, total - (i ? levels[i - 1][1] : 0))]);
}

export type AssetClass = "crypto" | "equities" | "fx" | "commodities";
const FX = new Set(["EURUSD", "USDJPY", "GBPUSD", "AUDUSD", "USDCHF", "USDCAD", "NZDUSD", "EUR", "GBP", "JPY", "AUD", "CHF", "CAD", "NZD", "USDCNH", "USDMXN", "USDKRW"]);
const COMMODITIES = new Set(["XAU", "XAG", "XPT", "XPD", "XCU", "WTI", "BRENT", "NATGAS", "GOLD", "SILVER", "COPPER", "OIL", "PAXG"]);
// Phoenix publishes an asset class per market; it is the master list, the sets above fill gaps.
export function classify(sym: string, hint?: string | null, isRwa = false): AssetClass {
  if (FX.has(sym)) return "fx";
  if (COMMODITIES.has(sym)) return "commodities";
  if (hint === "equities" || hint === "commodities" || hint === "crypto" || hint === "fx") return hint;
  return isRwa ? "equities" : "crypto";
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
const sum = (xs: (number | null)[]) => xs.reduce<number>((a, b) => a + (b ?? 0), 0);

// One canonical symbol per asset so the same coin never shows twice.
const SYMBOL_ALIASES: Record<string, string> = { WBTC: "BTC", WETH: "ETH", WSOL: "SOL", XBT: "BTC" };
const KNOWN_CG: Record<string, string> = { SOL: "solana", BTC: "bitcoin", ETH: "ethereum" };
export function canonicalSymbol(raw: string): string {
  const base = raw.split(/[/\-[]/)[0].replace(/-?PERP$/i, "").toUpperCase().trim();
  return SYMBOL_ALIASES[base] ?? base;
}

// Collapse several pools/markets of the same asset on one venue into one row.
export function mergeByAsset(rows: MarketRow[]): MarketRow[] {
  const by = new Map<string, MarketRow & { _w: number }>();
  for (const r of rows) {
    const k = `${r.venueId}:${r.symbol}`;
    const prev = by.get(k);
    const w = r.oiUsd ?? 0;
    if (!prev) { by.set(k, { ...r, _w: w }); continue; }
    prev.oiUsd = (prev.oiUsd ?? 0) + (r.oiUsd ?? 0);
    prev.vol24h = (prev.vol24h ?? 0) + (r.vol24h ?? 0);
    if (w > prev._w) { prev.funding1h = r.funding1h; prev.mark = r.mark; prev.index = r.index; prev.change24h = r.change24h; prev._w = w; }
    prev.assetClass = prev.assetClass ?? r.assetClass; prev.takerFee = prev.takerFee ?? r.takerFee;
    prev.asset = prev.asset ?? r.asset;
  }
  return [...by.values()].map(({ _w, ...r }) => r);
}

// ---------- Phoenix ----------
// stats/latest: open_interest is base units; funding fields are PERCENT per hour
// (annualized_funding_rate == current_funding_rate * 8760).
export function parsePhoenix(statsLatest: any, markets: any[]): { live: VenueLive; markets: MarketRow[] } {
  const cg = new Map<string, string>();
  const meta = new Map<string, any>();
  for (const m of markets ?? []) { meta.set(m.symbol, m); if (m?.metadata?.coinGeckoId) cg.set(m.symbol, m.metadata.coinGeckoId); }
  const active = new Set((markets ?? []).filter((m) => m.marketStatus === "active").map((m) => m.symbol));
  const rows: MarketRow[] = (statsLatest?.markets ?? [])
    .filter((m: any) => active.size === 0 || active.has(m.symbol))
    .map((m: any) => {
      const mark = num(m.mark_price);
      const oiBase = num(m.open_interest);
      const f = num(m.current_funding_rate);
      const prev = num(m.prev_day_mark_price);
      const sym = canonicalSymbol(m.symbol);
      const md = meta.get(m.symbol);
      return {
        venueId: "phoenix", symbol: sym, asset: cg.get(m.symbol) ?? null,
        change24h: mark !== null && prev ? (mark / prev - 1) * 100 : null,
        assetClass: classify(sym, md?.metadata?.assetClass),
        takerFee: num(md?.takerFee),
        mark, index: num(m.oracle_price),
        oiUsd: mark !== null && oiBase !== null ? oiBase * mark : null,
        vol24h: num(m.day_volume_usd),
        funding1h: f === null ? null : f / 100,
      } satisfies MarketRow;
    });
  const merged = mergeByAsset(rows);
  return {
    live: {
      venueId: "phoenix", takerFee: 0.00035, vol24h: sum(merged.map((r) => r.vol24h)), oi: sum(merged.map((r) => r.oiUsd)),
      oiLong: null, oiShort: null, trades24h: null, traders24h: null, markets: merged.length,
      volSource: "phoenix /v1/markets/stats/latest day_volume_usd (rolling 24h)",
      oiSource: "phoenix open_interest x mark_price",
    },
    markets: merged,
  };
}

// UTC-day volume, DefiLlama method: sum the 1d candle volumeQuote of every market.
export function phoenixDayVolume(candlesByMarket: any[][], dayStartMs: number): number {
  let total = 0;
  for (const candles of candlesByMarket) {
    const c = (candles ?? []).find((x: any) => x.time === dayStartMs);
    total += num(c?.volumeQuote) ?? 0;
  }
  return total;
}

// ---------- Jupiter Perps ----------
// Volume: perps-api.jup.ag/v1/market-stats (the source DefiLlama's adapter uses).
// OI: jlp-info custodies mirror the onchain Custody accounts:
//   long OI  = locked tokens x price (each long locks its full size in the custody token)
//   short OI = globalShortSizes (USD, 6 decimals)
export const JUP_MINTS: Record<string, string> = {
  SOL: "So11111111111111111111111111111111111111112",
  BTC: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
  ETH: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs",
};
export function parseJupiter(stats: Record<string, any>, jlp: any, poolInfo: Record<string, any> = {}): { live: VenueLive; markets: MarketRow[] } {
  const custodies = new Map<string, any>();
  for (const c of jlp?.custodies ?? []) custodies.set(c.mint, c);
  let longT = 0, shortT = 0, jupFee: number | null = null;
  const rows: MarketRow[] = Object.entries(JUP_MINTS).map(([sym, mint]) => {
    const s = stats[sym] ?? {};
    const price = num(s.price);
    const c = custodies.get(mint);
    let oiLong: number | null = null, oiShort: number | null = null;
    if (c && price !== null) {
      const amt = num(c.aumTokenAmount), fmt = num(c.aumTokenAmountFormatted);
      const decimals = amt && fmt ? Math.round(Math.log10(amt / fmt)) : null;
      if (decimals !== null) oiLong = (num(c.locked) ?? 0) / 10 ** decimals * price;
      oiShort = (num(c.globalShortSizes) ?? 0) / 1e6;
    }
    longT += oiLong ?? 0; shortT += oiShort ?? 0;
    const borrow = num(poolInfo[sym]?.longBorrowRatePercent);
    const openFee = num(poolInfo[sym]?.openFeePercent);
    if (openFee !== null) jupFee = openFee / 100;
    return {
      venueId: "jupiter", symbol: sym, asset: KNOWN_CG[sym], mark: price, index: price,
      change24h: num(s.priceChange24H), assetClass: "crypto" as AssetClass, takerFee: openFee === null ? null : openFee / 100,
      oiUsd: oiLong === null && oiShort === null ? null : (oiLong ?? 0) + (oiShort ?? 0),
      // Jupiter's stats API has briefly returned volume 0 (and a bogus 24h change) for SOL, its
      // busiest market: a zero on a market with open interest is a bad read, not a quiet day.
      vol24h: num(s.volume) === 0 && (oiLong ?? 0) + (oiShort ?? 0) > 1e6 ? null : num(s.volume),
      funding1h: borrow === null ? null : borrow / 100, // Jupiter charges hourly borrow, not funding
    };
  });
  return {
    live: {
      venueId: "jupiter", takerFee: jupFee, vol24h: sum(rows.map((r) => r.vol24h)), oi: longT + shortT, oiLong: longT, oiShort: shortT,
      trades24h: null, traders24h: null, markets: rows.length,
      volSource: "perps-api.jup.ag/v1/market-stats volume (rolling 24h, SOL+BTC+ETH)",
      oiSource: "jlp-info custodies: locked x price + globalShortSizes",
    },
    markets: rows,
  };
}

// ---------- GM Trade (GMX-Solana) ----------
// solana.gmxapi.io/v1/pairs: open interest already USD; funding_rate is PERCENT per interval.
// cgTickers (optional): CoinGecko /derivatives/exchanges/gmx-perpetuals-v2-solana tickers, used only
// for per-pair 24h price change and the RWA marker. Never for volume totals.
export function parseGmTrade(pairs: any[], cgTickers: any[] = []): { live: VenueLive; markets: MarketRow[] } {
  const perps = (pairs ?? []).filter((p) => p.product_type === "Perpetual");
  const cg = new Map<string, any>();
  for (const t of cgTickers ?? []) cg.set(t.symbol, t);
  let L = 0, S = 0;
  const rows: MarketRow[] = perps.map((p) => {
    const l = num(p.long_open_interest) ?? 0, s = num(p.short_open_interest) ?? 0;
    L += l; S += s;
    const f = num(p.funding_rate), mins = num(p.funding_interval_minutes) ?? 60;
    const sym = canonicalSymbol(p.base_currency ?? p.ticker_id);
    const t = cg.get(p.ticker_id);
    return {
      venueId: "gmtrade", symbol: sym, asset: KNOWN_CG[sym] ?? t?.coin_id ?? null,
      change24h: t ? num(t.h24_percentage_change) : null,
      assetClass: classify(sym, null, !!t?.rwa_id),
      mark: num(p.last_price), index: num(p.last_price), oiUsd: l + s, vol24h: num(p.target_volume),
      funding1h: f === null ? null : (f / 100) * (60 / mins),
    };
  });
  const merged = mergeByAsset(rows);
  return {
    live: {
      venueId: "gmtrade", vol24h: sum(merged.map((r) => r.vol24h)), oi: L + S, oiLong: L, oiShort: S,
      trades24h: null, traders24h: null, markets: merged.length,
      volSource: "solana.gmxapi.io/v1/pairs target_volume (rolling 24h)",
      oiSource: "solana.gmxapi.io/v1/pairs long+short open interest",
    },
    markets: merged,
  };
}

// UTC-day volume, DefiLlama method: squid volumeRecordDailies.tradeVolume / 1e20.
export function gmDailyVolumes(squid: any): { day: string; volume: number }[] {
  const by = new Map<string, number>();
  for (const r of squid?.data?.volumeRecordDailies ?? []) {
    const day = String(r.timestamp).slice(0, 10);
    // tradeVolume is a 1e20-scaled integer string; BigInt keeps precision before scaling.
    const v = Number(BigInt(String(r.tradeVolume).split(".")[0]) / 10n ** 14n) / 1e6;
    by.set(day, (by.get(day) ?? 0) + v);
  }
  return [...by.entries()].map(([day, volume]) => ({ day, volume })).sort((a, b) => a.day.localeCompare(b.day));
}

// ---------- Imperial ----------
// Count ONLY Imperial's own book ("sunrise" = Armada). Routed legs (jupiter/phoenix/
// gmtrade/flash) are already counted on those venues and are excluded here.
export const IMPERIAL_OWN = "sunrise";
export function parseImperial(summary: any, armada: any[], oiStats: any = null): { live: VenueLive; markets: MarketRow[] } {
  const own = (summary?.venues ?? []).find((v: any) => v.venue === IMPERIAL_OWN);
  // /stats/open-interest is Imperial's own open positions (long + short), the documented OI endpoint.
  const oiRow = (oiStats?.rows ?? []).find((r: any) => r.label === IMPERIAL_OWN);
  const rows: MarketRow[] = (armada ?? []).map((m: any) => {
    const mark = num(m.markPrice), oi = num(m.openInterest), f = num(m.imperialFundingRate1hPct);
    const sym = canonicalSymbol(m.symbol);
    return {
      venueId: "imperial", symbol: sym, asset: KNOWN_CG[sym] ?? null, mark, index: num(m.indexPrice),
      change24h: num(m.dailyPriceChange), assetClass: classify(sym),
      oiUsd: mark !== null && oi !== null ? oi * mark : null, vol24h: num(m.volume24hUsd),
      funding1h: f === null ? null : f / 100,
    };
  });
  const merged = mergeByAsset(rows).filter((r) => (r.vol24h ?? 0) > 0 || (r.oiUsd ?? 0) > 0);
  return {
    live: {
      venueId: "imperial", vol24h: num(own?.volumeUsd), oi: num(oiRow?.totalUsd) ?? num(own?.openInterestUsd), oiLong: num(oiRow?.longUsd), oiShort: num(oiRow?.shortUsd),
      trades24h: null, traders24h: own?.traderCount ?? null, markets: merged.length,
      volSource: "imperial /stats/summary venues[sunrise] only (own fills, rolling 24h)",
      oiSource: oiRow ? "imperial /stats/open-interest (own positions, long + short)" : "imperial /stats/summary venues[sunrise] openInterestUsd",
    },
    markets: merged,
  };
}
export function imperialDailyVolumes(volume: any): { day: string; volume: number }[] {
  return (volume?.rows ?? []).map((r: any) => ({ day: String(r.timestamp).slice(0, 10), volume: num(r[`${IMPERIAL_OWN}Usd`]) ?? 0 }));
}

// ---------- Fermi ----------
export function parseFermi(vol: any, config: any, state: any = null): { live: VenueLive; markets: MarketRow[] } {
  const fee = num(config?.markets?.[0]?.fees?.taker_fee);
  const volBy = new Map<string, number | null>();
  for (const m of vol?.markets ?? []) volBy.set(canonicalSymbol(m.base_symbol ?? m.name), num(m.total_quote_ui));
  const cfgOf = (i: unknown) => (config?.markets ?? []).find((c: any) => String(c.market_index) === String(i));
  const items: any[] = state?.items ?? [];
  // /state/markets: mark, open interest (base units), hourly funding %, 24h change and a
  // 10-level cumulative book. Its volume_quote figure is ~10x quantity x price, so volume
  // stays on /api/volume.
  const rows: MarketRow[] = items.length ? items.map((it: any) => {
    const md = it.metadata ?? {}, mt = it.metrics ?? {};
    const sym = canonicalSymbol(md.base_symbol ?? md.name);
    const mark = num(mt.mark_price_ui), oiBase = num(mt.open_interest_base_ui), f = num(mt.funding_rate_hourly_pct);
    const takerFee = num(cfgOf(md.market_index)?.fees?.taker_fee) ?? fee;
    const lv = (xs: any[]) => (xs ?? []).map((x: any) => [Number(x.price_ui), Number(x.qty_ui)] as Level);
    const ob = it.orderbook_summary ?? {};
    const cum = ob.depth_mode === "cumulative";
    const bids = cum ? fromCumulative(lv(ob.bids)) : lv(ob.bids), asks = cum ? fromCumulative(lv(ob.asks)) : lv(ob.asks);
    return {
      venueId: "fermi", symbol: sym, asset: KNOWN_CG[sym] ?? null, mark, index: num(mt.oracle_price_ui),
      oiUsd: mark !== null && oiBase !== null ? oiBase * mark : null, vol24h: volBy.get(sym) ?? null,
      funding1h: f === null ? null : f / 100, change24h: num(it.trade_summary?.change_24h_pct),
      assetClass: classify(sym), takerFee,
      allInCostBps: takerFee === null ? null : bookCostBps(bids, asks, takerFee * 1e4),
    };
  }) : (vol?.markets ?? []).map((m: any) => {
    const sym = canonicalSymbol(m.base_symbol ?? m.name);
    return { venueId: "fermi", symbol: sym, asset: KNOWN_CG[sym] ?? null, mark: null, index: null, oiUsd: null, vol24h: num(m.total_quote_ui), funding1h: null,
      assetClass: classify(sym), takerFee: num(cfgOf(m.market)?.fees?.taker_fee) ?? fee };
  });
  const ois = rows.map((r) => r.oiUsd).filter((x): x is number => x !== null);
  return {
    live: {
      venueId: "fermi", takerFee: fee === null ? null : Math.round(fee * 1e6) / 1e6, vol24h: num(vol?.dailyVolume),
      oi: items.length && ois.length === rows.length ? sum(ois) : null, oiLong: null, oiShort: null,
      trades24h: num(vol?.total_trades), traders24h: num(vol?.unique_users),
      markets: (config?.markets ?? []).length || rows.length,
      volSource: "v1.fermi.trade/api/volume (DefiLlama method, rolling 24h)",
      oiSource: items.length ? "v1.fermi.trade/state/markets open_interest_base x mark" : "not published",
    },
    markets: rows,
  };
}

// ---------- DefiLlama (cross-check + fees/OI history) ----------
export function llamaSeries(summary: any): { day: string; value: number }[] {
  return (summary?.totalDataChart ?? []).map(([t, v]: [number, number]) => ({ day: new Date(t * 1000).toISOString().slice(0, 10), value: v }));
}

// Flag days whose volume is >= 3x the trailing 7-day median (possible incentive campaign / wash).
export function spikeFlags(days: { day: string; volume: number }[]): Map<string, string> {
  const out = new Map<string, string>();
  const sorted = [...days].sort((a, b) => a.day.localeCompare(b.day));
  for (let i = 7; i < sorted.length; i++) {
    const prev = sorted.slice(i - 7, i).map((d) => d.volume).sort((a, b) => a - b);
    const med = prev[3];
    if (med > 0 && sorted[i].volume >= 3 * med) out.set(sorted[i].day, `volume ${(sorted[i].volume / med).toFixed(1)}x 7d median`);
  }
  return out;
}

export function diffPct(ours: number | null, ref: number | null): number | null {
  if (ours === null || ref === null || ref === 0) return null;
  return ((ours - ref) / ref) * 100;
}

export const safeId = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "-");
