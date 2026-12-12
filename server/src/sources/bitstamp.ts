import type { Candle, DataSourceCredentials, Granularity, PairDefinition, PriceQuote } from "../types.js";
import type { CandleQuery, ConnectionTestResult, DataSource } from "./DataSource.js";

const BASE_URL = "https://www.bitstamp.net/api/v2";
const PAGE_LIMIT = 1000;
/** Bounds paging for very long requests; 20 pages of daily candles is more history than exists. */
const MAX_PAGES = 20;

/** Candle sizes Bitstamp serves directly. W and M are built from D; S10 is not available at all. */
const NATIVE_STEP_SECONDS: Partial<Record<Granularity, number>> = {
  M1: 60,
  M5: 300,
  M15: 900,
  M30: 1800,
  H1: 3600,
  H4: 14400,
  D: 86400,
};

interface BitstampOhlcResponse {
  data?: { ohlc?: Array<Record<"timestamp" | "open" | "high" | "low" | "close" | "volume", string>> };
}

interface BitstampTickerResponse {
  bid?: string;
  ask?: string;
  timestamp?: string;
}

function market(pair: PairDefinition): string {
  return `${pair.base}${pair.quote}`.toLowerCase();
}

/** Start (UTC) of the Monday-based week or calendar month containing `time`. */
function periodStart(time: number, granularity: "W" | "M"): number {
  const d = new Date(time * 1000);
  if (granularity === "M") return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000;
  const daysSinceMonday = (d.getUTCDay() + 6) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - daysSinceMonday) / 1000;
}

export function aggregateDaily(daily: Candle[], granularity: "W" | "M"): Candle[] {
  const out: Candle[] = [];
  for (const c of daily) {
    const time = periodStart(c.time, granularity);
    const current = out[out.length - 1];
    if (current && current.time === time) {
      current.high = Math.max(current.high, c.high);
      current.low = Math.min(current.low, c.low);
      current.close = c.close;
      current.volume = (current.volume ?? 0) + (c.volume ?? 0);
    } else {
      out.push({ ...c, time });
    }
  }
  // A first period that begins mid-way through (history was cut there) would show a wrong open and range.
  if (daily.length > 0 && out[0].time < daily[0].time) out.shift();
  return out;
}

/**
 * Bitstamp public market data (https://www.bitstamp.net/api/) for BTC/USD and ETH/USD:
 * no API key, native historical candles and a real bid/ask quote.
 */
export class BitstampSource implements DataSource {
  readonly id = "bitstamp";
  readonly label = "Bitstamp";
  readonly supportsHistoricalCandles = true;
  readonly tickBuiltGranularities: Granularity[] = ["S10"];

  configure(_credentials: DataSourceCredentials): void {
    // public endpoints only
  }

  async getCandles({ pair, granularity, count }: CandleQuery): Promise<Candle[]> {
    if (granularity === "W" || granularity === "M") {
      // One extra period's worth of days, so dropping a partial first period still leaves `count`.
      const daysPerPeriod = granularity === "W" ? 7 : 31;
      const daily = await this.fetchHistory(pair, NATIVE_STEP_SECONDS.D!, (count + 1) * daysPerPeriod);
      return aggregateDaily(daily, granularity).slice(-count);
    }
    const step = NATIVE_STEP_SECONDS[granularity];
    if (step === undefined) throw new Error(`Bitstamp does not provide ${granularity} candles`);
    return this.fetchHistory(pair, step, count);
  }

  /** Pages backwards from now until `count` candles are collected or history runs out. */
  private async fetchHistory(pair: PairDefinition, step: number, count: number): Promise<Candle[]> {
    let candles: Candle[] = [];
    let end: number | undefined;
    for (let page = 0; page < MAX_PAGES && candles.length < count; page++) {
      const url = new URL(`${BASE_URL}/ohlc/${market(pair)}/`);
      url.searchParams.set("step", String(step));
      url.searchParams.set("limit", String(Math.min(PAGE_LIMIT, count - candles.length)));
      if (end !== undefined) url.searchParams.set("end", String(end));

      const body = await this.request<BitstampOhlcResponse>(url);
      if (!Array.isArray(body.data?.ohlc)) throw new Error("Bitstamp returned no candle data");

      const older = body.data.ohlc
        .map((r): Candle => ({
          time: Number(r.timestamp),
          open: Number(r.open),
          high: Number(r.high),
          low: Number(r.low),
          close: Number(r.close),
          volume: Number(r.volume),
        }))
        .filter((c) => [c.time, c.open, c.high, c.low, c.close].every((v) => Number.isFinite(v) && v > 0))
        // Anything not strictly older than what we hold would duplicate candles (or loop forever).
        .filter((c) => candles.length === 0 || c.time < candles[0].time)
        .sort((a, b) => a.time - b.time);

      if (older.length === 0) break;
      candles = older.concat(candles);
      end = candles[0].time - 1;
    }
    return candles.slice(-count);
  }

  async getLatestPrice(pair: PairDefinition): Promise<PriceQuote> {
    const body = await this.request<BitstampTickerResponse>(new URL(`${BASE_URL}/ticker/${market(pair)}/`));
    const bid = Number(body.bid);
    const ask = Number(body.ask);
    const time = Number(body.timestamp);
    if (![bid, ask, time].every((v) => Number.isFinite(v) && v > 0)) {
      throw new Error(`No Bitstamp quote returned for ${pair.symbol}`);
    }
    return { bid, ask, time };
  }

  async testConnection(): Promise<ConnectionTestResult> {
    try {
      await this.request<BitstampTickerResponse>(new URL(`${BASE_URL}/ticker/btcusd/`));
      return { ok: true };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }

  private async request<T>(url: URL): Promise<T> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Bitstamp request failed: ${res.status}`);
    return (await res.json()) as T;
  }
}
