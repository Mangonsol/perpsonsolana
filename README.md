# Perps on Solana

Live analytics for every Solana perpetual-futures venue (Phoenix, Jupiter, GM Trade, Imperial,
Fermi) in one place: volume, open interest, funding, fees, all-in trading cost, daily history,
and a **Risk radar** that measures Solana perps against CoinGecko spot data.

**Live site:** https://perpsonsolana.openapps.xyz

## Screenshots

**Risk radar:** Solana-native tokens ranked by perps open interest ÷ Solana DEX liquidity (CoinGecko data).

![Risk radar](docs/screenshots/risk.png)

**Compare:** one market across all five venues: volume share, open interest, funding, fees and all-in cost.

![Compare BTC across venues](docs/screenshots/compare.png)

**Heatmaps:** where Solana perps volume concentrates, sized by 24h volume and colored by 24h change.

![Market heatmap](docs/screenshots/heatmaps.png)

## Risk radar (new, built from Dec 1)

Two questions nobody answers for Solana perps today:

1. **Are perps bigger than the spot market under them?** For every token whose home chain is
   Solana, perps open interest across all five venues ÷ the total value locked in that token's
   Solana DEX pools. Above 1×, a squeeze or liquidation cascade can push spot further than its
   onchain liquidity can absorb.
2. **Where do perps trade away from spot?** Each venue's mark price vs CoinGecko spot, in basis
   points, for ~50 crypto markets. Order-book venues (Phoenix, Imperial, Fermi) show real
   demand; oracle-priced venues (Jupiter, GM Trade) are shown separately.

## How the CoinGecko API is used

All CoinGecko calls run in the data pipeline (`functions/ingestRisk.ts`), never in the browser,
so the key stays secret. Every value shown on the site is attributed to CoinGecko.

| Endpoint | Used for |
|---|---|
| `/simple/price?ids=…&include_24hr_change=true&include_market_cap=true` | Spot price per asset: the base for each venue's perp premium, plus spot 24h change |
| `/coins/{id}` | The token's home chain (`asset_platform_id`) and Solana mint (`platforms.solana`), cached 7 days |
| `/onchain/networks/solana/tokens/multi/{mints}` | `total_reserve_in_usd` (Solana DEX liquidity) and 24h DEX volume per Solana-native token, 30 mints per call |
| `/coins/{id}/market_chart?days=1` | 24h price charts on asset pages (browser, keyless) |

A Pro/Analyst key is tried on `pro-api.coingecko.com` first, then as a Demo key on
`api.coingecko.com`. With no key, prices use the public API and onchain data uses GeckoTerminal.

## How Solana is used

- **Venues:** all five venues are Solana programs; data comes from their public APIs, the
  Phoenix WebSocket (live in the browser) and indexers, with sources named on every figure.
- **Spot side:** the Risk radar's liquidity is Solana DEX pool liquidity for Solana-native
  tokens (CoinGecko onchain data, network `solana`), matched by Solana mint address.

## Architecture (no running costs)

```
GitHub Action, every 15 min ── scripts/snapshot.ts ── functions/ingest*.ts ──> JSON files on the `data` branch
                                                                                     │
Site (static, React + Vite) <── raw.githubusercontent.com/Mangonsol/perpsonsolana/data/*.json ────────┘
                            <── Phoenix WebSocket (live prices)
```

The ingest functions are plain TypeScript (`(args, ctx)` with a small get/set store), so the
same code runs in the Action, locally, or on a serverless backend.

## Run it locally

Requires Node 24 (it runs TypeScript directly).

```bash
npm install
cp .env.example .env.local          # optional: add your CoinGecko key
node --env-file-if-exists=.env.local scripts/snapshot.ts data   # writes data/*.json
npm test                            # parser and risk tests
```

Local test switches: `SNAPSHOT_ONLY=tick,risk` runs only those steps; `FORCE_DAILY=1` forces the
full daily pass.

Site: see `site/README.md` (`npm run dev`; set `VITE_DATA_BASE` to the `data` branch URL, or it
uses the snapshot bundled at build time).

## Deploying the pipeline

1. Push this repo to GitHub (public repos get free Actions minutes).
2. Settings → Secrets and variables → Actions → New secret `COINGECKO_API_KEY`.
3. Actions → snapshot → Run workflow. It then runs every 15 minutes and publishes to `data`.

## Data notes

- Missing values show "—" with the reason on hover, never as 0.
- GM Trade volume is self-reported by its indexer and not independently verified.
- Jupiter publishes only a rolling 24h number, captured once a day at 00:00 UTC; days missed
  cannot be rebuilt.
- SOL is left out of the liquidity ratio: it is one side of nearly every Solana pool.

Data provided by [CoinGecko](https://www.coingecko.com/en/api).
