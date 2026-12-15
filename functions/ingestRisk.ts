// Perps risk radar ingest, every 30 minutes. For each crypto perps symbol:
//   CoinGecko /simple/price            spot price -> perp premium per venue
//   CoinGecko /coins/{id}              home chain + Solana mint (cached 7 days in the doc)
//   CoinGecko onchain tokens/multi     Solana DEX liquidity + volume for Solana-native tokens
// The CoinGecko key comes from the app secret store (COINGECKO_API_KEY), never from code.
import { snapshotAll } from "./lib/fetchers.ts";
import { marketWrites } from "./ingestMarkets.ts";
import { safeId } from "./lib/venues.ts";
import { buildRisk, coinMeta, groupMarkets, parseTokens, type CoinMeta, type MarketDoc } from "./lib/risk.ts";

const META_TTL = 7 * 86400;
const META_PER_RUN = 25; // spread first-time /coins/{id} lookups to stay inside Demo rate limits

type Tier = "pro" | "demo" | "public";
export function cgClient(key: string | null) {
  let tier: Tier | null = key ? null : "public";
  const base = (t: Tier) => (t === "pro" ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3");
  const headers = (t: Tier): Record<string, string> => (t === "pro" ? { "x-cg-pro-api-key": key! } : t === "demo" ? { "x-cg-demo-api-key": key! } : {});
  async function once(t: Tier, path: string) {
    for (let i = 0; ; i++) {
      const r = await fetch(base(t) + path, { headers: { accept: "application/json", ...headers(t) }, signal: AbortSignal.timeout(15000) });
      if (r.ok) return { ok: true as const, json: await r.json() };
      if (r.status === 429 && i < 4) { await new Promise((s) => setTimeout(s, (Number(r.headers.get("retry-after")) || 15) * 1000)); continue; }
      return { ok: false as const, status: r.status };
    }
  }
  return {
    get tier() { return tier; },
    async get(path: string): Promise<any> {
      if (!tier) {
        // A Pro (Analyst/Lite) key only works on pro-api; a Demo key only on api. Try Pro first.
        const p = await once("pro", path);
        if (p.ok) { tier = "pro"; return p.json; }
        tier = "demo";
      }
      const r = await once(tier, path);
      if (!r.ok) throw new Error(`coingecko ${tier} ${r.status} ${path.split("?")[0]}`);
      return r.json;
    },
  };
}

export default async function (_args: any, ctx: any) {
  const now = Math.floor(Date.now() / 1000);
  const errors: string[] = [];
  const key = (await ctx.secrets?.get?.("COINGECKO_API_KEY").catch(() => null)) ?? ctx.env?.COINGECKO_API_KEY ?? null;
  const cg = cgClient(key || null);

  const rows = marketWrites(await snapshotAll(), now).map((w) => w.document as MarketDoc);
  const groups = groupMarkets(rows, now);
  const ids = [...new Set(groups.map((g) => g.cgId))];

  // Spot prices: one call per 100 ids.
  const prices: Record<string, any> = {};
  for (let i = 0; i < ids.length; i += 100) {
    try { Object.assign(prices, await cg.get(`/simple/price?ids=${ids.slice(i, i + 100).join(",")}&vs_currencies=usd&include_24hr_change=true&include_market_cap=true`)); }
    catch (e: any) { errors.push(e.message); }
  }

  // Home chain + mint, cached in the stored doc.
  const meta = new Map<string, CoinMeta>();
  let fetched = 0;
  for (const g of groups) {
    const old = await ctx.bounded.get(`risk/${safeId(g.symbol)}`).catch(() => null);
    if (old?.cgId === g.cgId && old?.home && now - (old.metaAt ?? 0) < META_TTL) { meta.set(g.cgId, { home: old.home, mint: old.mint ?? null }); (meta.get(g.cgId) as any).metaAt = old.metaAt; continue; }
    if (meta.has(g.cgId) || fetched >= META_PER_RUN) continue;
    fetched++;
    try {
      const coin = await cg.get(`/coins/${encodeURIComponent(g.cgId)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`);
      meta.set(g.cgId, { ...coinMeta(g.cgId, coin), metaAt: now } as any);
    } catch (e: any) { errors.push(e.message); }
  }

  // Solana DEX liquidity for Solana-native tokens: 30 mints per call (the Demo-plan maximum).
  const mints = [...new Set([...meta.values()].filter((m) => m.home === "solana" && m.mint).map((m) => m.mint!))];
  const tokens = new Map<string, ReturnType<typeof parseTokens> extends Map<string, infer V> ? V : never>();
  for (let i = 0; i < mints.length; i += 30) {
    const path = `/networks/solana/tokens/multi/${mints.slice(i, i + 30).join(",")}`;
    // Without a key, CoinGecko's onchain API refuses; GeckoTerminal (CoinGecko's own keyless
    // onchain API) serves the same data. With a key the official API is always used.
    try { for (const [k, v] of parseTokens(cg.tier === "public" ? await gtGet(path) : await cg.get(`/onchain${path}`))) tokens.set(k, v); }
    catch (e: any) { errors.push(e.message); }
  }

  const writes = [];
  for (const g of groups) {
    const m = meta.get(g.cgId);
    if (!m || !prices[g.cgId]) continue; // no price this run: keep the previous doc rather than write a hole
    const doc = buildRisk(g, prices[g.cgId], m, m.mint ? tokens.get(m.mint) : undefined);
    if (doc.liqSource && cg.tier === "public") doc.liqSource = "GeckoTerminal (CoinGecko) /networks/solana/tokens total_reserve_in_usd";
    writes.push({ path: `risk/${safeId(g.symbol)}`, document: { ...strip(doc), metaAt: (m as any).metaAt ?? now, cgTier: cg.tier ?? "unknown", updatedAt: now } });
  }
  for (let i = 0; i < writes.length; i += 50) await ctx.bounded.setMany(writes.slice(i, i + 50));
  return { ok: errors.length === 0, tier: cg.tier, groups: groups.length, docs: writes.length, metaFetched: fetched, solanaNative: mints.length, errors };
}

async function gtGet(path: string) {
  for (let i = 0; ; i++) {
    const r = await fetch(`https://api.geckoterminal.com/api/v2${path}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15000) });
    if (r.ok) return r.json();
    if (r.status === 429 && i < 3) { await new Promise((s) => setTimeout(s, 20000)); continue; }
    throw new Error(`geckoterminal ${r.status} ${path.split("/multi/")[0]}`);
  }
}

// Optional fields are omitted rather than written as null.
function strip(o: Record<string, any>) { return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined)); }
