// Data feed: JSON snapshots published every 15 minutes by the GitHub Action
// (perps-on-solana/.github/workflows/snapshot.yml) on the repo's `data` branch.
// VITE_DATA_BASE = https://raw.githubusercontent.com/<owner>/<repo>/data
// Falls back to the copy bundled with the site (/data) if that host can't be reached.
import { useEffect, useState } from "react";

const BASES = [import.meta.env.VITE_DATA_BASE as string | undefined, "/data"].filter(Boolean) as string[];
const NAMES = ["live", "markets", "daily", "health", "cex", "cexvenues"] as const;
export type FeedName = (typeof NAMES)[number];
// Hourly extras: a missing file (e.g. before their first run) must not take the core feeds down.
const OPTIONAL = new Set<FeedName>(["cex", "cexvenues"]);
type State = { data: Partial<Record<FeedName, unknown[]>>; error: string | null; loaded: boolean };

let state: State = { data: {}, error: null, loaded: false };
const subs = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
const POLL_MS = 60_000;

let inflight: Promise<void> | null = null;
let started = false;

// One request set at a time, however many components ask.
function fetchAll(): Promise<void> {
  if (!inflight) inflight = doFetch().finally(() => { inflight = null; });
  return inflight;
}

async function doFetch() {
  for (const base of BASES) {
    try {
      const got = await Promise.all(NAMES.map(async (n) => {
        const r = await fetch(`${base}/${n}.json`, { cache: "no-cache" });
        if (!r.ok) { if (OPTIONAL.has(n) && r.status === 404) return [n, []] as const; throw new Error(`${r.status} ${n}`); }
        return [n, await r.json()] as const;
      }));
      state = { data: Object.fromEntries(got), error: null, loaded: true };
      subs.forEach((f) => f());
      return;
    } catch (e: any) { state = { ...state, error: String(e?.message ?? e) }; }
  }
  state = { ...state, loaded: true };
  subs.forEach((f) => f());
}

function schedule() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(async () => { if (!document.hidden) await fetchAll(); schedule(); }, POLL_MS);
}

function start() {
  if (started) return;
  started = true;
  fetchAll().then(schedule);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) fetchAll(); });
}

/** One collection, same shape the OpenApps useQuery returned: { data, error }. */
export function useFeed(name: FeedName): { data: unknown[] | undefined; error: string | null } {
  const [, bump] = useState(0);
  useEffect(() => { const f = () => bump((x) => x + 1); subs.add(f); start(); return () => { subs.delete(f); }; }, []);
  return { data: state.loaded ? state.data[name] ?? [] : undefined, error: state.error };
}
