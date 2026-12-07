import type { Candle } from "../types.js";

/**
 * Covariate features for the forecaster. Unlike the display indicators, every
 * array here is aligned 1:1 with the candles (NaN during warm-up), because the
 * model consumes them as parallel time series. All features are causal: value
 * i only uses candles 0..i. Price-like quantities are expressed as percentages
 * so the model sees comparable scales across pairs.
 */

export const TREND_WINDOWS = [30, 60, 120] as const;

export type FeatureSet = Record<string, number[]>;

function nanArray(length: number): number[] {
  return new Array<number>(length).fill(Number.NaN);
}

export function trendPercent(closes: number[], window: number): number[] {
  const out = nanArray(closes.length);
  for (let i = window; i < closes.length; i++) {
    const prev = closes[i - window];
    if (prev !== 0) out[i] = ((closes[i] - prev) / prev) * 100;
  }
  return out;
}

/** EMA seeded with the SMA of the first `period` values; NaN until then. */
export function ema(values: number[], period: number): number[] {
  const out = nanArray(values.length);
  if (values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let prev = sum / period;
  out[period - 1] = prev;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** MACD histogram (12, 26, 9) as a percentage of close. */
export function macdHistogramPercent(closes: number[]): number[] {
  const fast = ema(closes, 12);
  const slow = ema(closes, 26);
  const macd = closes.map((_, i) => fast[i] - slow[i]);
  // Signal line is an EMA over the defined part of the MACD line only.
  const firstDefined = macd.findIndex((v) => !Number.isNaN(v));
  const out = nanArray(closes.length);
  if (firstDefined < 0) return out;
  const signalDefined = ema(macd.slice(firstDefined), 9);
  for (let j = 0; j < signalDefined.length; j++) {
    const i = firstDefined + j;
    if (!Number.isNaN(signalDefined[j]) && closes[i] !== 0) {
      out[i] = ((macd[i] - signalDefined[j]) / closes[i]) * 100;
    }
  }
  return out;
}

function trueRange(c: Candle, prevClose: number): number {
  return Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
}

/** Wilder-smoothed ATR as a percentage of close. */
export function atrPercent(candles: Candle[], period = 14): number[] {
  const out = nanArray(candles.length);
  if (candles.length <= period) return out;
  let sum = 0;
  for (let i = 1; i <= period; i++) sum += trueRange(candles[i], candles[i - 1].close);
  let atr = sum / period;
  if (candles[period].close !== 0) out[period] = (atr / candles[period].close) * 100;
  for (let i = period + 1; i < candles.length; i++) {
    atr = (atr * (period - 1) + trueRange(candles[i], candles[i - 1].close)) / period;
    if (candles[i].close !== 0) out[i] = (atr / candles[i].close) * 100;
  }
  return out;
}

/** Wilder's ADX, 0-100. First value appears at index 2*period - 1. */
export function adx(candles: Candle[], period = 14): number[] {
  const n = candles.length;
  const out = nanArray(n);
  if (n < 2 * period) return out;

  const tr: number[] = [];
  const plusDm: number[] = [];
  const minusDm: number[] = [];
  for (let i = 1; i < n; i++) {
    const up = candles[i].high - candles[i - 1].high;
    const down = candles[i - 1].low - candles[i].low;
    plusDm.push(up > down && up > 0 ? up : 0);
    minusDm.push(down > up && down > 0 ? down : 0);
    tr.push(trueRange(candles[i], candles[i - 1].close));
  }

  let smTr = tr.slice(0, period).reduce((a, b) => a + b, 0);
  let smPlus = plusDm.slice(0, period).reduce((a, b) => a + b, 0);
  let smMinus = minusDm.slice(0, period).reduce((a, b) => a + b, 0);

  const dx: number[] = [];
  const dxIndex: number[] = [];
  const pushDx = (candleIndex: number) => {
    const plusDi = smTr === 0 ? 0 : (100 * smPlus) / smTr;
    const minusDi = smTr === 0 ? 0 : (100 * smMinus) / smTr;
    const total = plusDi + minusDi;
    dx.push(total === 0 ? 0 : (100 * Math.abs(plusDi - minusDi)) / total);
    dxIndex.push(candleIndex);
  };
  pushDx(period);
  for (let j = period; j < tr.length; j++) {
    smTr = smTr - smTr / period + tr[j];
    smPlus = smPlus - smPlus / period + plusDm[j];
    smMinus = smMinus - smMinus / period + minusDm[j];
    pushDx(j + 1);
  }

  let adxValue = dx.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[dxIndex[period - 1]] = adxValue;
  for (let j = period; j < dx.length; j++) {
    adxValue = (adxValue * (period - 1) + dx[j]) / period;
    out[dxIndex[j]] = adxValue;
  }
  return out;
}

/** Bollinger band width, (upper - lower) / middle, in percent. */
export function bollingerWidthPercent(closes: number[], period = 20, mult = 2): number[] {
  const out = nanArray(closes.length);
  for (let i = period - 1; i < closes.length; i++) {
    const window = closes.slice(i - period + 1, i + 1);
    const mean = window.reduce((a, b) => a + b, 0) / period;
    if (mean === 0) continue;
    const variance = window.reduce((a, b) => a + (b - mean) ** 2, 0) / period;
    out[i] = ((2 * mult * Math.sqrt(variance)) / mean) * 100;
  }
  return out;
}

function gapPercent(fast: number[], slow: number[], closes: number[]): number[] {
  return closes.map((c, i) => (c === 0 ? Number.NaN : ((fast[i] - slow[i]) / c) * 100));
}

export function buildForecastFeatures(candles: Candle[]): FeatureSet {
  const closes = candles.map((c) => c.close);
  const features: FeatureSet = {};
  for (const w of TREND_WINDOWS) features[`trend_${w}`] = trendPercent(closes, w);

  const ema20 = ema(closes, 20);
  const ema50 = ema(closes, 50);
  const ema200 = ema(closes, 200);
  features.ema_20_50_gap = gapPercent(ema20, ema50, closes);
  features.ema_50_200_gap = gapPercent(ema50, ema200, closes);
  features.adx_14 = adx(candles, 14);
  features.macd_hist = macdHistogramPercent(closes);
  features.roc_14 = trendPercent(closes, 14);
  features.atr_14 = atrPercent(candles, 14);
  features.bb_width = bollingerWidthPercent(closes, 20, 2);
  return features;
}
