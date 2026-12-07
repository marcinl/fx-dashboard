import type { Candle, ForecastResponse, IndicatorId, IndicatorPlacement, IndicatorSeries } from "../types";

export interface TimedValue {
  time: number;
  value: number;
}

export interface ForecastOverlayData {
  median: TimedValue[];
  lower: TimedValue[];
  upper: TimedValue[];
  innerLower: TimedValue[];
  innerUpper: TimedValue[];
  /** Constant-height points over the forecast period; an area series fills them as the golden background. */
  background: TimedValue[];
}

/** Light gold, translucent so white/red lines stay legible on the dark chart theme. */
export const FORECAST_BACKGROUND_COLOR = "rgba(255, 214, 102, 0.32)";
export const FORECAST_MEDIAN_COLOR = "#ffffff";
/** Faint outer (80%) lines and a light fill for the inner (50%) range. */
export const FORECAST_BAND_COLOR = "rgba(239, 68, 68, 0.85)";
export const FORECAST_INNER_FILL_COLOR = "rgba(255, 255, 255, 0.22)";

/**
 * Turns a forecast into chart series. Each line is anchored at the last real
 * close so the forecast visibly continues the price instead of floating free.
 * Returns undefined when there is nothing to draw (no forecast, insufficient
 * data, or a forecast for a different view than the candles on screen).
 */
export function buildForecastOverlay(
  candles: Candle[],
  forecast: ForecastResponse | undefined,
): ForecastOverlayData | undefined {
  if (!forecast || forecast.status !== "ok" || forecast.points.length === 0 || candles.length === 0) {
    return undefined;
  }
  const last = candles[candles.length - 1];
  // Ignore anything not strictly in the future: lightweight-charts needs ascending, unique times.
  const points = forecast.points.filter((p) => p.time > last.time);
  if (points.length === 0) return undefined;

  const anchored = (pick: (p: (typeof points)[number]) => number): TimedValue[] => [
    { time: last.time, value: last.close },
    ...points.map((p) => ({ time: p.time, value: pick(p) })),
  ];

  return {
    median: anchored((p) => p.median),
    lower: anchored((p) => p.lower),
    upper: anchored((p) => p.upper),
    innerLower: anchored((p) => p.innerLower),
    innerUpper: anchored((p) => p.innerUpper),
    background: points.map((p) => ({ time: p.time, value: 1 })),
  };
}

export interface IndicatorForecastLine {
  id: IndicatorId;
  placement: IndicatorPlacement;
  /** Position of the line within its indicator, so it takes the same colour as its history. */
  lineIndex: number;
  data: TimedValue[];
}

/**
 * Continues each indicator line that is currently on screen, anchored at its last drawn value.
 * A forecast for a different placement is ignored: STDDEV, for one, has different lines on
 * price than below it, and a stale response must not be drawn on the wrong scale.
 */
export function buildIndicatorForecasts(
  indicators: IndicatorSeries[],
  forecast: ForecastResponse | undefined,
): IndicatorForecastLine[] {
  if (!forecast || forecast.status !== "ok") return [];
  return (forecast.indicators ?? []).flatMap((predicted) => {
    const shown = indicators.find((i) => i.id === predicted.id && i.placement === predicted.placement);
    if (!shown) return [];
    return predicted.lines.flatMap((line) => {
      const lineIndex = shown.lines.findIndex((l) => l.key === line.key);
      const last = shown.lines[lineIndex]?.points.at(-1);
      if (!last) return [];
      const future = line.points.filter((p) => p.time > last.time);
      if (future.length === 0) return [];
      return [{ id: predicted.id, placement: predicted.placement, lineIndex, data: [last, ...future] }];
    });
  });
}
