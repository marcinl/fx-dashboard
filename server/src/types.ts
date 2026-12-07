export type Granularity =
  | "S10"
  | "M1"
  | "M5"
  | "M15"
  | "M30"
  | "H1"
  | "H4"
  | "D"
  | "W"
  | "M";

export const GRANULARITIES: Granularity[] = [
  "S10",
  "M1",
  "M5",
  "M15",
  "M30",
  "H1",
  "H4",
  "D",
  "W",
  "M",
];

/** Approximate duration of one candle, in seconds, per granularity. */
export const GRANULARITY_SECONDS: Record<Granularity, number> = {
  S10: 10,
  M1: 60,
  M5: 5 * 60,
  M15: 15 * 60,
  M30: 30 * 60,
  H1: 60 * 60,
  H4: 4 * 60 * 60,
  D: 24 * 60 * 60,
  W: 7 * 24 * 60 * 60,
  M: 30 * 24 * 60 * 60,
};

export interface Candle {
  /** Unix seconds, start of the candle period (UTC). */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export type AssetClass = "forex" | "metal" | "crypto";

export interface PairDefinition {
  /** Canonical display symbol, e.g. "USD/EUR". */
  symbol: string;
  base: string;
  quote: string;
  assetClass: AssetClass;
  /** id of the DataSource that serves this pair. */
  sourceId: string;
  /** Instrument/symbol as understood by the source. */
  sourceSymbol: string;
  /** Numeric asset id as understood by the source, for sources that prefer ids over symbols (CoinMarketCap). */
  sourceAssetId?: string;
  /** True if the source quotes quote/base and we must invert to get base/quote. */
  invert: boolean;
}

export interface PriceQuote {
  bid: number;
  ask: number;
  time: number;
}

export interface PriceTick {
  symbol: string;
  time: number;
  /** Mid price, i.e. (bid + ask) / 2 - kept for summaries/tile displays. */
  price: number;
  bid: number;
  ask: number;
}

export interface SourceConnectionStatus {
  sourceId: string;
  ok: boolean;
  message?: string;
  lastCheckedAt: number;
}

export interface DataSourceCredentials {
  apiKey?: string;
  accountId?: string;
  environment?: string;
  baseUrl?: string;
}

/** Visual style for a marker: mirrors lightweight-charts' own marker vocabulary. */
export type MarkerShape = "arrow" | "rectangle" | "circle";

export interface EventTypeStyle {
  label: string;
  shape: MarkerShape;
  color: string;
}

export interface AppSettings {
  refreshIntervalSeconds: number;
  enabledPairs: string[];
  focusedPair: string;
  sources: Record<string, DataSourceCredentials>;
  /** Set when the credentials file cannot be read; reported by the server, never saved. */
  credentialsError?: string;
  /** Marker appearance per event `type` key; "default" is the fallback for unrecognized types. */
  eventStyles: Record<string, EventTypeStyle>;
}

export type IndicatorId =
  | "ROC"
  | "WILLIAMS_R"
  | "RSI"
  | "STDDEV"
  | "EMA"
  | "TREND"
  | "MACD_HIST"
  | "ADX"
  | "ATR"
  | "BB_WIDTH";

export type IndicatorPlacement = "off" | "overlay" | "pane";

/**
 * A point-in-time event attached to a pair (a trade, a news release, etc.),
 * shown as a marker on that pair's candlestick chart. `type` is a free-form
 * string keyed into AppSettings.eventStyles for its shape/color; unrecognized
 * types fall back to the "default" style so nothing is ever silently dropped.
 */
export interface MarketEvent {
  id: string;
  pair: string;
  /** Unix seconds - the point in time the event is attached to. */
  time: number;
  type: string;
  title: string;
  description?: string;
  value?: number;
  url?: string;
}

export interface EventInput {
  id?: string;
  pair: string;
  time: number;
  type: string;
  title: string;
  description?: string;
  value?: number;
  url?: string;
}

export interface ForecastPoint {
  /** Unix seconds - the start of the future candle this step maps to. */
  time: number;
  median: number;
  /** Lower / upper edge of the central prediction band (p10 / p90). */
  lower: number;
  upper: number;
  /** Edges of the narrower central band (p25 / p75). */
  innerLower: number;
  innerUpper: number;
}

/** Median-only continuation of one enabled indicator's lines. */
export interface ForecastIndicator {
  id: IndicatorId;
  placement: IndicatorPlacement;
  lines: Array<{ key: string; points: Array<{ time: number; value: number }> }>;
}

export type ForecastResponse =
  | {
      status: "ok";
      pair: string;
      granularity: Granularity;
      model: string;
      points: ForecastPoint[];
      indicators?: ForecastIndicator[];
    }
  | {
      status: "insufficient_data";
      pair: string;
      granularity: Granularity;
      /** Candles available vs. the minimum needed for a meaningful forecast. */
      have: number;
      need: number;
    };
