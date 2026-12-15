// Hourly: UTC-day volume per venue (DefiLlama-matching method per venue), fees and OI
// history from DefiLlama's free endpoints, spike flags, cross-source health checks,
// and the venue registry.
import { FERMI, GM_SQUID, IMP, LLAMA, PHX, fetchers, getJson, getJsonRetry } from "./lib/fetchers.ts";
import { diffPct, gmDailyVolumes, imperialDailyVolumes, llamaSeries, spikeFlags } from "./lib/venues.ts";
import { VENUES } from "./lib/registry.ts";
import { clean } from "./ingestLive.ts";

const DAYS = 45;
const LLAMA_SLUG: Record<string, string> = { jupiter: "jupiter-perpetual-exchange", phoenix: "phoenix-perp", gmtrade: "gmx-solana", imperial: "imperial" };

// oi: the venue's own daily OI where it publishes one, else DefiLlama's. oiRef: DefiLlama's, kept for the health check.
type Day = { volume?: number; fees?: number; oi?: number; oiRef?: number; oiSource?: string; volSource?: string; flag?: string };

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

// Runs hourly, but the full pass (every source, fees, OI, flags, health) only every 6 hours.
// Other hours only do the Jupiter capture, which must land in the 00-06 UTC window.
export const FULL_EVERY_H = 6;

export default async function (args: any, ctx: any) {
  const now = Math.floor(Date.now() / 1000);
  const todayStart = Math.floor(now / 86400) * 86400;
  const hour = Math.floor((now - todayStart) / 3600);
  // Phoenix daily OI is ~115 rate-limited calls, too slow to share a run with the Phoenix volume
  // walk under the 300s limit, so it gets its own pass 3h after each full pass (or args.part "oi").
  const oiPass = args?.part === "oi" || (args?.force !== true && hour % FULL_EVERY_H === 3);
  const full = !oiPass && (args?.force === true || hour % FULL_EVERY_H === 0);
  if (!full && !oiPass && hour >= 6) return { ok: true, skipped: `hour ${hour}: next full pass at ${Math.ceil(hour / FULL_EVERY_H) * FULL_EVERY_H}:00 UTC` };
  const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
  const minDay = iso(todayStart - DAYS * 86400);
  const data: Record<string, Map<string, Day>> = {};
  const day = (v: string, d: string) => { (data[v] ??= new Map()); const m = data[v]; if (!m.has(d)) m.set(d, {}); return m.get(d)!; };
  const errors: string[] = [];
  const attempt = async (name: string, f: () => Promise<void>) => { try { await f(); } catch (e: any) { errors.push(`${name}: ${e?.message ?? e}`); } };

  // --- Volume, one method per venue ---
  if (full) await attempt("gmtrade", async () => {
    const q = `{ volumeRecordDailies(where: {timestamp_gte: "${minDay}T00:00:00Z"}, orderBy: timestamp_ASC) { timestamp tradeVolume } }`;
    const res = await getJson(GM_SQUID, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: q }) }, 20000);
    for (const r of gmDailyVolumes(res)) Object.assign(day("gmtrade", r.day), { volume: r.volume, volSource: "gmx-solana squid volumeRecordDailies" });
  });
  if (full) await attempt("imperial", async () => {
    const res = await getJson(`${IMP}/stats/volume?period=90d&grouping=day`);
    for (const r of imperialDailyVolumes(res)) if (r.day >= minDay) Object.assign(day("imperial", r.day), { volume: r.volume, volSource: "imperial /stats/volume sunriseUsd (own fills)" });
  });
  if (full) await attempt("phoenix", async () => {
    const markets: any[] = await getJsonRetry(`${PHX}/v1/view/exchange/markets`);
    // Full backfill once, then only the last 3 days. Sequential: Phoenix rate-limits bursts.
    const have = await ctx.bounded.get(`daily/phoenix__${iso(todayStart - 30 * 86400)}`).catch(() => null);
    // Normally the last 3 days; reach back further if any of the last 14 days is missing
    // (e.g. after the pipeline was down), since Phoenix candles cover the full window.
    let limit = have?.volume !== undefined ? 3 : DAYS;
    if (limit < DAYS) for (let k = 14; k >= 3; k--) {
      const row = await ctx.bounded.get(`daily/phoenix__${iso(todayStart - k * 86400)}`).catch(() => null);
      if (row?.volume === undefined) { limit = k + 1; break; }
    }
    const series: any[][] = [];
    // Any market failing after retries throws: a partial sum would understate the venue.
    for (const m of markets) series.push(await getJsonRetry(`${PHX}/v1/candles/${encodeURIComponent(m.symbol)}?timeframe=1d&limit=${limit}`));
    const by = new Map<number, number>();
    for (const candles of series) for (const c of candles ?? []) by.set(c.time, (by.get(c.time) ?? 0) + (Number(c.volumeQuote) || 0));
    for (const [t, v] of by) if (t >= (todayStart - (limit - 1) * 86400) * 1000) Object.assign(day("phoenix", iso(t / 1000)), { volume: v, volSource: "phoenix 1d candles volumeQuote, all markets" });
  });
  // Phoenix daily OI: /v1/market/{symbol}/stats 1d snapshots (base units x mark). A snapshot at
  // 00:00 UTC is the previous day's closing OI. Any market failing drops the whole series.
  if (oiPass) await attempt("phoenix oi", async () => {
    const markets: any[] = await getJsonRetry(`${PHX}/v1/view/exchange/markets`);
    const have = await ctx.bounded.get(`daily/phoenix__${iso(todayStart - 30 * 86400)}`).catch(() => null);
    const n = have?.oiSource?.startsWith("phoenix") ? 4 : DAYS + 1;
    const start = new Date((todayStart - (n - 1) * 86400) * 1000).toISOString();
    const by = new Map<string, number>();
    const all = await pool(markets, 3, (m: any) => getJsonRetry(`${PHX}/v1/market/${encodeURIComponent(m.symbol)}/stats?timeframe=1d&limit=${n}&start_time=${start}`, 12));
    for (const r of all) {
      for (const s of r?.stats ?? []) {
        const oi = Number(s.open_interest) * Number(s.mark_price);
        if (!Number.isFinite(oi)) continue;
        const d = iso(Date.parse(s.timestamp) / 1000 - 86400);
        by.set(d, (by.get(d) ?? 0) + oi);
      }
    }
    for (const [d, oi] of by) if (d >= minDay && d < iso(todayStart)) Object.assign(day("phoenix", d), { oi, oiSource: "phoenix /v1/market/{symbol}/stats 1d, all markets" });
  });
  // Imperial daily OI: its own positions, one call.
  if (full) await attempt("imperial oi", async () => {
    const res = await getJson(`${IMP}/stats/open-interest/history?period=90d&grouping=day`);
    for (const r of res?.rows ?? []) {
      const d = String(r.timestamp).slice(0, 10), oi = Number(r.oiUsd);
      if (Number.isFinite(oi) && d >= minDay && d < iso(todayStart)) Object.assign(day("imperial", d), { oi, oiSource: "imperial /stats/open-interest/history (own positions)" });
    }
  });
  if (full) await attempt("fermi", async () => {
    const starts = Array.from({ length: 31 }, (_, i) => todayStart - i * 86400);
    const res = await pool(starts, 4, (s) => getJson(`${FERMI}/api/volume?start_timestamp=${s}&end_timestamp=${Math.min(s + 86400, now)}&limit=1&cursor=0`).catch(() => null));
    starts.forEach((s, i) => { const v = Number(res[i]?.dailyVolume); if (Number.isFinite(v)) Object.assign(day("fermi", iso(s)), { volume: v, volSource: "v1.fermi.trade/api/volume" }); });
  });
  // Jupiter publishes only a rolling 24h number. Like DefiLlama (runAtCurrTime), the
  // value read during 00:00-01:00 UTC is recorded as the previous UTC day.
  await attempt("jupiter", async () => {
    const s = await fetchers.jupiter();
    const target = iso(todayStart - 86400);
    const existing = await ctx.bounded.get(`daily/jupiter__${target}`).catch(() => null);
    // Late capture only in the first 6h of the day; after that the window has drifted too far.
    if (now - todayStart < 3600 || (existing?.volume === undefined && now - todayStart < 6 * 3600)) {
      Object.assign(day("jupiter", target), { volume: s.live.vol24h ?? undefined, volSource: now - todayStart < 3600 ? "jup market-stats rolling 24h at 00 UTC" : "jup market-stats rolling 24h (late capture)" });
    }
    // No "today" row for Jupiter: a rolling 24h number is not a partial UTC day, and mixing the two would be wrong.
    await ctx.bounded.delete(`daily/jupiter__${iso(todayStart)}`).catch(() => null);
  });

  // --- Fees + OI history (DefiLlama free endpoints) ---
  if (full) for (const [v, slug] of Object.entries(LLAMA_SLUG)) {
    await attempt(`llama fees ${v}`, async () => {
      for (const p of llamaSeries(await getJson(`${LLAMA}/summary/fees/${slug}`))) if (p.day >= minDay) day(v, p.day).fees = p.value;
    });
    if (v !== "imperial") await attempt(`llama oi ${v}`, async () => {
      for (const p of llamaSeries(await getJson(`${LLAMA}/summary/open-interest/${slug}`))) if (p.day >= minDay) {
        const x = day(v, p.day);
        x.oiRef = p.value;
        // Venue-native OI wins; DefiLlama fills in where the venue publishes no history.
        if (x.oi === undefined) Object.assign(x, { oi: p.value, oiSource: "DefiLlama open-interest" });
      }
    });
  }

  // --- Spike flags (completed days only) ---
  for (const [v, m] of Object.entries(data)) {
    const series = [...m.entries()].filter(([d, x]) => x.volume !== undefined && d < iso(todayStart)).map(([d, x]) => ({ day: d, volume: x.volume! }));
    for (const [d, flag] of spikeFlags(series)) m.get(d)!.flag = flag;
  }

  // --- Write daily docs ---
  const rows = Object.entries(data).flatMap(([v, m]) => [...m].filter(([d]) => d >= minDay).map(([d, x]) => ({ v, d, x })));
  // A write replaces the stored doc, so every row is merged with what is already stored:
  // fields this run didn't fetch keep their stored value, and a stored venue-native OI is
  // never replaced by DefiLlama's.
  const keep = await pool(rows, 8, (r) => ctx.bounded.get(`daily/${r.v}__${r.d}`).catch(() => null));
  const writes: { path: string; document: Record<string, unknown> }[] = [];
  rows.forEach(({ v, d, x }, i) => {
    const old = keep[i] ?? {};
    const carried: Day = {};
    if (x.volume === undefined && old.volume !== undefined) Object.assign(carried, { volume: old.volume, volSource: old.volSource, flag: old.flag });
    if (x.fees === undefined && old.fees !== undefined) carried.fees = old.fees;
    if (x.oiRef === undefined && old.oiRef !== undefined) carried.oiRef = old.oiRef;
    const oldNative = old.oi !== undefined && old.oiSource && !String(old.oiSource).startsWith("DefiLlama");
    const newNative = x.oiSource !== undefined && !x.oiSource.startsWith("DefiLlama");
    if ((x.oi === undefined && old.oi !== undefined) || (oldNative && !newNative)) Object.assign(x, { oi: old.oi, oiSource: old.oiSource });
    writes.push({ path: `daily/${v}__${d}`, document: clean({ venueId: v, day: d, ...carried, ...x, updatedAt: now }) });
  });

  // --- Health: live OI vs DefiLlama's latest OI ---
  if (full) {
  const live = await Promise.all(["jupiter", "phoenix", "gmtrade"].map((v) => ctx.bounded.get(`live/${v}`).catch(() => null)));
  ["jupiter", "phoenix", "gmtrade"].forEach((v, i) => {
    const latest = [...(data[v]?.entries() ?? [])].filter(([, x]) => x.oiRef !== undefined).sort(([a], [b]) => b.localeCompare(a))[0];
    const ours = live[i]?.oi ?? null, ref = latest?.[1].oiRef ?? null, dp = diffPct(ours, ref);
    writes.push({ path: `health/${v}__oi`, document: clean({ venueId: v, metric: "oi", ours, ref, diffPct: dp, ok: dp !== null && Math.abs(dp) <= 15, refSource: `DefiLlama open-interest ${latest?.[0] ?? "n/a"}`, checkedAt: now }) });
  });

  // --- Venue registry ---
  for (const v of VENUES) writes.push({ path: `venues/${v.id}`, document: clean({ ...v, id: undefined }) });
  }

  for (let i = 0; i < writes.length; i += 50) await ctx.bounded.setMany(writes.slice(i, i + 50));
  return { ok: errors.length === 0, docs: writes.length, errors };
}
