import type { Candle } from "../types.js";
import type { IndicatorPoint } from "./roc.js";

/** Williams %R: momentum oscillator, -100 (oversold) to 0 (overbought). */
export function calculateWilliamsR(candles: Candle[], period = 14): IndicatorPoint[] {
  const result: IndicatorPoint[] = [];
  for (let i = period - 1; i < candles.length; i++) {
    const window = candles.slice(i - period + 1, i + 1);
    const highestHigh = Math.max(...window.map((c) => c.high));
    const lowestLow = Math.min(...window.map((c) => c.low));
    const range = highestHigh - lowestLow;
    const value = range === 0 ? 0 : ((highestHigh - candles[i].close) / range) * -100;
    result.push({ time: candles[i].time, value });
  }
  return result;
}
