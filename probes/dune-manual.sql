-- Run these on dune.com in the free web editor (Create > New query), one at a time.
-- Paste, press Run, then export the results (or copy the table) and save them to
-- perps-on-solana/fixtures/ as dune_jup_daily.csv and dune_schema.csv.

-- 1) Jupiter perps daily volume, last 45 full UTC days.
--    Opens + closes (sizeUsdDelta) + full liquidations (sizeUsd), 6-decimal USD.
WITH v AS (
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
WHERE t >= date_trunc('day', now()) - interval '45' day AND t < date_trunc('day', now())
GROUP BY 1 ORDER BY 1;

-- 2) Which decoded tables Dune has for GM Trade and the other venues (cheap).
--    This tells us whether GM Trade's volume can be checked on Dune at all.
SELECT table_schema, table_name FROM information_schema.tables
WHERE regexp_like(table_schema, '(?i)gmsol|gmx_sol|gmtrade|phoenix|imperial|sunrise|fermi')
ORDER BY 1, 2;
