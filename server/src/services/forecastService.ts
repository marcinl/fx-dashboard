import { findPairDefinition } from "../config/defaults.js";
import { buildForecastFeatures } from "../indicators/features.js";
import type { ForecastResponse, Granularity } from "../types.js";
import type { CandleService } from "./candleService.js";
import { UnknownPairError } from "./candleService.js";
import { nextCandleTimes } from "./candleCalendar.js";
import { ForecastUnavailableError, type ForecastClient } from "./forecastClient.js";

/** Recent history sent to the model; plenty of context, bounded latency. */
export const FORECAST_CONTEXT_CANDLES = 2000;
export const MAX_FORECAST_HORIZON = 200;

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

export class ForecastService {
  constructor(
    private candles: CandleService,
    private client: ForecastClient,
    private minContext: number = defaultMinContext(),
    private useIndicators: boolean = defaultUseIndicators(),
  ) {}

  async getForecast(pairSymbol: string, granularity: Granularity, horizon: number): Promise<ForecastResponse> {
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
    return { status: "ok", pair: pair.symbol, granularity, model: result.model, points };
  }
}
