import type { Candle, DataSourceCredentials, PairDefinition, PriceQuote } from "../types.js";
import type { CandleQuery, ConnectionTestResult, DataSource } from "./DataSource.js";

interface MetalsLatestResponse {
  success: boolean;
  base: string;
  timestamp: number;
  rates: Record<string, number>;
  error?: { message?: string };
}

/**
 * metals-api.com adapter (https://metals-api.com/documentation). Free/basic
 * plans only expose latest spot rates, not intraday OHLC history, so this
 * source does not support historical candles - it is registered mainly as a
 * secondary/cross-check source for metals and a demonstration of the
 * pluggable source interface (swap it in for XAU/USD via Settings if OANDA
 * is unavailable).
 */
export class MetalsApiSource implements DataSource {
  readonly id = "metals-api";
  readonly label = "Metals-API";
  readonly supportsHistoricalCandles = false;

  private apiKey = "";

  configure(credentials: DataSourceCredentials): void {
    this.apiKey = credentials.apiKey ?? "";
  }

  private assertConfigured(): void {
    if (!this.apiKey) {
      throw new Error("Metals-API key is not configured");
    }
  }

  async getCandles(_query: CandleQuery): Promise<Candle[]> {
    throw new Error("Metals-API does not provide historical OHLC candles");
  }

  async getLatestPrice(pair: PairDefinition): Promise<PriceQuote> {
    this.assertConfigured();
    const url = new URL("https://metals-api.com/api/latest");
    url.searchParams.set("access_key", this.apiKey);
    url.searchParams.set("base", pair.quote);
    url.searchParams.set("symbols", pair.base);

    const res = await fetch(url);
    const data = (await res.json()) as MetalsLatestResponse;
    if (!res.ok || !data.success) {
      throw new Error(`Metals-API request failed: ${data.error?.message ?? res.status}`);
    }
    const rate = data.rates[pair.base];
    if (!rate) {
      throw new Error(`No Metals-API rate returned for ${pair.base}/${pair.quote}`);
    }
    // metals-api only exposes a single spot rate, no bid/ask spread.
    const price = 1 / rate;
    return { bid: price, ask: price, time: data.timestamp };
  }

  async testConnection(): Promise<ConnectionTestResult> {
    try {
      this.assertConfigured();
      const url = new URL("https://metals-api.com/api/latest");
      url.searchParams.set("access_key", this.apiKey);
      url.searchParams.set("base", "USD");
      url.searchParams.set("symbols", "XAU");
      const res = await fetch(url);
      const data = (await res.json()) as MetalsLatestResponse;
      if (!res.ok || !data.success) {
        return { ok: false, message: data.error?.message ?? `HTTP ${res.status}` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }
}
