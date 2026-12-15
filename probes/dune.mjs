// Dune probe: runs SQL through the Dune API and saves each result to fixtures/dune_<name>.json.
// The key is read from the environment only — never pass it on the command line or commit it:
//   node --env-file=.env.local probes/dune.mjs schema jup_daily
import { writeFileSync } from "node:fs";

const KEY = process.env.DUNE_API_KEY;
if (!KEY) { console.error("DUNE_API_KEY is not set. Put it in .env.local (gitignored) and run with --env-file=.env.local"); process.exit(1); }
const API = "https://api.dune.com/api/v1";
const H = { "X-Dune-Api-Key": KEY, "Content-Type": "application/json" };

const JUP = "PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu";
const PROGRAMS = {
  jupiter: JUP,
  gmtrade: "Gmso1uvJnLbawvw7yezdfCDcPydwW2s2iqG3w6MDucLo",
  imperial: "ARmavNtb6xs7SpH3geahw434fwTrVw5BSvJf36CAbWKB",
  fermi: "FRMiX94PWHbndvySq8xyRx185GvPeggUeKaLmZgVdd4",
};

export async function runSql(sql, performance = "medium") {
  const r = await fetch(`${API}/sql/execute`, { method: "POST", headers: H, body: JSON.stringify({ sql, performance }) });
  const sub = await r.json();
  if (!r.ok || !sub.execution_id) throw new Error(`submit failed ${r.status}: ${JSON.stringify(sub)}`);
  const id = sub.execution_id;
  for (let i = 0; i < 180; i++) {
    await new Promise((s) => setTimeout(s, 2000));
    const st = await (await fetch(`${API}/execution/${id}/status`, { headers: H })).json();
    if (st.state === "QUERY_STATE_COMPLETED") {
      const res = await (await fetch(`${API}/execution/${id}/results?limit=100000`, { headers: H })).json();
      return { rows: res.result?.rows ?? [], columns: res.result?.metadata?.column_names, credits: st.execution_cost_credits, id };
    }
    if (/FAILED|CANCELLED|EXPIRED/.test(st.state)) throw new Error(`${st.state}: ${JSON.stringify(st.error ?? st)}`);
  }
  throw new Error("timed out after 6 minutes");
}

const DAYS = Number(process.env.DAYS ?? 45);
const Q = {
  // What decoded tables exist for each venue (cheap metadata query).
  schema: `SELECT table_schema, table_name FROM information_schema.tables
    WHERE table_schema IN ('jupiter_solana')
       OR regexp_like(table_schema, '(?i)gmsol|gmx_sol|gmtrade|phoenix|imperial|sunrise|fermi')
    ORDER BY 1, 2`,
  // Column names + a sample row of each Jupiter position event table.
  jup_cols: ["increasepositionevent", "instantincreasepositionevent", "decreasepositionevent", "instantdecreasepositionevent", "liquidatefullpositionevent"]
    .map((t) => `SELECT '${t}' AS tbl, * FROM (SELECT * FROM jupiter_solana.perpetuals_evt_${t} WHERE evt_block_time > now() - interval '2' hour LIMIT 1)`).join("\nUNION ALL\n"),
  // Jupiter daily notional volume per UTC day: opens + closes (sizeUsdDelta) plus full
  // liquidations (sizeUsd), all 6-decimal USD. Same method as DefiLlama's Jupiter perps adapter.
  // Run jup_cols first: if Dune names the fields differently, fix them here before trusting it.
  // Check: the Dec 5 row should be near the 00 UTC capture stored in daily/jupiter__2026-12-05 ($306.2M).
  jup_daily: `WITH v AS (
      SELECT evt_block_time AS t, sizeUsdDelta / 1e6 AS usd, 'increase' AS kind FROM jupiter_solana.perpetuals_evt_increasepositionevent
      UNION ALL SELECT evt_block_time, sizeUsdDelta / 1e6, 'increase' FROM jupiter_solana.perpetuals_evt_instantincreasepositionevent
      UNION ALL SELECT evt_block_time, sizeUsdDelta / 1e6, 'decrease' FROM jupiter_solana.perpetuals_evt_decreasepositionevent
      UNION ALL SELECT evt_block_time, sizeUsdDelta / 1e6, 'decrease' FROM jupiter_solana.perpetuals_evt_instantdecreasepositionevent
      UNION ALL SELECT evt_block_time, sizeUsd / 1e6, 'liquidation' FROM jupiter_solana.perpetuals_evt_liquidatefullpositionevent
    )
    SELECT CAST(date_trunc('day', t) AS date) AS day, sum(usd) AS volume_usd,
      sum(CASE WHEN kind = 'increase' THEN usd END) AS open_usd,
      sum(CASE WHEN kind = 'decrease' THEN usd END) AS close_usd,
      sum(CASE WHEN kind = 'liquidation' THEN usd END) AS liq_usd, count(*) AS events
    FROM v
    WHERE t >= date_trunc('day', now()) - interval '${DAYS}' day AND t < date_trunc('day', now())
    GROUP BY 1 ORDER BY 1`,
  // Is each venue program indexed on Dune, and up to when? (last 2 days, successful calls)
  coverage: `SELECT executing_account, date_trunc('day', block_time) AS day, count(*) AS calls, max(block_time) AS last_seen
    FROM solana.instruction_calls
    WHERE executing_account IN (${Object.values(PROGRAMS).map((p) => `'${p}'`).join(",")})
      AND tx_success AND block_time > now() - interval '2' day
    GROUP BY 1, 2 ORDER BY 1, 2`,
};

const want = process.argv.slice(2);
if (!want.length) { console.log("queries:", Object.keys(Q).join(", "), "| env DAYS (default 45)"); process.exit(0); }
for (const name of want) {
  if (!Q[name]) { console.error("unknown query", name); continue; }
  const t = Date.now();
  try {
    const out = await runSql(Q[name]);
    writeFileSync(`fixtures/dune_${name}.json`, JSON.stringify({ query: name, sql: Q[name], fetchedAt: new Date().toISOString(), ...out }, null, 1));
    console.log(`${name}: ${out.rows.length} rows, ${out.credits ?? "?"} credits, ${((Date.now() - t) / 1000).toFixed(0)}s`);
  } catch (e) { console.error(`${name}: ${e.message}`); }
}
export { Q, PROGRAMS };
