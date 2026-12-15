// Run an ingest function locally against an in-memory store: node scripts/run-local.ts ingestLive
const name = process.argv[2];
const store = new Map<string, any>();
const ctx = { secrets: { get: async (n: string) => process.env[n] ?? null }, bounded: {
  get: async (p: string) => store.get(p) ?? null,
  set: async (p: string, d: any) => { store.set(p, d); },
  delete: async (p: string) => { store.delete(p); },
  setMany: async (ws: any[]) => { for (const w of ws) store.set(w.path, w.document); },
} };
const fn = (await import(`../functions/${name}.ts`)).default;
const t0 = Date.now();
const res = await fn(JSON.parse(process.env.ARGS ?? "{}"), ctx);
console.log(JSON.stringify(res), `${Date.now() - t0}ms`, `${store.size} docs`);
const filter = process.argv[3];
for (const [k, v] of store) if (!filter || k.startsWith(filter)) console.log(k, JSON.stringify(v).slice(0, 260));
