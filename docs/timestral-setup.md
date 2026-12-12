# Running Timestral with fx-dashboard

The forecast overlay needs two extra things: a Timestral installation and the small Python service in `forecast-service/` (the "sidecar") that wraps it. The Node server calls the sidecar over HTTP. If the sidecar is not running, everything else in the dashboard keeps working and the forecast area shows an error message.

```
browser ── Node server (PORT, default 4173) ── HTTP ── sidecar (FORECAST_PORT, default 4174) ── Timestral + model weights
```

## 1. Point the sidecar at your local clone of Timestral

You have a clone of <https://github.com/mistralai/timestral>. Use it in one of two ways.

**A. Install the clone into the Python environment that runs the sidecar (recommended).**

```bash
cd /path/to/timestral
uv sync --frozen                 # creates .venv with the versions pinned in uv.lock
# or, with plain pip in your own environment:
pip install -e /path/to/timestral
```

An editable install (`-e`) runs the code straight from the clone, so local edits to Timestral (for example a patch) take effect after a sidecar restart. Then start the sidecar with that environment's Python, from the fx-dashboard folder:

```bash
/path/to/timestral/.venv/bin/python forecast-service/server.py
```

**B. Use `TIMESTRAL_SRC` without installing.**

```bash
TIMESTRAL_SRC=/path/to/timestral/src python forecast-service/server.py
```

- Point it at the `src` folder, which contains the `timestral` package, not at the repository root.
- It only adds that folder to Python's import path. Timestral's own dependencies (`torch >= 2.4`, `numpy`, `safetensors`, `huggingface_hub`) must already be installed in the Python you run.

Both ways need Python 3.10 or newer. If you do not have a clone at all, `pip install git+https://github.com/mistralai/timestral.git` works too.

Check it is up: `curl http://127.0.0.1:4174/health` should return `{"ok": true, "model": "..."}`. The first start downloads the model weights, so allow a minute.

## 2. Choose where the model comes from

| Variable (sidecar) | Meaning | Default |
| --- | --- | --- |
| `TIMESTRAL_MODEL` | A Hugging Face repo id, or a local folder containing `config.json` and `model.safetensors` | `mistralai/Timestral-28M` |
| `TIMESTRAL_CACHE_DIR` | Where Hugging Face downloads are stored | Hugging Face default (`~/.cache/huggingface/hub`) |
| `TIMESTRAL_OFFLINE` | `1` = never use the network; the model must already be cached or local | unset |

Available models (weights download size): 5M (21 MB), **28M (111 MB)**, 123M (490 MB), 209M (837 MB). Only the 28M model has been tried with this dashboard. A larger model means a bigger download, more memory and slower forecasts; Mistral's benchmark results are for general forecasting and say nothing specific about prices.

To run fully offline, download the weights once, then point at the folder:

```bash
# Hugging Face CLI: `huggingface-cli download` or `hf download`, depending on your huggingface_hub version
huggingface-cli download mistralai/Timestral-28M --local-dir ./models/Timestral-28M
TIMESTRAL_MODEL=./models/Timestral-28M TIMESTRAL_OFFLINE=1 python forecast-service/server.py
```

## 3. Device

`TIMESTRAL_DEVICE` accepts `cpu`, `cuda` or `mps`. Default: `cuda` if available, otherwise `cpu`.

Apple's `mps` is never chosen automatically: stock Timestral 1.0.0 converts inputs to 64-bit floats, which `mps` does not support. It only works with a locally patched Timestral, and for the 28M model it was no faster than CPU in testing (about 17 ms against 18 ms per forecast). That patch is not part of this repository.

## 4. Connect the Node server to the sidecar

| Variable | Set on | Meaning | Default |
| --- | --- | --- | --- |
| `FORECAST_HOST` | sidecar | Address the sidecar listens on | `127.0.0.1` |
| `FORECAST_PORT` | sidecar | Port the sidecar listens on | `4174` |
| `FORECAST_SERVICE_URL` | Node server | Where the server finds the sidecar, for example a sidecar on another machine | `http://127.0.0.1:4174` |

The sidecar has no authentication. Keep it on `127.0.0.1` or a trusted network.

If you change the sidecar's port, set `FORECAST_SERVICE_URL` to match, for example:

```bash
FORECAST_PORT=5000 python forecast-service/server.py
FORECAST_SERVICE_URL=http://127.0.0.1:5000 npm run dev:server
```

Start order does not matter. If the sidecar is not reachable, the chart shows a message saying so, and the forecast appears on the next refresh once it is up.

## 5. Forecast behaviour settings (Node server)

| Variable | Meaning | Default |
| --- | --- | --- |
| `FORECAST_MIN_CONTEXT` | Fewest candles a pair needs before it is forecast. Below this the chart says "Forecast not available yet (have N of M candles needed)" | `240` |
| `FORECAST_USE_INDICATORS` | `1` = also feed indicator values to the model as extra inputs. In replay tests this made the ranges overconfident and the median slightly worse, so it is off | off |

Fixed in code, not configurable: up to 2,000 recent candles are sent as history, and the horizon buttons offer +10, +30, +60 and +120 candles (default 30). One "step" is one candle of the selected view, so +30 on the daily view is 30 trading days. The forecast toggle and horizon you pick are remembered in your browser.

**Indicator forecasts.** While the forecast is on, ATR, ADX, Bollinger width, STDDEV (below the chart), RSI and Williams %R also get a dashed forecast line, predicted from each indicator's own history. EMA, trend, ROC, MACD histogram and STDDEV on price are drawn from known candles only. In replay tests Timestral did no better than simple arithmetic for those. An indicator needs at least 100 points of history after its warm-up to be forecast.

## 6. Other settings that affect the forecast

| Variable | Meaning | Default |
| --- | --- | --- |
| `PORT` | Port of the Node server | `4173` |
| `FX_DASHBOARD_DATA_DIR` | Folder for the candle database and saved settings | `./data` |
| `FX_DASHBOARD_CREDENTIALS_PATH` | Location of `credentials.json` | `./credentials/credentials.json` |

- **Saved Settings override `credentials.json`.** Once settings have been saved in the app, values in `data/config.json` are used before the credentials file. If you replace an API key in `credentials.json`, also update it in the Settings tab (or remove the old entry from `data/config.json`).
- **Crypto history.** BTC/USD and ETH/USD get their candles from Bitstamp (no key), so they have enough history for a forecast straight away. The 10-second view fills only from live polling.
- Forecast requests read candles through the same path as the charts, so the history your data source can provide limits what can be forecast (weekly and monthly views have the fewest candles).

## 7. What to expect

- This is an experiment, not trading advice.
- For prices, the white median line usually stays close to the current price. In replay tests it was about as accurate as "the price stays where it is". The useful part is the width of the shaded range, which says how far the price could plausibly move.
- Those tests covered FX pairs over up to 30 steps. Crypto, gold and very long horizons have not been checked in the same way. On the monthly view a 120-step forecast covers ten years from a short history, and its range is very wide.

## 8. Shipping everything as one package

Bundle: the `forecast-service/` folder, a Python environment with Timestral and its dependencies pinned, and a folder with the model weights. Set `TIMESTRAL_MODEL` to the weights folder and `TIMESTRAL_OFFLINE=1`, so the sidecar never needs a network connection. The model weights are licensed separately from the Timestral code (a Modified MIT licence on the Hugging Face model pages), so read that licence before redistributing them.

## Tests

Sidecar tests use a tiny random model and download nothing: `cd forecast-service && python -m pytest` (run with the Python that has Timestral installed).
