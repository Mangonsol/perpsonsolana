// Probe every data source: call it, print the real response shape, save a fixture.
// Usage: node probes/probe.mjs [sourceName]   (env: COINGECKO_API_KEY, SOLANA_RPC_URL optional)
import { writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
await mkdir(FIX, { recursive: true });

const PHX = "https://perp-api.phoenix.trade";
const IMP = "https://api.imperial.trade/api/v1";
const LLAMA = "https://api.llama.fi";
const CG_KEY = process.env.COINGECKO_API_KEY;
const CG = CG_KEY ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
const RPC = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

// DefiLlama slugs for in-scope venues (Velocity removed from scope).
const LLAMA_SLUGS = { jupiter: "jupiter-perpetual-exchange", phoenix: "phoenix-perp", gmtrade: "gmx-solana", imperial: "imperial", fermi: "fermi" };

const sources = {
  phoenix: [
    ["phoenix_markets", `${PHX}/exchange/markets`],
    ["phoenix_stats_latest", `${PHX}/v1/markets/stats/latest`],
    ["phoenix_fills_SOL", `${PHX}/v1/trades/SOL/fills?limit=50`],
    ["phoenix_funding_SOL", `${PHX}/v1/funding/SOL/rates`],
    ["phoenix_funding_overview", `${PHX}/v1/funding/overview`],
    ["phoenix_candles_SOL", `${PHX}/v1/candles/SOL?timeframe=1d`],
  ],
  imperial: [
    ["imperial_armada_markets", `${IMP}/armada/markets`],
    ["imperial_stats_summary", `${IMP}/stats/summary`],
    ["imperial_stats_markets", `${IMP}/stats/markets`],
    ["imperial_stats_oi", `${IMP}/stats/open-interest`],
    ["imperial_stats_volume", `${IMP}/stats/volume`],
    ["imperial_funding_rates", `${IMP}/funding-rates`],
  ],
  defillama: Object.entries(LLAMA_SLUGS).flatMap(([v, s]) => [
    [`llama_${v}_oi`, `${LLAMA}/summary/open-interest/${s}`],
    [`llama_${v}_fees`, `${LLAMA}/summary/fees/${s}`],
    [`llama_${v}_volume`, `${LLAMA}/summary/derivatives/${s}?dataType=dailyVolume`],
  ]),
  jupiter: ["So11111111111111111111111111111111111111112", "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh", "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs"]
    .map((m) => [`jupiter_market_stats_${m.slice(0, 4)}`, `https://perps-api.jup.ag/v1/market-stats?mint=${m}`]),
  gmtrade: [
    ["gmtrade_pairs", "https://solana.gmxapi.io/v1/pairs"],
  ],
  fermi: [
    ["fermi_config", "https://v1.fermi.trade/config"],
    ["fermi_volume", `https://v1.fermi.trade/api/volume?start_timestamp=${Math.floor(Date.now() / 1000) - 86400}&end_timestamp=${Math.floor(Date.now() / 1000)}&limit=1000&cursor=0`],
  ],
  coingecko: [
    ["cg_phoenix", `${CG}/derivatives/exchanges/phoenix?include_tickers=all`],
    ["cg_gmtrade", `${CG}/derivatives/exchanges/gmx-perpetuals-v2-solana?include_tickers=all`],
    ["cg_derivatives_exchanges", `${CG}/derivatives/exchanges?per_page=250`],
  ],
};

function shape(v, depth = 0) {
  if (depth > 3) return "…";
  if (Array.isArray(v)) return v.length ? [`len=${v.length}`, shape(v[0], depth + 1)] : [];
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).slice(0, 40).map(([k, x]) => [k, shape(x, depth + 1)]));
  return typeof v === "string" && v.length > 40 ? "string" : v;
}

async function get(name, url) {
  const headers = { accept: "application/json" };
  if (url.startsWith(CG) && CG_KEY) headers["x-cg-pro-api-key"] = CG_KEY;
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(25000) });
    const text = await r.text();
    let body; try { body = JSON.parse(text); } catch { body = text.slice(0, 300); }
    await writeFile(path.join(FIX, `${name}.json`), JSON.stringify({ url, status: r.status, fetchedAt: new Date().toISOString(), body }, null, 1));
    console.log(`\n## ${name}  ${r.status}  ${Date.now() - t0}ms  ${url}`);
    console.log(JSON.stringify(shape(body)).slice(0, 1500));
  } catch (e) {
    console.log(`\n## ${name}  ERROR ${e.message}  ${url}`);
  }
}

async function rpc(method, params) {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return r.json();
}

// Onchain: program account counts/sizes for Jupiter Perps, GM Trade (gmsol store), Fermi, Imperial.
const PROGRAMS = {
  jupiter_perps: "PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu",
  jupiter_pool: "5BUwFW4nRbftYTDMbgxykoFWqWHPzahFSNAaaaJtVKsq", // JLP pool account
  imperial: "ARmavNtb6xs7SpH3geahw434fwTrVw5BSvJf36CAbWKB",
  gmsol_store: "Gmso1uvJnLbawvw7yezdfCDcPydwW2s2iqG3w6MDucLo",
};
async function onchain() {
  for (const [name, addr] of Object.entries(PROGRAMS)) {
    const res = await rpc("getAccountInfo", [addr, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }]);
    const v = res.result?.value;
    console.log(`\n## onchain ${name} ${addr}: ${v ? `owner=${v.owner} executable=${v.executable} lamports=${v.lamports}` : JSON.stringify(res.error || "not found")}`);
    await writeFile(path.join(FIX, `onchain_${name}.json`), JSON.stringify({ addr, rpc: RPC.replace(/api-key=[^&]+/, "api-key=REDACTED"), res }, null, 1));
  }
}

const only = process.argv[2];
for (const [src, list] of Object.entries(sources)) {
  if (only && only !== src) continue;
  for (const [n, u] of list) await get(n, u);
}
if (!only || only === "onchain") await onchain();
