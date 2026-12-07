export type Granularity = "S10" | "M1" | "M5" | "M15" | "M30" | "H1" | "H4" | "D" | "W" | "M";

export const GRANULARITIES: Granularity[] = ["S10", "M1", "M5", "M15", "M30", "H1", "H4", "D", "W", "M"];

export const GRANULARITY_LABELS: Record<Granularity, string> = {
  S10: "10s",
  M1: "1m",
  M5: "5m",
  M15: "15m",
  M30: "30m",
  H1: "1H",
  H4: "4H",
  D: "1D (daily)",
  W: "1W (weekly - zoom out for quarterly view)",
  M: "1M (monthly - zoom out for annual view)",
};

/** Duration of one candle, in seconds, per granularity - used to snap event timestamps to a bar. */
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
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export type AssetClass = "forex" | "metal" | "crypto";

export interface PairInfo {
  symbol: string;
  base: string;
  quote: string;
  assetClass: AssetClass;
  sourceId: string;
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

export const INDICATOR_LABELS: Record<IndicatorId, string> = {
  ROC: "ROC",
  WILLIAMS_R: "Williams %R",
  RSI: "RSI",
  STDDEV: "STDDEV",
  EMA: "EMA 20/50/200",
  TREND: "Trend 30/60/120",
  MACD_HIST: "MACD histogram",
  ADX: "ADX",
  ATR: "ATR",
  BB_WIDTH: "Bollinger width",
};

export interface IndicatorSeries {
  id: IndicatorId;
  label: string;
  placement: IndicatorPlacement;
  fixedRange?: [number, number];
  lines: Array<{ key: string; points: Array<{ time: number; value: number }> }>;
}

export interface CandlesResponse {
  pair: string;
  granularity: Granularity;
  candles: Candle[];
  indicators: IndicatorSeries[];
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

export const MARKER_SHAPE_LABELS: Record<MarkerShape, string> = {
  arrow: "Arrow (from above)",
  rectangle: "Rectangle",
  circle: "Circle",
};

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

/**
 * A point-in-time event attached to a pair (a trade, a news release, etc.),
 * shown as a marker on that pair's candlestick chart.
 */
export interface MarketEvent {
  id: string;
  pair: string;
  time: number;
  type: string;
  title: string;
  description?: string;
  value?: number;
  url?: string;
}

export interface SourceConnectionStatus {
  sourceId: string;
  ok: boolean;
  message?: string;
  lastCheckedAt: number;
}

export interface PriceTick {
  symbol: string;
  /** Mid price, i.e. (bid + ask) / 2. */
  price: number;
  bid: number;
  ask: number;
  time: number;
}

export interface ForecastPoint {
  time: number;
  median: number;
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
  | { status: "ok"; pair: string; granularity: Granularity; model: string; points: ForecastPoint[]; indicators?: ForecastIndicator[] }
  | { status: "insufficient_data"; pair: string; granularity: Granularity; have: number; need: number };
