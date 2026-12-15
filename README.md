# Perps on Solana

Live analytics for every Solana perpetual-futures venue (Phoenix, Jupiter, GM Trade, Imperial,
Fermi) in one place: volume, open interest, funding, fees, all-in trading cost, daily history,
and **Solana vs CEX**, which measures Solana perps against Binance, OKX, Bybit and Hyperliquid
using CoinGecko's derivatives data.

**Live site:** https://perpsonsolana.openapps.xyz

## Screenshots

**Solana vs CEX:** Solana's share of crypto perps, price and funding gaps, and big markets Solana doesn't list (CoinGecko data).

![Solana vs CEX](docs/screenshots/cex.png)

**Overview:** 24h volume by venue and by asset class, open interest by venue, long vs short.

![Overview](docs/screenshots/overview.png)

**Compare:** one market across all five venues: volume share, open interest, funding, fees and all-in cost.

![Compare BTC across venues](docs/screenshots/compare.png)

**Heatmaps:** where Solana perps volume concentrates, sized by 24h volume and colored by 24h change.

![Market heatmap](docs/screenshots/heatmaps.png)

## Solana vs CEX (new, built from Dec 1)

Three questions nobody answers for Solana perps today:

1. **How big is Solana in perps?** Solana's crypto perps open interest and 24h volume next to
   Binance, OKX, Bybit and Hyperliquid, and against every derivatives exchange CoinGecko tracks.
   Solana's FX, stock and commodity markets are left out so the comparison is like for like.
2. **Do Solana traders pay more or less than elsewhere?** For every Solana market:
   - **Premium:** perp price over spot. Solana is measured against CoinGecko spot, each exchange
     against its own index, so the gap shows where Solana longs pay up or get paid.
   - **Funding, annualized,** vs Hyperliquid (hourly on every market) and, for BTC, ETH and SOL,
     vs Binance/OKX/Bybit. CoinGecko doesn't publish each CEX market's settlement period and
     Binance settles many altcoins every 4h, so CEX altcoin funding isn't compared.
   - **Solana's share** of each token's perps open interest.
3. **What should Solana list next?** The largest perps markets on the four exchanges that no
   Solana venue lists, ranked by open interest.

## How the CoinGecko API is used

All CoinGecko calls run in the data pipeline (`functions/ingestCex.ts`), never in the browser,
so the key stays secret. Every value shown on the site is attributed to CoinGecko.

| Endpoint | Used for |
|---|---|
| `/derivatives/exchanges?order=open_interest_btc_desc` (all pages) | Open interest and 24h volume per exchange: Solana's share of the market |
| `/derivatives/exchanges/{id}?include_tickers=unexpired` for Binance, OKX, Bybit, Hyperliquid | Every perp: open interest, volume, basis vs index and funding, matched to Solana markets by CoinGecko coin id |
| `/simple/price` | Spot price per asset: the base for Solana's perp premium |
| `/coins/{id}/market_chart?days=1` | 24h price charts on asset pages (browser, keyless) |

The comparison refreshes hourly (about 8 calls an hour). A Pro/Analyst key is tried on
`pro-api.coingecko.com` first, then as a Demo key on `api.coingecko.com`; with no key the
public API is used. Hyperliquid funding comes from Hyperliquid's public API, because CoinGecko
rounds it to 0.001% per hour, too coarse for hourly funding.

## How Solana is used

- **Venues:** all five venues are Solana programs; data comes from their public APIs, the
  Phoenix WebSocket (live in the browser) and indexers, with sources named on every figure.
- **Solana vs CEX:** the Solana side is built from those venues' markets (open interest,
  marks, funding), matched to the rest of the market by CoinGecko coin id.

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
npm test                            # parser and CEX comparison tests
```

Local test switches: `SNAPSHOT_ONLY=tick,cex` runs only those steps; `FORCE_DAILY=1` forces the
full daily pass; `FORCE_CEX=1` refreshes the CEX comparison outside its hourly slot.

Site: see `site/README.md` (`npm run dev`; set `VITE_DATA_BASE` to the `data` branch URL, or it
uses the snapshot bundled at build time).

## Deploying the pipeline

1. Push this repo to GitHub (public repos get free Actions minutes).
2. Settings → Secrets and variables → Actions → New secret `COINGECKO_API_KEY`.
3. Actions → snapshot → Run workflow to publish the first `data` branch.
4. Trigger it every 15 minutes. GitHub's own `schedule` is in the workflow but can start late or
   not at all on new repos, so an external cron (for example cron-job.org) also calls
   `POST /repos/{owner}/{repo}/actions/workflows/snapshot.yml/dispatches` with `{"ref":"main"}`,
   using a fine-grained token limited to this repo with Actions: read and write.

## Data notes

- Missing values show "—" with the reason on hover, never as 0.
- GM Trade volume is self-reported; CoinGecko's own listing for GM Trade matches it. Most of it
  is FX pairs, which the Overview splits out by asset class.
- Jupiter publishes only a rolling 24h number, captured once a day at 00:00 UTC; days missed
  cannot be rebuilt.
- Exchange-reported volume on CoinGecko includes wash trading on some smaller exchanges; open
  interest is the more reliable size measure.

Data provided by [CoinGecko](https://www.coingecko.com/en/api).
