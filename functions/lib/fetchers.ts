// Network layer: fetch each source and hand raw JSON to the pure parsers.
import { JUP_MINTS, parseFermi, parseGmTrade, parseImperial, parseJupiter, parsePhoenix, type MarketRow, type VenueLive } from "./venues.ts";

export const PHX = "https://perp-api.phoenix.trade";
export const JUP = "https://perps-api.jup.ag/v1";
export const IMP = "https://api.imperial.trade/api/v1";
export const GM_PAIRS = "https://solana.gmxapi.io/v1/pairs";
export const GM_SQUID = "https://gmx-solana-sqd.squids.live/gmx-solana-base:prod/api/graphql";
export const FERMI = "https://v1.fermi.trade";
export const LLAMA = "https://api.llama.fi";

export async function getJson(url: string, init: RequestInit = {}, timeoutMs = 12000): Promise<any> {
  const r = await fetch(url, { ...init, headers: { accept: "application/json", ...(init.headers ?? {}) }, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

// Honors 429 Retry-After (Phoenix allows ~14 quick requests, then asks for 2s).
export async function getJsonRetry(url: string, tries = 6): Promise<any> {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(12000) });
    if (r.ok) return r.json();
    if (r.status !== 429 || i >= tries - 1) throw new Error(`${r.status} ${url}`);
    const wait = Number(r.headers.get("retry-after")) || 2;
    await new Promise((res) => setTimeout(res, wait * 1000 + 100));
  }
}

export type Snapshot = { live: VenueLive; markets: MarketRow[] };

export const fetchers: Record<string, () => Promise<Snapshot>> = {
  async phoenix() {
    const [stats, markets] = await Promise.all([getJson(`${PHX}/v1/markets/stats/latest`), getJson(`${PHX}/v1/view/exchange/markets`)]);
    return parsePhoenix(stats, markets);
  },
  async jupiter() {
    const syms = Object.keys(JUP_MINTS);
    const [stats, pools, jlp] = await Promise.all([
      Promise.all(syms.map((s) => getJson(`${JUP}/market-stats?mint=${JUP_MINTS[s]}`))),
      Promise.all(syms.map((s) => getJson(`${JUP}/pool-info?mint=${JUP_MINTS[s]}`).catch(() => ({})))),
      getJson(`${JUP}/jlp-info`),
    ]);
    const by = (xs: any[]) => Object.fromEntries(syms.map((s, i) => [s, xs[i]]));
    return parseJupiter(by(stats), jlp, by(pools));
  },
  async gmtrade() {
    const [pairs, cg] = await Promise.all([
      getJson(GM_PAIRS),
      getJson("https://api.coingecko.com/api/v3/derivatives/exchanges/gmx-perpetuals-v2-solana?include_tickers=all", {}, 8000).catch(() => null),
    ]);
    return parseGmTrade(pairs, cg?.tickers ?? []);
  },
  async imperial() {
    const [summary, armada, oi] = await Promise.all([getJson(`${IMP}/stats/summary`), getJson(`${IMP}/armada/markets`), getJson(`${IMP}/stats/open-interest`).catch(() => null)]);
    return parseImperial(summary, armada, oi);
  },
  async fermi() {
    const now = Math.floor(Date.now() / 1000);
    const [vol, config, state] = await Promise.all([
      getJson(`${FERMI}/api/volume?start_timestamp=${now - 86400}&end_timestamp=${now}&limit=1&cursor=0`),
      getJson(`${FERMI}/config`).catch(() => null),
      getJson(`${FERMI}/state/markets`).catch(() => null),
    ]);
    return parseFermi(vol, config, state);
  },
};

export const VENUE_IDS = Object.keys(fetchers);

// Run all fetchers; one venue failing never blocks the others.
export async function snapshotAll(): Promise<Record<string, Snapshot | { error: string }>> {
  const out: Record<string, Snapshot | { error: string }> = {};
  await Promise.all(VENUE_IDS.map(async (v) => {
    try { out[v] = await fetchers[v](); } catch (e: any) { out[v] = { error: String(e?.message ?? e).slice(0, 200) }; }
  }));
  return out;
}
