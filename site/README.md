# Perps on Solana — site

Static React + Vite front end for https://perpsonsolana.openapps.xyz.

It reads the JSON snapshots that the `snapshot` GitHub Action publishes to this repo's `data`
branch (`site/.env.production` sets `VITE_DATA_BASE` to
`https://raw.githubusercontent.com/Mangonsol/perpsonsolana/data`). If that is unreachable it
falls back to the copy of `../data/*.json` bundled at build time. Phoenix order books stream live
from Phoenix's public WebSocket in the browser. No API keys are used or needed in the site.

```bash
cd site
npm install
npm run dev      # local dev server
npm run build    # copies ../data into public/data, type-checks, builds to dist/
```

Pages: Overview, Protocols, Heatmaps, Compare and Solana vs CEX (the CoinGecko-powered comparison with Binance, OKX, Bybit and Hyperliquid).
