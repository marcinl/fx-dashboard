import type { Candle, IndicatorId, IndicatorPlacement } from "../types.js";
import { calculateROC } from "./roc.js";
import { calculateWilliamsR } from "./williamsR.js";
import { calculateRSI } from "./rsi.js";
import { calculateStdDev, calculateStdDevBands } from "./stddev.js";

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
  }
}
