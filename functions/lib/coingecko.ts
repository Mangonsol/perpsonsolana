// CoinGecko client. The key comes from the environment / secret store (COINGECKO_API_KEY),
// never from code. A Pro key works only on pro-api, a Demo key only on api: try Pro first.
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
