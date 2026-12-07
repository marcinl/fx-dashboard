import { findPairDefinition } from "../config/defaults.js";
import { buildForecastFeatures } from "../indicators/features.js";
import { computeIndicator } from "../indicators/index.js";
import type {
  Candle,
  ForecastIndicator,
  ForecastResponse,
  Granularity,
  IndicatorId,
  IndicatorPlacement,
} from "../types.js";
import type { CandleService } from "./candleService.js";
import { UnknownPairError } from "./candleService.js";
import { nextCandleTimes } from "./candleCalendar.js";
import { ForecastUnavailableError, type ForecastClient } from "./forecastClient.js";

/** Recent history sent to the model; plenty of context, bounded latency. */
export const FORECAST_CONTEXT_CANDLES = 2000;
export const MAX_FORECAST_HORIZON = 200;
/** An indicator line with less history than this (after warm-up) is not forecast. */
export const MIN_INDICATOR_CONTEXT = 100;

export interface ForecastIndicatorRequest {
  id: IndicatorId;
  placement: IndicatorPlacement;
}

/**
 * Default 240 = the longest indicator warm-up (EMA 200) plus a margin, so the
 * covariates are populated for a meaningful part of the context.
 */
export function defaultMinContext(): number {
  const fromEnv = Number(process.env.FORECAST_MIN_CONTEXT);
  return Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : 240;
}

/**
 * Indicator covariates are off by default: replaying past forecasts showed they made the
 * bands overconfident and the median slightly worse than price alone. Set
 * FORECAST_USE_INDICATORS=1 to compare.
 */
export function defaultUseIndicators(): boolean {
  return process.env.FORECAST_USE_INDICATORS === "1";
}

/**
 * Indicators whose Timestral forecast earned its place in replay tests. EMA, trend, ROC, MACD
 * histogram and STDDEV on price are deliberately absent: plain arithmetic did as well or better,
 * so they are shown from known data only. STDDEV qualifies only as the line below the chart.
 */
export function isForecastableIndicator(id: IndicatorId, placement: IndicatorPlacement): boolean {
  switch (id) {
    case "ATR":
    case "ADX":
    case "BB_WIDTH":
    case "RSI":
    case "WILLIAMS_R":
      return placement !== "off";
    case "STDDEV":
      return placement === "pane";
    default:
      return false;
  }
}

export class ForecastService {
  constructor(
    private candles: CandleService,
    private client: ForecastClient,
    private minContext: number = defaultMinContext(),
    private useIndicators: boolean = defaultUseIndicators(),
  ) {}

  async getForecast(
    pairSymbol: string,
    granularity: Granularity,
    horizon: number,
    indicators: ForecastIndicatorRequest[] = [],
  ): Promise<ForecastResponse> {
    const pair = findPairDefinition(pairSymbol);
    if (!pair) throw new UnknownPairError(pairSymbol);
    const steps = Math.min(Math.max(Math.floor(horizon), 1), MAX_FORECAST_HORIZON);

    const candles = await this.candles.getCandles(pair.symbol, granularity, FORECAST_CONTEXT_CANDLES);
    if (candles.length < this.minContext) {
      return {
        status: "insufficient_data",
        pair: pair.symbol,
        granularity,
        have: candles.length,
        need: this.minContext,
      };
    }

    const result = await this.client.forecast({
      context: candles.map((c) => c.close),
      covariates: this.useIndicators ? buildForecastFeatures(candles) : {},
      horizon: steps,
    });

    if (!result.innerLower || !result.innerUpper) {
      throw new ForecastUnavailableError("Forecast service is running old code. Restart forecast-service/server.py.");
    }

    const times = nextCandleTimes(candles[candles.length - 1].time, granularity, pair.assetClass, steps);
    const points = times.map((time, i) => ({
      time,
      median: result.median[i],
      lower: result.lower[i],
      upper: result.upper[i],
      innerLower: result.innerLower[i],
      innerUpper: result.innerUpper[i],
    }));
    return {
      status: "ok",
      pair: pair.symbol,
      granularity,
      model: result.model,
      points,
      indicators: await this.forecastIndicators(candles, indicators, times),
    };
  }

  /**
   * Each indicator line is forecast from its own history rather than derived from the price
   * forecast: ADX and ATR need highs and lows, which are not forecast, and an indicator of the
   * median path is not the median of the indicator. Lines are therefore independent of each
   * other and of the price forecast.
   */
  private async forecastIndicators(
    candles: Candle[],
    requested: ForecastIndicatorRequest[],
    times: number[],
  ): Promise<ForecastIndicator[]> {
    const out: ForecastIndicator[] = [];
    for (const { id, placement } of requested) {
      if (!isForecastableIndicator(id, placement)) continue;
      const series = computeIndicator(id, candles, placement);
      const lines: ForecastIndicator["lines"] = [];
      for (const line of series.lines) {
        if (line.points.length < MIN_INDICATOR_CONTEXT) continue;
        const { median } = await this.client.forecast({
          context: line.points.map((p) => p.value),
          covariates: {},
          horizon: times.length,
        });
        // Oscillators such as RSI cannot leave their range, whatever the model says.
        const [min, max] = series.fixedRange ?? [-Infinity, Infinity];
        lines.push({
          key: line.key,
          points: times.map((time, i) => ({ time, value: Math.min(max, Math.max(min, median[i])) })),
        });
      }
      out.push({ id, placement, lines });
    }
    return out;
  }
}
