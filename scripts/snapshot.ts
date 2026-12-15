// No-cost data pipeline: runs the same ingest functions the OpenApps backend used, against a
// JSON-file store instead of the OpenApps datastore, and writes one JSON file per collection.
// The GitHub Action (.github/workflows/snapshot.yml) runs this every 15 minutes and publishes
// the files on the `data` branch; the site reads them from raw.githubusercontent.com.
//
//   node scripts/snapshot.ts [dataDir]        (default: ./data)
//   COINGECKO_API_KEY is read from the environment (GitHub secret / .env.local), never from code.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import ingestTick from "../functions/ingestTick.ts";
import ingestDaily from "../functions/ingestDaily.ts";
import ingestRisk from "../functions/ingestRisk.ts";

const DIR = process.argv[2] ?? "data";
const COLLECTIONS = ["live", "markets", "daily", "health", "risk"] as const;
mkdirSync(DIR, { recursive: true });

// path ("markets/phoenix__SOL") -> document
const store = new Map<string, any>();
for (const c of COLLECTIONS) {
  const f = join(DIR, `${c}.json`);
  if (!existsSync(f)) continue;
  for (const d of JSON.parse(readFileSync(f, "utf8"))) { const { id, ...doc } = d; store.set(`${c}/${id}`, doc); }
}
const metaFile = join(DIR, "meta.json");
const meta = existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, "utf8")) : {};

const ctx = {
  secrets: { get: async (n: string) => process.env[n] ?? null },
  env: {},
  bounded: {
    get: async (p: string) => store.get(p) ?? null,
    set: async (p: string, d: any) => { store.set(p, d); },
    delete: async (p: string) => { store.delete(p); },
    setMany: async (ws: { path: string; document: any }[]) => { for (const w of ws) store.set(w.path, w.document); },
  },
};

const now = new Date();
const hourKey = now.toISOString().slice(0, 13); // "2026-12-15T17"
const results: Record<string, any> = {};
const run = async (name: string, f: () => Promise<any>) => {
  const t = Date.now();
  try { results[name] = { ...(await f()), ms: Date.now() - t }; }
  catch (e: any) { results[name] = { ok: false, error: String(e?.message ?? e), ms: Date.now() - t }; }
  console.log(name, JSON.stringify(results[name]).slice(0, 400));
};

// Local testing: SNAPSHOT_ONLY=tick,daily limits the steps; FORCE_DAILY=1 forces a full daily pass.
const only = process.env.SNAPSHOT_ONLY?.split(",");
const want = (s: string) => !only || only.includes(s);
if (want("tick")) await run("tick", () => ingestTick({ force: true }, ctx));
// The daily job decides by UTC hour what to do (full pass, Phoenix OI pass, Jupiter capture):
// run it once per hour, on the first snapshot of that hour.
if (want("daily") && (process.env.FORCE_DAILY === "1" || meta.lastDailyHour !== hourKey)) { await run("daily", () => ingestDaily(process.env.FORCE_DAILY === "1" ? { force: true } : {}, ctx)); meta.lastDailyHour = hourKey; }
if (want("risk")) await run("risk", () => ingestRisk({}, ctx));

for (const c of COLLECTIONS) {
  const docs = [...store].filter(([p]) => p.startsWith(`${c}/`)).map(([p, d]) => ({ id: p.slice(c.length + 1), ...d })).sort((a, b) => a.id.localeCompare(b.id));
  writeFileSync(join(DIR, `${c}.json`), JSON.stringify(docs));
}
writeFileSync(metaFile, JSON.stringify({ ...meta, generatedAt: Math.floor(now.getTime() / 1000), results }, null, 1));
const failed = Object.values(results).some((r: any) => r.ok === false && r.error);
process.exit(failed ? 1 : 0);
