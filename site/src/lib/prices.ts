import { useEffect, useState } from "react";
import { MARKETS, PROVENANCE, VENUE_MARKETS, samplePriceSeries } from "./data";

// Real 24h price path. Sources, in order:
//   1. Phoenix public 1h candles — every market Phoenix lists (crypto, stocks, FX, gold).
//   2. CoinGecko public market_chart — crypto with a CoinGecko id from the venue feeds.
// Both are CORS-open and keyless. A market neither covers gets null (no chart), never a
// made-up line. Only while the whole site is on sample data does the sample path show.
export type PriceSource = "phoenix" | "coingecko" | "sample";
export interface PriceSeries { pts: number[]; source: PriceSource }

const cache = new Map<string, { at: number; v: PriceSeries | null }>();
const TTL = 5 * 60_000;

async function phoenix(sym: string): Promise<number[] | null> {
  const r = await fetch(`https://perp-api.phoenix.trade/v1/candles/${encodeURIComponent(sym)}?timeframe=1h&limit=24`);
  if (!r.ok) return null;
  const v = ((await r.json()) ?? []).map((x: any) => Number(x.markClose ?? x.close)).filter(Number.isFinite);
  return v.length >= 6 ? v : null;
}

async function coingecko(id: string): Promise<number[] | null> {
  const r = await fetch(`https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=1`);
  if (!r.ok) return null;
  const v: number[] = ((await r.json())?.prices ?? []).map((p: [number, number]) => p[1]).filter(Number.isFinite);
  if (v.length < 6) return null;
  // ~5-minute points: thin to about 48 so the sparkline matches Phoenix's density.
  const step = Math.max(1, Math.floor(v.length / 48));
  return v.filter((_, i) => i % step === 0 || i === v.length - 1);
}

export function usePriceSeries(sym: string): PriceSeries | null {
  const sample = PROVENANCE.markets === "sample";
  const onPhoenix = VENUE_MARKETS.some((m) => m.venueId === "phoenix" && m.sym === sym);
  const cgId = MARKETS[sym]?.cgId;
  const key = `${sym}|${onPhoenix ? "p" : cgId ?? "-"}`;
  const [v, setV] = useState<PriceSeries | null>(cache.get(key)?.v ?? null);
  useEffect(() => {
    if (sample) return;
    const c = cache.get(key);
    if (c && Date.now() - c.at < TTL) { setV(c.v); return; }
    if (!onPhoenix && !cgId) { setV(null); return; }
    let off = false;
    (async () => {
      let out: PriceSeries | null = null;
      try {
        if (onPhoenix) { const p = await phoenix(sym); if (p) out = { pts: p, source: "phoenix" }; }
        if (!out && cgId) { const p = await coingecko(cgId); if (p) out = { pts: p, source: "coingecko" }; }
      } catch { out = null; }
      cache.set(key, { at: Date.now(), v: out });
      if (!off) setV(out);
    })();
    return () => { off = true; };
  }, [key, sample]);
  if (sample) return { pts: samplePriceSeries(sym), source: "sample" };
  return v;
}
