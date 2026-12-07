import { describe, expect, it } from "vitest";
import type { Candle } from "../src/types.js";
import { calculateROC } from "../src/indicators/roc.js";
import { calculateWilliamsR } from "../src/indicators/williamsR.js";
import { calculateRSI } from "../src/indicators/rsi.js";
import { calculateStdDev, calculateStdDevBands } from "../src/indicators/stddev.js";
import { computeIndicator } from "../src/indicators/index.js";

function candle(time: number, close: number, high = close, low = close): Candle {
  return { time, open: close, high, low, close, volume: 0 };
}

describe("calculateROC", () => {
  it("computes percentage change vs. N periods ago", () => {
    const candles = [candle(0, 100), candle(1, 105), candle(2, 110), candle(3, 90)];
    const result = calculateROC(candles, 2);
    expect(result).toEqual([
      { time: 2, value: 10 }, // (110-100)/100 * 100
      { time: 3, value: ((90 - 105) / 105) * 100 },
    ]);
  });

  it("returns an empty array when there is not enough history", () => {
    const candles = [candle(0, 100), candle(1, 105)];
    expect(calculateROC(candles, 14)).toEqual([]);
  });
});

describe("calculateWilliamsR", () => {
  it("is 0 at the highest high and -100 at the lowest low", () => {
    const candles = [
      candle(0, 10, 10, 5),
      candle(1, 8, 12, 6),
      candle(2, 20, 20, 10), // close == period high -> 0
    ];
    const result = calculateWilliamsR(candles, 3);
    expect(result).toHaveLength(1);
    expect(result[0].value).toBeCloseTo(0, 6);
  });

  it("matches a hand-computed value for a simple window", () => {
    // highestHigh=12, lowestLow=5, close=8 -> (12-8)/(12-5) * -100
    const candles = [candle(0, 10, 10, 5), candle(1, 8, 12, 6)];
    const result = calculateWilliamsR(candles, 2);
    expect(result[0].value).toBeCloseTo(((12 - 8) / (12 - 5)) * -100, 6);
  });
});

describe("calculateRSI", () => {
  it("returns 100 when every change is a gain", () => {
    const candles = Array.from({ length: 20 }, (_, i) => candle(i, 100 + i));
    const result = calculateRSI(candles, 14);
    expect(result.length).toBeGreaterThan(0);
    expect(result[0].value).toBeCloseTo(100, 6);
  });

  it("returns 0 when every change is a loss", () => {
    const candles = Array.from({ length: 20 }, (_, i) => candle(i, 100 - i));
    const result = calculateRSI(candles, 14);
    expect(result[0].value).toBeCloseTo(0, 6);
  });

  it("returns 50 for a flat series (no gains or losses)", () => {
    const candles = Array.from({ length: 20 }, (_, i) => candle(i, 100));
    const result = calculateRSI(candles, 14);
    expect(result[0].value).toBeCloseTo(50, 6);
  });

  it("stays within [0, 100]", () => {
    const closes = [100, 102, 101, 105, 103, 108, 107, 110, 109, 112, 111, 115, 113, 118, 120, 90];
    const candles = closes.map((c, i) => candle(i, c));
    const result = calculateRSI(candles, 14);
    for (const point of result) {
      expect(point.value).toBeGreaterThanOrEqual(0);
      expect(point.value).toBeLessThanOrEqual(100);
    }
  });
});

describe("calculateStdDev", () => {
  it("is 0 for a constant series", () => {
    const candles = Array.from({ length: 10 }, (_, i) => candle(i, 50));
    const result = calculateStdDev(candles, 5);
    expect(result.every((p) => p.value === 0)).toBe(true);
  });

  it("matches the population standard deviation formula", () => {
    const closes = [2, 4, 4, 4, 5, 5, 7, 9];
    const candles = closes.map((c, i) => candle(i, c));
    const result = calculateStdDev(candles, closes.length);
    const mean = closes.reduce((a, b) => a + b, 0) / closes.length;
    const variance = closes.reduce((a, b) => a + (b - mean) ** 2, 0) / closes.length;
    expect(result[0].value).toBeCloseTo(Math.sqrt(variance), 10);
  });
});

describe("calculateStdDevBands", () => {
  it("centers the middle band on the close price", () => {
    const closes = [10, 11, 9, 12, 8, 13, 14];
    const candles = closes.map((c, i) => candle(i, c));
    const bands = calculateStdDevBands(candles, 5, 2);
    for (const band of bands) {
      expect(band.upper).toBeGreaterThanOrEqual(band.middle);
      expect(band.lower).toBeLessThanOrEqual(band.middle);
      expect(band.upper - band.middle).toBeCloseTo(band.middle - band.lower, 10);
    }
  });
});

describe("computeIndicator (added indicators)", () => {
  const candles = Array.from({ length: 400 }, (_, i) =>
    candle(i, 100 + Math.sin(i / 9) * 4 + i * 0.01, 106 + i * 0.01, 94 + i * 0.01),
  );

  it("draws three EMA lines, each starting after its own warm-up", () => {
    const ema = computeIndicator("EMA", candles, "overlay");
    expect(ema.lines.map((l) => l.key)).toEqual(["20", "50", "200"]);
    expect(ema.lines.map((l) => l.points[0].time)).toEqual([19, 49, 199]);
  });

  it("draws 30/60/120 trend lines", () => {
    const trend = computeIndicator("TREND", candles, "pane");
    expect(trend.lines.map((l) => l.points[0].time)).toEqual([30, 60, 120]);
  });

  it.each(["MACD_HIST", "ADX", "ATR", "BB_WIDTH"] as const)("%s yields one finite line", (id) => {
    const series = computeIndicator(id, candles, "pane");
    expect(series.lines).toHaveLength(1);
    expect(series.lines[0].points.length).toBeGreaterThan(300);
    expect(series.lines[0].points.every((p) => Number.isFinite(p.value))).toBe(true);
  });
});
