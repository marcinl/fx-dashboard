# fx-dashboard

Personal, self-hosted dashboard for tracking currency/metal/crypto prices as
candlestick charts with technical indicators, built on Node.js + React.

## Quick start

```bash
npm install
cp .env.example .env
mkdir -p credentials
cp examples/credentials/credentials.example.json credentials/credentials.json   # fill in your API keys, or leave blank and edit Settings later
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
- Settings tab: choose which pairs are shown, the refresh interval, the API
  credentials for each data source, and the shape/color/label used for each
  event marker type.
- Event markers: trades, news releases, or anything else you POST to the
  events API show up as arrow/rectangle/circle markers on the focused chart;
  click one for a detail panel (title, description, a value, an optional
  link). See "Events" below.

While the forecast is on, ATR, ADX, RSI, Williams %R, Bollinger width and STDDEV (below) also get a dashed median forecast, predicted from that indicator's own history (so it need not agree with the price forecast). EMA, trend, ROC, MACD histogram and STDDEV on price are calculated from known candles only and are not forecast: in replay tests Timestral did no better than simple arithmetic for them.

Indicators can be toggled under the chart: ROC, Williams %R, RSI and STDDEV (on price or below); EMA 20/50/200 (on price); 30/60/120 trend, MACD histogram, ADX, ATR and Bollinger width (below).

## Supported pairs

USD/EUR, USD/AUD, EUR/AUD, XAU/USD, BTC/USD, ETH/USD, JPY/AUD.

## Data sources

| Source | Used for | Notes |
|---|---|---|
| [OANDA](https://developer.oanda.com/rest-live-v20/introduction/) | all forex pairs + XAU/USD | Native historical OHLC candles at every granularity (practice/demo or live). Some pairs (USD/EUR, USD/AUD, JPY/AUD) are inverted client-side since OANDA only quotes the market-convention direction (EUR_USD, AUD_USD, AUD_JPY). |
| [Metals-API](https://metals-api.com/) | registered as a secondary/cross-check metals source | Free tier only exposes the latest spot rate, no OHLC history - swap it in for XAU/USD via Settings if you want an alternative to OANDA. |
| [Bitstamp](https://www.bitstamp.net/api/) | BTC/USD, ETH/USD | Public endpoints, no API key. Native historical candles (1m to daily); weekly and monthly are built from daily; 10-second candles are built locally from polled ticks. Real bid/ask quotes. |
| [CoinMarketCap](https://coinmarketcap.com/api/) | not currently used (set `sourceId` back to `coinmarketcap` to switch) | Free "Basic" keys only grant the latest-quote endpoint, not historical OHLCV. Candle history for these two pairs is therefore built locally: every poll buckets the latest price into the current candle for every granularity (see `server/src/db/candleRepository.ts#appendTick`). This means crypto history starts empty and fills in from when you first configure a CoinMarketCap key - it does not backfill the past. Quotes use the v3 `quotes/latest` endpoint, requested by numeric CoinMarketCap id (`sourceAssetId` in `PAIR_DEFINITIONS`: BTC = 1, ETH = 1027). If your key or plan cannot call v3 the adapter falls back to the legacy v2 endpoint by symbol, logs which version is active, and retries v3 hourly. To add another coin, give its pair a `sourceAssetId`. |

xe.com and Morningstar were named in the original request but don't expose a
public API (they're just web pages), so they weren't wired in; scraping them
was explicitly ruled out as too fragile/ToS-risky for this project.

### Adding a new data source

Implement the `DataSource` interface in `server/src/sources/` (see
`oanda.ts`/`metalsApi.ts`/`coinMarketCap.ts` for examples), register it in
`server/src/sources/registry.ts`, and point a pair at it in
`server/src/config/defaults.ts` (`PAIR_DEFINITIONS`). No other code needs to
change - the REST API, caching, indicators, and UI are all source-agnostic.

## Events

Point-in-time events (a trade you made, a news release, an earnings report,
anything with a timestamp) can be attached to a pair and are drawn as markers
on that pair's focused chart - only the focused chart shows markers, not the
small tiles. Clicking a marked bar opens a small panel with the event's
title, time, an optional numeric value, an optional description, and an
optional link to a remote source.

Each event has a free-form `type` (e.g. `"buy"`, `"sell"`, `"news"`,
`"earnings"`, or anything you invent). The **shape** (arrow from above,
rectangle, or circle) and **color** for each type are configured in the
Settings tab under "Event marker styles" - add a new type there before (or
after) you start posting events of that type; anything unrecognized falls
back to the "default" style so nothing is ever silently dropped.

### Ingesting events

Events are stored locally (SQLite) and read/written through a REST API,
designed so a future remote feed (a news calendar API, a broker's trade
blotter, etc.) can be added as a second read-only source later without
changing the API - see `server/src/events/EventSource.ts`.

```bash
# Create (or, if you pass the same "id" again, update) an event.
curl -X POST http://localhost:4173/api/events \
  -H "Content-Type: application/json" \
  -d '{
    "pair": "USD/EUR",
    "time": 1712345678,
    "type": "buy",
    "title": "Opened long",
    "value": 1.0854,
    "description": "Entered on the ECB rate hold",
    "url": "https://example.com/my-trade-log/123"
  }'

# List events for a pair (optionally bounded by unix-seconds "from"/"to").
curl "http://localhost:4173/api/events?pair=USD/EUR"

# Delete an event by the id returned from the POST above.
curl -X DELETE http://localhost:4173/api/events/<id>
```

`pair`, `time` (unix seconds), `type`, and `title` are required; `description`,
`value`, `url`, and a client-supplied `id` are optional. Markers are snapped
to the candle they fall into for the chart's current granularity, so an
event outside the currently loaded time range (e.g. older than the loaded
candle count, or a different granularity's bucketing) won't show up until
you zoom/pan or widen the range to include it.

**Updating vs. creating an event:** the `id` is the only thing that decides
this - POSTing with an `id` that already exists updates that row in place;
omitting `id` (or using a new one) always creates a new event, even if the
`pair`/`time`/`title` look identical to one already there. If you want to
correct or amend an event, capture the `id` from the original POST's
response (or the `GET` listing) and send it back. There's no dedup by
content, so re-running a test curl command without an `id` will keep
creating new events.

**Multiple events on one candle:** if more than one event snaps to the same
candle, they're drawn as a single marker with a small number badge (e.g.
"3") instead of overlapping markers stacked on top of each other -
lightweight-charts doesn't visually separate multiple markers that share a
bar and position. The marker's shape/color reflects only the first event in
the group; click it to see every event on that candle listed in the detail
panel, each with its own type label and color.

## Forecast (Timestral)

The focused chart can overlay a time-series forecast from [Mistral Timestral](https://github.com/mistralai/timestral). It is on by default; use **Forecast (Timestral)** under the chart to switch it off or pick a horizon (both choices are remembered in your browser); the forecast is drawn on a light golden background as a white median line, a light shaded 50% range (p25–p75) and faint red dashed 80% range lines (p10–p90). The horizon is counted in candles of the selected view (30 on the daily view = 30 trading days).

The model sees closing prices only. Setting `FORECAST_USE_INDICATORS=1` on the Node server also feeds it indicator covariates (30/60/120-candle trends, EMA gaps, ADX, MACD histogram, ROC, ATR, Bollinger width); in replay tests that made the ranges overconfident, so it is off by default. Pairs with too little history (e.g. crypto, whose candles are built from polled ticks) show "Forecast not available yet" until `FORECAST_MIN_CONTEXT` candles (default 240) exist. This is an experiment, not trading advice.

Timestral runs in a small Python sidecar (`forecast-service/`) that the Node server calls. Start it before enabling the forecast:

```bash
# In a Python >= 3.10 environment that has timestral installed (pip install git+https://github.com/mistralai/timestral.git)
python forecast-service/server.py
```

The first start downloads the model weights from Hugging Face (Timestral-28M is about 111 MB). Everything is configured by environment variables, so the service can be shipped without hardcoded paths:

| Variable | Purpose | Default |
| --- | --- | --- |
| `TIMESTRAL_MODEL` | Hugging Face repo id **or** a local directory with `config.json` + `model.safetensors` | `mistralai/Timestral-28M` |
| `TIMESTRAL_SRC` | Path to a Timestral checkout, if it is not pip-installed | unset |
| `TIMESTRAL_CACHE_DIR` | Where Hugging Face downloads weights | HF default cache |
| `TIMESTRAL_OFFLINE` | `1` = never use the network (model must be local or cached) | unset |
| `TIMESTRAL_DEVICE` | `cpu`, `cuda` or `mps`. Stock Timestral 1.0.0 fails on `mps` (it needs float64); it works only with a locally patched Timestral, and is no faster than CPU for the 28M model | `cuda` if available, else `cpu` |
| `FORECAST_HOST` / `FORECAST_PORT` | Sidecar bind address | `127.0.0.1` / `4174` |
| `FORECAST_SERVICE_URL` | Where the Node server finds the sidecar | `http://127.0.0.1:4174` |
| `FORECAST_MIN_CONTEXT` | Minimum candles needed before forecasting | `240` |

To ship offline, bundle a weights directory, set `TIMESTRAL_MODEL` to it and `TIMESTRAL_OFFLINE=1`. Sidecar tests (tiny random model, no download): `cd forecast-service && python -m pytest`.

## Credentials

API keys/credentials are never hardcoded in source. They live in one place,
`credentials/credentials.json` at the project root (see
`examples/credentials/credentials.example.json` for the shape). The Settings
tab reads and writes that same file; `data/config.json` holds preferences only.

- **Changing a key** in Settings, or by editing the file, takes effect without a
  restart. Hand edits are picked up within one refresh cycle.
- **Backups:** before the app changes the file, it copies it to
  `credentials/credentials-backup.json.YYYY-MM-DD_HH-MM-SS`. These contain real
  keys and are never deleted automatically. Hand edits are not backed up.
- **Invalid file:** if the file is not valid JSON, the app keeps the last good
  keys, shows an error and does not overwrite it.
- **Older installs** kept a copy of the keys in `data/config.json`. It is removed
  on first start; the credentials file wins. If any value differed, the old
  config is kept as `credentials/config-backup.json.<date>`.

The `credentials/` directory, `.env` and `data/` are gitignored, so
`git status` / `git add .` won't pick them up; double check `git status` before
your first commit anyway. Only `/credentials/` at the project root is ignored;
`examples/credentials/`, which holds the committed template, is unaffected. The
file location can be overridden with `FX_DASHBOARD_CREDENTIALS_PATH` (backups
are then written beside it, so keep it outside the repo or in an ignored folder).

This dashboard has no authentication of its own and is intended to run
locally/on your own trusted network, not be exposed to the public internet.

**Rotate the OANDA and Metals-API keys used during initial setup** (from your
OANDA/metals-api.com account settings) - they were shared in plain text over
chat while building this project, which is a separate exposure from whether
they ever touched the git repo (they didn't).

## Testing

```bash
npm test
```

Covers: indicator math (ROC/Williams %R/RSI/STDDEV) against hand-computed
values, each data-source adapter's request/response parsing and pair
inversion (mocked HTTP, no real network calls), the candle cache/service
(including fallback-to-cache on source failure and local candle aggregation
for sources without historical OHLC), the credentials loader (missing file ->
empty config, never throws), the events repository/service/REST routes
(create/update-by-id/list/delete, de-duping across sources), the REST API
routes, price formatting, and the dashboard store's pair-focus switching
(verifying a new pair triggers a fresh fetch and the chart shows that pair's
data, not stale data from the previous selection).
