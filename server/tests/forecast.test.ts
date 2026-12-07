import { describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import type { Candle } from "../src/types.js";
import { nextCandleTimes } from "../src/services/candleCalendar.js";
import {
  adx,
  atrPercent,
  bollingerWidthPercent,
  buildForecastFeatures,
  ema,
  macdHistogramPercent,
  trendPercent,
} from "../src/indicators/features.js";
import { ForecastService, isForecastableIndicator } from "../src/services/forecastService.js";
import { ForecastUnavailableError, type ForecastClient } from "../src/services/forecastClient.js";
import { forecastRoutes } from "../src/routes/forecastRoutes.js";
import type { CandleService } from "../src/services/candleService.js";

function candle(time: number, close: number, high = close, low = close): Candle {
  return { time, open: close, high, low, close };
}

function series(n: number, start = 100): Candle[] {
  return Array.from({ length: n }, (_, i) => {
    const close = start + Math.sin(i / 5) * 2 + i * 0.05;
    return candle(1_700_000_000 + i * 3600, close, close + 0.3, close - 0.3);
  });
}

const utc = (iso: string) => Math.floor(Date.parse(iso) / 1000);

describe("nextCandleTimes", () => {
  it("skips the weekend closure for FX hourly candles", () => {
    // 2024-01-05 (Fri) 21:00 UTC = 16:00 NY: last candle before the 17:00 NY close.
    const times = nextCandleTimes(utc("2024-01-05T21:00:00Z"), "H1", "forex", 3);
    expect(times).toEqual([
      utc("2024-01-07T22:00:00Z"), // Sun 17:00 NY reopen
      utc("2024-01-07T23:00:00Z"),
      utc("2024-01-08T00:00:00Z"),
    ]);
  });

  it("skips Saturday/Sunday for FX daily candles", () => {
    // Thu 2024-01-04 22:00Z daily candle (17:00 NY).
    const times = nextCandleTimes(utc("2024-01-04T22:00:00Z"), "D", "forex", 3);
    // The Fri 17:00 NY candle is labelled Saturday (no trading), so it is skipped.
    expect(times).toEqual([
      utc("2024-01-07T22:00:00Z"), // Sun 17:00 NY, Monday's trading day
      utc("2024-01-08T22:00:00Z"),
      utc("2024-01-09T22:00:00Z"),
    ]);
  });

  it("does not skip anything for crypto", () => {
    const last = utc("2024-01-05T21:00:00Z");
    expect(nextCandleTimes(last, "H1", "crypto", 3)).toEqual([last + 3600, last + 7200, last + 10800]);
  });

  it("advances monthly candles by calendar months, not 30 days", () => {
    const times = nextCandleTimes(utc("2024-01-01T00:00:00Z"), "M", "crypto", 3);
    expect(times).toEqual([utc("2024-02-01T00:00:00Z"), utc("2024-03-01T00:00:00Z"), utc("2024-04-01T00:00:00Z")]);
  });

  it("advances weekly candles by seven days", () => {
    const last = utc("2024-01-07T22:00:00Z");
    expect(nextCandleTimes(last, "W", "forex", 2)).toEqual([last + 7 * 86400, last + 14 * 86400]);
  });

  it("returns an empty list for a non-positive count", () => {
    expect(nextCandleTimes(0, "D", "forex", 0)).toEqual([]);
  });
});

describe("forecast features", () => {
  it("computes trend as percent change over the window, NaN during warm-up", () => {
    const out = trendPercent([100, 110, 121], 2);
    expect(out[0]).toBeNaN();
    expect(out[1]).toBeNaN();
    expect(out[2]).toBeCloseTo(21);
  });

  it("seeds EMA with the SMA of the first period", () => {
    const out = ema([1, 2, 3, 4], 3);
    expect(out[1]).toBeNaN();
    expect(out[2]).toBeCloseTo(2);
    expect(out[3]).toBeCloseTo(4 * 0.5 + 2 * 0.5);
  });

  it("is causal: appending future candles never changes earlier values", () => {
    const full = series(300);
    const head = full.slice(0, 250);
    const a = buildForecastFeatures(head);
    const b = buildForecastFeatures(full);
    for (const key of Object.keys(a)) {
      for (let i = 0; i < head.length; i++) {
        const x = a[key][i];
        const y = b[key][i];
        if (Number.isNaN(x)) expect(y).toBeNaN();
        else expect(y).toBeCloseTo(x, 9);
      }
    }
  });

  it("keeps every feature aligned with the candles and populated after warm-up", () => {
    const candles = series(300);
    const features = buildForecastFeatures(candles);
    expect(Object.keys(features)).toEqual(
      expect.arrayContaining(["trend_30", "trend_60", "trend_120", "ema_50_200_gap", "adx_14", "macd_hist", "atr_14", "bb_width"]),
    );
    for (const values of Object.values(features)) {
      expect(values).toHaveLength(300);
      expect(Number.isNaN(values[299])).toBe(false);
    }
  });

  it("ADX is within 0-100 and high for a clean uptrend", () => {
    const up = Array.from({ length: 80 }, (_, i) => candle(i, 100 + i, 100 + i + 0.5, 100 + i - 0.5));
    const values = adx(up, 14).filter((v) => !Number.isNaN(v));
    expect(values.length).toBeGreaterThan(0);
    for (const v of values) expect(v).toBeGreaterThanOrEqual(0);
    for (const v of values) expect(v).toBeLessThanOrEqual(100);
    expect(values[values.length - 1]).toBeGreaterThan(50);
  });

  it("ATR percent equals range/close for constant-range candles", () => {
    const flat = Array.from({ length: 30 }, (_, i) => candle(i, 100, 101, 99));
    const out = atrPercent(flat, 14);
    expect(out[29]).toBeCloseTo(2, 6);
  });

  it("Bollinger width is zero for a flat series", () => {
    expect(bollingerWidthPercent(new Array(30).fill(50), 20, 2)[29]).toBe(0);
  });

  it("MACD histogram is ~0 for a flat series", () => {
    const out = macdHistogramPercent(new Array(80).fill(10));
    expect(out[79]).toBeCloseTo(0, 9);
  });
});

function fakeCandleService(candles: Candle[]): CandleService {
  return { getCandles: async () => candles } as unknown as CandleService;
}

const okClient: ForecastClient = {
  forecast: async ({ horizon }) => ({
    model: "test-model",
    median: Array.from({ length: horizon }, (_, i) => 100 + i),
    lower: Array.from({ length: horizon }, (_, i) => 99 + i),
    upper: Array.from({ length: horizon }, (_, i) => 101 + i),
    innerLower: Array.from({ length: horizon }, (_, i) => 99.5 + i),
    innerUpper: Array.from({ length: horizon }, (_, i) => 100.5 + i),
  }),
};

describe("ForecastService", () => {
  it("returns insufficient_data with have/need when history is short (e.g. new crypto pair)", async () => {
    const service = new ForecastService(fakeCandleService(series(10)), okClient, 240);
    const res = await service.getForecast("BTC/USD", "H1", 5);
    expect(res).toEqual({ status: "insufficient_data", pair: "BTC/USD", granularity: "H1", have: 10, need: 240 });
  });

  it("maps forecast steps onto future candle times", async () => {
    const candles = series(300);
    const service = new ForecastService(fakeCandleService(candles), okClient, 240);
    const res = await service.getForecast("BTC/USD", "H1", 3);
    if (res.status !== "ok") throw new Error("expected ok");
    const last = candles[candles.length - 1].time;
    expect(res.points.map((p) => p.time)).toEqual([last + 3600, last + 7200, last + 10800]);
    expect(res.points[1]).toMatchObject({ median: 101, lower: 100, upper: 102, innerLower: 100.5, innerUpper: 101.5 });
    expect(res.model).toBe("test-model");
  });

  it("sends price only by default and indicator covariates only when enabled", async () => {
    const sent: string[][] = [];
    const spy: ForecastClient = {
      forecast: async (req) => {
        sent.push(Object.keys(req.covariates));
        return okClient.forecast(req);
      },
    };
    await new ForecastService(fakeCandleService(series(300)), spy, 240).getForecast("BTC/USD", "H1", 3);
    await new ForecastService(fakeCandleService(series(300)), spy, 240, true).getForecast("BTC/USD", "H1", 3);
    expect(sent[0]).toEqual([]);
    expect(sent[1]).toContain("trend_30");
  });

  it("asks for a sidecar restart when it lacks the inner band", async () => {
    const old = { forecast: async () => ({ model: "m", median: [1], lower: [1], upper: [1] }) } as unknown as ForecastClient;
    await expect(
      new ForecastService(fakeCandleService(series(300)), old, 240).getForecast("BTC/USD", "H1", 1),
    ).rejects.toThrow(/Restart/);
  });

  it("clamps the horizon to the allowed range", async () => {
    const service = new ForecastService(fakeCandleService(series(300)), okClient, 240);
    const res = await service.getForecast("BTC/USD", "H1", 100000);
    if (res.status !== "ok") throw new Error("expected ok");
    expect(res.points).toHaveLength(200);
  });
});

describe("indicator forecasts", () => {
  const contexts: number[][] = [];
  const recording: ForecastClient = {
    forecast: async (req) => {
      contexts.push(req.context);
      // 500 is far outside any oscillator range, to prove clamping.
      const flat = Array.from({ length: req.horizon }, () => 500);
      return { model: "m", median: flat, lower: flat, upper: flat, innerLower: flat, innerUpper: flat };
    },
  };
  const service = () => new ForecastService(fakeCandleService(series(600)), recording, 240);

  it("forecasts enabled indicators on the price forecast's times, from their own history", async () => {
    contexts.length = 0;
    const res = await service().getForecast("BTC/USD", "H1", 3, [
      { id: "RSI", placement: "pane" },
      { id: "ADX", placement: "off" },
    ]);
    if (res.status !== "ok") throw new Error("expected ok");
    expect(res.indicators).toHaveLength(1);
    expect(res.indicators![0].lines[0].points.map((p) => p.time)).toEqual(res.points.map((p) => p.time));
    expect(contexts).toHaveLength(2); // price + RSI
    expect(contexts[1]).toHaveLength(600 - 14); // RSI history after warm-up
  });

  it("does not ask the model to forecast the weak indicators", async () => {
    contexts.length = 0;
    const res = await service().getForecast("BTC/USD", "H1", 3, [
      { id: "EMA", placement: "overlay" },
      { id: "TREND", placement: "pane" },
      { id: "ROC", placement: "pane" },
      { id: "MACD_HIST", placement: "pane" },
      { id: "STDDEV", placement: "overlay" },
    ]);
    if (res.status !== "ok") throw new Error("expected ok");
    expect(res.indicators).toEqual([]);
    expect(contexts).toHaveLength(1); // price only
  });

  it("allows exactly the indicators that passed the replay test", () => {
    for (const id of ["ATR", "ADX", "BB_WIDTH", "RSI", "WILLIAMS_R", "STDDEV"] as const) {
      expect(isForecastableIndicator(id, "pane")).toBe(true);
      expect(isForecastableIndicator(id, "off")).toBe(false);
    }
    expect(isForecastableIndicator("STDDEV", "overlay")).toBe(false);
  });

  it("keeps bounded oscillators inside their range", async () => {
    const res = await service().getForecast("BTC/USD", "H1", 2, [
      { id: "RSI", placement: "pane" },
      { id: "WILLIAMS_R", placement: "pane" },
      { id: "ATR", placement: "pane" },
    ]);
    if (res.status !== "ok") throw new Error("expected ok");
    const [rsi, williams, atr] = res.indicators!.map((i) => i.lines[0].points[0].value);
    expect([rsi, williams, atr]).toEqual([100, 0, 500]);
  });

  it("skips a line without enough history", async () => {
    const short = new ForecastService(fakeCandleService(series(120)), recording, 50);
    const res = await short.getForecast("BTC/USD", "H1", 2, [
      { id: "RSI", placement: "pane" }, // 106 points: enough
      { id: "ADX", placement: "pane" }, // 93 points: too few
    ]);
    if (res.status !== "ok") throw new Error("expected ok");
    expect(res.indicators!.map((i) => i.lines.length)).toEqual([1, 0]);
  });
});

describe("GET /api/forecast", () => {
  it("passes the indicators query parameter through", async () => {
    const app = express();
    app.use("/api/forecast", forecastRoutes(new ForecastService(fakeCandleService(series(600)), okClient, 240)));
    const res = await request(app)
      .get("/api/forecast")
      .query({ pair: "BTC/USD", granularity: "H1", horizon: 2, indicators: "RSI:pane,BOGUS:pane" });
    expect(res.body.indicators.map((i: { id: string }) => i.id)).toEqual(["RSI"]);
  });
  function appWith(client: ForecastClient, candles = series(300)) {
    const app = express();
    app.use("/api/forecast", forecastRoutes(new ForecastService(fakeCandleService(candles), client, 240)));
    return app;
  }

  it("returns 503 with a helpful message when the sidecar is down", async () => {
    const down: ForecastClient = {
      forecast: async () => {
        throw new ForecastUnavailableError("Forecast service is not reachable");
      },
    };
    const res = await request(appWith(down)).get("/api/forecast").query({ pair: "BTC/USD", granularity: "H1" });
    expect(res.status).toBe(503);
    expect(res.body.error).toMatch(/not reachable/);
  });

  it("returns 200 with insufficient_data for short history", async () => {
    const res = await request(appWith(okClient, series(5))).get("/api/forecast").query({ pair: "BTC/USD", granularity: "H1" });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("insufficient_data");
  });

  it("rejects an unknown granularity and an unknown pair", async () => {
    const app = appWith(okClient);
    expect((await request(app).get("/api/forecast").query({ pair: "BTC/USD", granularity: "Q1" })).status).toBe(400);
    expect((await request(app).get("/api/forecast").query({ pair: "ZZZ/YYY", granularity: "H1" })).status).toBe(404);
  });
});
