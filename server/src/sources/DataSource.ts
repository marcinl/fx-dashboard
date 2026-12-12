import type { Candle, DataSourceCredentials, Granularity, PairDefinition, PriceQuote } from "../types.js";

export interface CandleQuery {
  pair: PairDefinition;
  granularity: Granularity;
  count: number;
}

export interface ConnectionTestResult {
  ok: boolean;
  message?: string;
}

/**
 * Common contract every price/candle provider must implement. New sources
 * (a new broker, a new REST API, etc.) plug in by implementing this
 * interface and registering an instance in sources/registry.ts - nothing
 * else in the app needs to change.
 */
export interface DataSource {
  readonly id: string;
  readonly label: string;

  /** Whether historical OHLC candles are natively available from this source. */
  readonly supportsHistoricalCandles: boolean;

  /** Granularities a historical source cannot serve; those are built locally from polled ticks. */
  readonly tickBuiltGranularities?: Granularity[];

  configure(credentials: DataSourceCredentials): void;

  /** Fetch historical candles. Only called when supportsHistoricalCandles is true. */
  getCandles(query: CandleQuery): Promise<Candle[]>;

  /** Fetch the latest bid/ask quote for a pair (used for live ticks and, for
   * sources without historical candles, to build up local candle history).
   * Sources with no real spread data (e.g. a single-rate metals/crypto feed)
   * should return bid === ask. */
  getLatestPrice(pair: PairDefinition): Promise<PriceQuote>;

  testConnection(): Promise<ConnectionTestResult>;
}

export function invertCandle(candle: Candle): Candle {
  return {
    time: candle.time,
    open: 1 / candle.open,
    high: 1 / candle.low,
    low: 1 / candle.high,
    close: 1 / candle.close,
    volume: candle.volume,
  };
}
