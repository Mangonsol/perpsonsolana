# Data sources — probe report (M1)

Probed 2026-12-06 ~00:45 UTC with `node probes/probe.mjs`. Every response is saved in `fixtures/`.
"Rolling 24h" means a trailing 24h window when we call it. "UTC day" means 00:00 to 24:00 UTC.

## Venues in scope
GM Trade, Jupiter Perps, Phoenix, Fermi, Imperial. Velocity is out of scope.
FlashTrade, Adrena and pre-hack Drift go on the archive page only.

## Per venue

### Phoenix (order book). Public, no key
| Need | Endpoint | Updates | Notes |
|---|---|---|---|
| Markets, fees, funding config | `GET perp-api.phoenix.trade/exchange/markets` | on change | 115 markets. `takerFee` 0.00035, `makerFee` 0.00005. Each has `metadata.coinGeckoId`, used as the canonical asset id. |
| Live stats, all markets | `GET /v1/markets/stats/latest` | ~1s (`timestamp_ms`) | `mark_price`, `oracle_price`, `open_interest` (base), `day_volume_usd` (rolling 24h), funding rates |
| UTC-day volume (DefiLlama method) | `GET /v1/candles/{sym}?timeframe=1d` | per candle | Sum `volumeQuote` per market for the day. This is exactly the DefiLlama adapter's method. |
| Trades | `GET /v1/trades/{sym}/fills` | live | cursor-paged |
| Funding history | `GET /v1/funding/{sym}/rates` | hourly | 168 points (7d) |
| **Streaming** | `wss://perp-api.phoenix.trade/v1/ws` | push | channels `marketStatsV2`, `allMids`, `fills`, `candles`, `l2Book` |

Rolling 24h: **$50.4M** volume, **$45.3M** OI (OI × mark). CoinGecko tickers agree ($50.6M / $45.3M).
⚠️ DefiLlama `normalized-volume` shows $93.7M for Dec 4. That is a different metric, so we don't use it. We'll check it against the UTC-day candle sum in M3.
Solflare Perps runs on Phoenix, so it's never added separately.

### Jupiter Perps (pool)
| Need | Endpoint | Updates | Notes |
|---|---|---|---|
| Rolling 24h volume per market | `GET perps-api.jup.ag/v1/market-stats?mint=` (SOL, BTC, ETH mints) | polled | DefiLlama's own volume adapter uses this endpoint. It's unofficial. |
| OI, pool state | onchain Pool `5BUwFW4n…` (verified, owner `PERPHjGB…`) + Custody accounts | `accountSubscribe` or poll | Decoding uses the public IDL. Needs a paid RPC for 1–2s polling. |
| Fees | DefiLlama `summary/fees/jupiter-perpetual-exchange` (free) | daily | |

Rolling 24h volume: **$312.3M** (SOL $164.4M, BTC $121.1M, ETH $26.7M).
⚠️ DefiLlama Jupiter OI fell from $63.0M (Dec 3) to $32.1M (Dec 4). That looks like a data problem, so we'll use onchain Custody reads as the source of truth.
⚠️ DefiLlama Jupiter fees are $1.92M/day. That's very high against $312M volume (about 60 bps). I'll check it in M3, since it may include LP fees and borrow fees.

### GM Trade (GMX-Solana pool)
| Need | Endpoint | Updates | Notes |
|---|---|---|---|
| Per-pair OI, funding, 24h volume | `GET solana.gmxapi.io/v1/pairs` | polled | GMX's official feed, in the same format as CoinGecko. DefiLlama's OI adapter uses it. |
| UTC-day volume (DefiLlama method) | GraphQL `gmx-solana-sqd.squids.live/gmx-solana-base:prod/api/graphql`, `volumeRecordDailies.tradeVolume / 1e20` | daily | DefiLlama's volume adapter uses this. |
| Live OI | onchain gmsol store `Gmso1uvJ…` (verified executable) | `accountSubscribe` | later, optional |

OI **$145.6M** (long + short). The pairs feed gives a rolling 24h volume of **$1.88B**, and CoinGecko gives $1.92B.
Squid UTC-day volume: Dec 1 $198M, Dec 2 $166M, Dec 3 $254M, Dec 4 $691M, **Dec 5 $2.07B**.
⚠️ Volume grew 10x in 3 days with no matching change in OI. That's consistent with an incentive campaign, so the UI will **flag** these days. CoinGecko's exchange total matches the pairs feed, so the "3x off" you saw probably happens during campaign spikes. Not confirmed yet.

### Imperial (prop-AMM RFQ, Solana settlement)
| Need | Endpoint | Updates | Notes |
|---|---|---|---|
| Summary | `GET api.imperial.trade/api/v1/stats/summary` | ~live (`asOf`) | the `venues[]` split |
| Daily volume | `GET /stats/volume` | daily rows | `sunriseUsd` + routed legs (`jupiterUsd`, `phoenixUsd`, …) |
| Per market | `GET /armada/markets` | live | `volume24hUsd`, `openInterest`, funding |
| Funding | `GET /funding-rates` | live | |
| Streaming | `/ws/market` (prices) | push | full URL not documented |

**Only Imperial's own fills count: venue `sunrise` (the Armada book).** Right now every routed leg (jupiter/phoenix/gmtrade/flash) is 0. The ingestion code still subtracts them explicitly.
Rolling 24h: **$14.1M**, OI **$0.92M**. UTC-day volume ranged from $11.5M to $27.0M over the last 7 days.
DefiLlama measures Imperial onchain via Dune (ACCEPT / PRIME_EXECUTE fills of program `ARmavNtb…`). Our cross-check is DefiLlama fees, which are free: $2.1k vs Imperial's $1.3k.

### Fermi (order book)
| Need | Endpoint | Notes |
|---|---|---|
| Config, fees, markets | `GET v1.fermi.trade/config` | program `FRMiX94PWHbndvySq8xyRx185GvPeggUeKaLmZgVdd4`, 3 markets |
| Volume (DefiLlama method) | `GET v1.fermi.trade/api/volume?start_timestamp&end_timestamp&cursor` | per-market totals plus a fill trace |

Rolling 24h: **$360.5k**, 389 trades, **2 unique users**. ⚠️ The UI will show the trader count next to Fermi's volume. Not on DefiLlama.

## DefiLlama free tier
- ❌ `summary/derivatives/*` and `overview/derivatives/*` return 402 (paywalled). Volume is not free.
- ✅ `summary/open-interest/*`, `summary/fees/*`, `protocol/*`, `summary/normalized-volume/*`, `summary/active-users/*` are free.
- Slugs: `jupiter-perpetual-exchange`, `phoenix-perp`, `gmx-solana`, `imperial` (fees only), plus `drift-trade`, `flashtrade` and `adrena-protocol` for the archive.

## CoinGecko
The public API works without a key (`/derivatives/exchanges/{phoenix|gmx-perpetuals-v2-solana}?include_tickers=all`). A Pro key raises the rate limit.
Per-ticker `open_interest_usd`, `funding_rate`, `index`, `index_basis_percentage`, `converted_volume.usd`. We never use exchange-level totals as a source.

## Decision: hybrid (direct sources first)
Volume always comes from the same source DefiLlama's adapter uses for that venue, so our numbers line up with the numbers people already quote.
DefiLlama's free OI and fees are a cross-check: any venue more than 15% off gets flagged in `source_health`.
