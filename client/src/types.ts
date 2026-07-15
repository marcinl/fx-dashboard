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

export type IndicatorId = "ROC" | "WILLIAMS_R" | "RSI" | "STDDEV";
export type IndicatorPlacement = "off" | "overlay" | "pane";

export const INDICATOR_LABELS: Record<IndicatorId, string> = {
  ROC: "ROC",
  WILLIAMS_R: "Williams %R",
  RSI: "RSI",
  STDDEV: "STDDEV",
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

export interface AppSettings {
  refreshIntervalSeconds: number;
  enabledPairs: string[];
  focusedPair: string;
  sources: Record<string, DataSourceCredentials>;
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
