import type { Candle } from "../types.js";
import type { IndicatorPoint } from "./roc.js";

/** Rolling population standard deviation of the close price. */
export function calculateStdDev(candles: Candle[], period = 20): IndicatorPoint[] {
  const result: IndicatorPoint[] = [];
  for (let i = period - 1; i < candles.length; i++) {
    const window = candles.slice(i - period + 1, i + 1).map((c) => c.close);
    const mean = window.reduce((a, b) => a + b, 0) / period;
    const variance = window.reduce((a, b) => a + (b - mean) ** 2, 0) / period;
    result.push({ time: candles[i].time, value: Math.sqrt(variance) });
  }
  return result;
}

export interface BandPoint {
  time: number;
  upper: number;
  middle: number;
  lower: number;
}

/** Close +/- k*stddev bands, useful when displaying STDDEV as a price overlay. */
export function calculateStdDevBands(candles: Candle[], period = 20, k = 2): BandPoint[] {
  const stddev = calculateStdDev(candles, period);
  const closeByTime = new Map(candles.map((c) => [c.time, c.close]));
  return stddev.map((point) => {
    const close = closeByTime.get(point.time) ?? 0;
    return {
      time: point.time,
      upper: close + k * point.value,
      middle: close,
      lower: close - k * point.value,
    };
  });
}
