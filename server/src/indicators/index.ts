import type { Candle, IndicatorId, IndicatorPlacement } from "../types.js";
import { calculateROC } from "./roc.js";
import { calculateWilliamsR } from "./williamsR.js";
import { calculateRSI } from "./rsi.js";
import { calculateStdDev, calculateStdDevBands } from "./stddev.js";
import {
  adx,
  atrPercent,
  bollingerWidthPercent,
  ema,
  macdHistogramPercent,
  TREND_WINDOWS,
  trendPercent,
} from "./features.js";

export type { IndicatorPoint } from "./roc.js";
export { calculateROC, calculateWilliamsR, calculateRSI, calculateStdDev, calculateStdDevBands };

export interface IndicatorSeries {
  id: IndicatorId;
  label: string;
  placement: IndicatorPlacement;
  /** 0-100 style oscillators get a fixed scale so the pane is stable. */
  fixedRange?: [number, number];
  lines: Array<{ key: string; points: Array<{ time: number; value: number }> }>;
}

/**
 * Extra history to load before the displayed candles so long look-backs (EMA 200, 120-step
 * trend) are already warmed up at the left edge of the chart.
 */
export const INDICATOR_WARMUP_CANDLES: Partial<Record<IndicatorId, number>> = {
  EMA: 300,
  TREND: 120,
  MACD_HIST: 100,
  ADX: 100,
  ATR: 100,
  BB_WIDTH: 20,
};

/** Turns a candle-aligned array (NaN during warm-up) into chart points. */
function toPoints(candles: Candle[], values: number[]): Array<{ time: number; value: number }> {
  return candles.flatMap((c, i) => (Number.isFinite(values[i]) ? [{ time: c.time, value: values[i] }] : []));
}

/**
 * Computes one indicator's series, shaped for rendering. `placement`
 * determines the numeric shape for STDDEV (bands in price units when drawn
 * over the candles vs. a raw magnitude line when drawn in its own pane); the
 * other three indicators are the same either way, only their visual
 * placement (overlay vs. pane) changes on the client.
 */
export function computeIndicator(
  id: IndicatorId,
  candles: Candle[],
  placement: IndicatorPlacement,
): IndicatorSeries {
  switch (id) {
    case "ROC":
      return {
        id,
        label: "ROC (14)",
        placement,
        lines: [{ key: "roc", points: calculateROC(candles, 14) }],
      };
    case "WILLIAMS_R":
      return {
        id,
        label: "Williams %R (14)",
        placement,
        fixedRange: [-100, 0],
        lines: [{ key: "williamsR", points: calculateWilliamsR(candles, 14) }],
      };
    case "RSI":
      return {
        id,
        label: "RSI (14)",
        placement,
        fixedRange: [0, 100],
        lines: [{ key: "rsi", points: calculateRSI(candles, 14) }],
      };
    case "STDDEV":
      if (placement === "overlay") {
        const bands = calculateStdDevBands(candles, 20, 2);
        return {
          id,
          label: "STDDEV Bands (20, 2)",
          placement,
          lines: [
            { key: "upper", points: bands.map((b) => ({ time: b.time, value: b.upper })) },
            { key: "middle", points: bands.map((b) => ({ time: b.time, value: b.middle })) },
            { key: "lower", points: bands.map((b) => ({ time: b.time, value: b.lower })) },
          ],
        };
      }
      return {
        id,
        label: "STDDEV (20)",
        placement,
        lines: [{ key: "stddev", points: calculateStdDev(candles, 20) }],
      };
    case "EMA": {
      const closes = candles.map((c) => c.close);
      return {
        id,
        label: "EMA",
        placement,
        lines: [20, 50, 200].map((period) => ({ key: String(period), points: toPoints(candles, ema(closes, period)) })),
      };
    }
    case "TREND": {
      const closes = candles.map((c) => c.close);
      return {
        id,
        label: "Trend %",
        placement,
        lines: TREND_WINDOWS.map((w) => ({ key: String(w), points: toPoints(candles, trendPercent(closes, w)) })),
      };
    }
    case "MACD_HIST":
      return {
        id,
        label: "MACD hist (% of price)",
        placement,
        lines: [{ key: "macdHist", points: toPoints(candles, macdHistogramPercent(candles.map((c) => c.close))) }],
      };
    case "ADX":
      return {
        id,
        label: "ADX (14)",
        placement,
        fixedRange: [0, 100],
        lines: [{ key: "adx", points: toPoints(candles, adx(candles, 14)) }],
      };
    case "ATR":
      return {
        id,
        label: "ATR (14, % of price)",
        placement,
        lines: [{ key: "atr", points: toPoints(candles, atrPercent(candles, 14)) }],
      };
    case "BB_WIDTH":
      return {
        id,
        label: "Bollinger width %",
        placement,
        lines: [{ key: "bbWidth", points: toPoints(candles, bollingerWidthPercent(candles.map((c) => c.close), 20, 2)) }],
      };
  }
}
