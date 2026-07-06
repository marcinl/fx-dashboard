import type { Candle } from "../types.js";

export interface IndicatorPoint {
  time: number;
  value: number;
}

/** Rate of Change: percentage change of close vs. the close `period` bars ago. */
export function calculateROC(candles: Candle[], period = 14): IndicatorPoint[] {
  const result: IndicatorPoint[] = [];
  for (let i = period; i < candles.length; i++) {
    const prev = candles[i - period].close;
    if (prev === 0) continue;
    const curr = candles[i].close;
    result.push({ time: candles[i].time, value: ((curr - prev) / prev) * 100 });
  }
  return result;
}
