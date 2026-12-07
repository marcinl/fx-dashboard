import { describe, expect, it } from "vitest";
import { buildForecastOverlay, buildIndicatorForecasts } from "../src/charts/forecastOverlay";
import type { Candle, ForecastResponse, IndicatorSeries } from "../src/types";

const candles: Candle[] = [
  { time: 100, open: 1, high: 1, low: 1, close: 1.0 },
  { time: 200, open: 1, high: 1, low: 1, close: 1.2 },
];

const ok: ForecastResponse = {
  status: "ok",
  pair: "USD/EUR",
  granularity: "D",
  model: "m",
  points: [
    { time: 300, median: 1.3, lower: 1.1, upper: 1.5, innerLower: 1.2, innerUpper: 1.4 },
    { time: 400, median: 1.4, lower: 1.1, upper: 1.7, innerLower: 1.25, innerUpper: 1.55 },
  ],
};

describe("buildForecastOverlay", () => {
  it("anchors every line at the last real close and covers the forecast period with background bars", () => {
    const overlay = buildForecastOverlay(candles, ok)!;
    expect(overlay.median).toEqual([
      { time: 200, value: 1.2 },
      { time: 300, value: 1.3 },
      { time: 400, value: 1.4 },
    ]);
    expect(overlay.lower[0]).toEqual({ time: 200, value: 1.2 });
    expect(overlay.upper[2]).toEqual({ time: 400, value: 1.7 });
    expect(overlay.innerUpper[0]).toEqual({ time: 200, value: 1.2 });
    expect(overlay.innerLower[2]).toEqual({ time: 400, value: 1.25 });
    expect(overlay.background.map((p) => p.time)).toEqual([300, 400]);
  });

  it("returns undefined when there is nothing to draw", () => {
    expect(buildForecastOverlay(candles, undefined)).toBeUndefined();
    expect(buildForecastOverlay([], ok)).toBeUndefined();
    expect(
      buildForecastOverlay(candles, { status: "insufficient_data", pair: "BTC/USD", granularity: "D", have: 3, need: 240 }),
    ).toBeUndefined();
  });

  it("drops forecast points that are not after the last candle (stale view)", () => {
    const stale: ForecastResponse = { ...ok, points: [{ time: 150, median: 1, lower: 1, upper: 1, innerLower: 1, innerUpper: 1 }] };
    expect(buildForecastOverlay(candles, stale)).toBeUndefined();
  });
});

describe("buildIndicatorForecasts", () => {
  const shown: IndicatorSeries[] = [
    {
      id: "EMA",
      label: "EMA",
      placement: "overlay",
      lines: [
        { key: "20", points: [{ time: 200, value: 1.1 }] },
        { key: "50", points: [{ time: 200, value: 1.05 }] },
      ],
    },
  ];
  const forecast: ForecastResponse = {
    ...ok,
    indicators: [
      { id: "EMA", placement: "overlay", lines: [{ key: "50", points: [{ time: 300, value: 1.06 }] }] },
      { id: "RSI", placement: "pane", lines: [{ key: "rsi", points: [{ time: 300, value: 55 }] }] },
    ],
  };

  it("anchors at the last drawn value and keeps the line's colour position", () => {
    expect(buildIndicatorForecasts(shown, forecast)).toEqual([
      { id: "EMA", placement: "overlay", lineIndex: 1, data: [{ time: 200, value: 1.05 }, { time: 300, value: 1.06 }] },
    ]);
  });

  it("ignores indicators that are not on screen in that placement", () => {
    expect(buildIndicatorForecasts([{ ...shown[0], placement: "pane" }], forecast)).toEqual([]);
    expect(buildIndicatorForecasts(shown, undefined)).toEqual([]);
  });
});
