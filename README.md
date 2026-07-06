# fx-dashboard

Personal, self-hosted dashboard for tracking currency/metal/crypto prices as
candlestick charts with technical indicators, built on Node.js + React.

## Quick start

```bash
npm install
cp .env.example .env   # fill in your API keys, or leave blank and edit Settings later
npm run build
npm start
```

Open http://localhost:4173. Requires **Node >= 22.5** (uses the built-in
`node:sqlite` module, so there's nothing native to compile on `npm install`).

For local development with hot reload (client on :5173, proxying API/WS calls
to the server on :4173):

```bash
npm run dev:server   # terminal 1
npm run dev:client   # terminal 2
```

## Features

- Candlestick charts (via TradingView `lightweight-charts`) per currency pair,
  with native mouse-wheel zoom and drag-to-pan — no extra UI controls needed.
  Granularities range from 10-second bars up to monthly bars; "quarterly" and
  "annual" views are simply what you see when you zoom out on the weekly/
  monthly granularity (there's no separate quarterly/annual candle size).
- Four toggleable indicators - ROC, Williams %R, RSI, STDDEV - each can be
  switched Off / drawn on top of the price chart / drawn in a compressed pane
  below it.
- One large "focused" chart plus a responsive grid of smaller tiles for every
  other enabled pair; clicking a tile focuses it and immediately fetches its
  latest data.
- Background polling (default every 10s, configurable) keeps prices current
  and drives a narrow red "connection lost" banner on any pair whose data
  source is failing. A manual "Refresh now" button forces an immediate fetch.
- Settings tab: choose which pairs are shown, the refresh interval, and the
  API credentials for each data source.

## Supported pairs

USD/EUR, USD/AUD, EUR/AUD, XAU/USD, BTC/USD, ETH/USD, JPY/AUD.

## Data sources

| Source | Used for | Notes |
|---|---|---|
| [OANDA](https://developer.oanda.com/rest-live-v20/introduction/) | all forex pairs + XAU/USD | Native historical OHLC candles at every granularity (practice/demo or live). Some pairs (USD/EUR, USD/AUD, JPY/AUD) are inverted client-side since OANDA only quotes the market-convention direction (EUR_USD, AUD_USD, AUD_JPY). |
| [Metals-API](https://metals-api.com/) | registered as a secondary/cross-check metals source | Free tier only exposes the latest spot rate, no OHLC history - swap it in for XAU/USD via Settings if you want an alternative to OANDA. |
| [CoinMarketCap](https://coinmarketcap.com/api/) | BTC/USD, ETH/USD | Free "Basic" keys only grant the latest-quote endpoint, not historical OHLCV. Candle history for these two pairs is therefore built locally: every poll buckets the latest price into the current candle for every granularity (see `server/src/db/candleRepository.ts#appendTick`). This means crypto history starts empty and fills in from when you first configure a CoinMarketCap key - it does not backfill the past. |

xe.com and Morningstar were named in the original request but don't expose a
public API (they're just web pages), so they weren't wired in; scraping them
was explicitly ruled out as too fragile/ToS-risky for this project.

### Adding a new data source

Implement the `DataSource` interface in `server/src/sources/` (see
`oanda.ts`/`metalsApi.ts`/`coinMarketCap.ts` for examples), register it in
`server/src/sources/registry.ts`, and point a pair at it in
`server/src/config/defaults.ts` (`PAIR_DEFINITIONS`). No other code needs to
change - the REST API, caching, indicators, and UI are all source-agnostic.

## Security note

The OANDA and Metals-API keys used to seed `.env` were shared in plain text
during setup; consider rotating the OANDA API key from your OANDA account
settings. Credentials live in `.env` and `data/config.json`, both gitignored;
this dashboard has no authentication of its own and is intended to run
locally/on your own trusted network, not be exposed to the public internet.

## Testing

```bash
npm test
```

Covers: indicator math (ROC/Williams %R/RSI/STDDEV) against hand-computed
values, each data-source adapter's request/response parsing and pair
inversion (mocked HTTP, no real network calls), the candle cache/service
(including fallback-to-cache on source failure and local candle aggregation
for sources without historical OHLC), the REST API routes, and the dashboard
store's pair-focus switching (verifying a new pair triggers a fresh fetch and
the chart shows that pair's data, not stale data from the previous selection).
