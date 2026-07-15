import type { Candle, DataSourceCredentials, PairDefinition, PriceQuote } from "../types.js";
import type { CandleQuery, ConnectionTestResult, DataSource } from "./DataSource.js";
import { invertCandle } from "./DataSource.js";

interface OandaCandleResponse {
  candles: Array<{
    time: string;
    complete: boolean;
    volume: number;
    mid?: { o: string; h: string; l: string; c: string };
  }>;
}

interface OandaPricingResponse {
  prices: Array<{
    time: string;
    bids: Array<{ price: string }>;
    asks: Array<{ price: string }>;
  }>;
}

/**
 * OANDA v20 REST API adapter (https://developer.oanda.com/rest-live-v20/introduction/).
 * Covers all forex pairs plus XAU/USD directly. Practice ("demo") and live
 * environments use different hosts.
 */
export class OandaSource implements DataSource {
  readonly id = "oanda";
  readonly label = "OANDA";
  readonly supportsHistoricalCandles = true;

  private apiKey = "";
  private accountId = "";
  private environment: "demo" | "live" = "demo";

  configure(credentials: DataSourceCredentials): void {
    this.apiKey = credentials.apiKey ?? "";
    this.accountId = credentials.accountId ?? "";
    this.environment = credentials.environment === "live" ? "live" : "demo";
  }

  private get baseUrl(): string {
    return this.environment === "live"
      ? "https://api-fxtrade.oanda.com"
      : "https://api-fxpractice.oanda.com";
  }

  private headers(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.apiKey}`,
      "Accept-Datetime-Format": "UNIX",
    };
  }

  private assertConfigured(): void {
    if (!this.apiKey) {
      throw new Error("OANDA API key is not configured");
    }
  }

  async getCandles(query: CandleQuery): Promise<Candle[]> {
    this.assertConfigured();
    const { pair, granularity, count } = query;
    const url = new URL(`${this.baseUrl}/v3/instruments/${pair.sourceSymbol}/candles`);
    url.searchParams.set("granularity", granularity);
    url.searchParams.set("count", String(count));
    url.searchParams.set("price", "M");

    const res = await fetch(url, { headers: this.headers() });
    if (!res.ok) {
      throw new Error(`OANDA candles request failed: ${res.status} ${await res.text()}`);
    }
    const data = (await res.json()) as OandaCandleResponse;
    const candles: Candle[] = data.candles
      .filter((c) => c.mid)
      .map((c) => ({
        time: Math.floor(Number(c.time)),
        open: Number(c.mid!.o),
        high: Number(c.mid!.h),
        low: Number(c.mid!.l),
        close: Number(c.mid!.c),
        volume: c.volume,
      }));
    return pair.invert ? candles.map(invertCandle) : candles;
  }

  async getLatestPrice(pair: PairDefinition): Promise<PriceQuote> {
    this.assertConfigured();
    if (!this.accountId) {
      throw new Error("OANDA account ID is not configured");
    }
    const url = new URL(`${this.baseUrl}/v3/accounts/${this.accountId}/pricing`);
    url.searchParams.set("instruments", pair.sourceSymbol);

    const res = await fetch(url, { headers: this.headers() });
    if (!res.ok) {
      throw new Error(`OANDA pricing request failed: ${res.status} ${await res.text()}`);
    }
    const data = (await res.json()) as OandaPricingResponse;
    const quote = data.prices[0];
    if (!quote) {
      throw new Error(`No OANDA price returned for ${pair.sourceSymbol}`);
    }
    const sourceBid = Number(quote.bids[0]?.price);
    const sourceAsk = Number(quote.asks[0]?.price);
    // Inverting a price swaps bid/ask: 1/bid > 1/ask, so the new ask (higher)
    // comes from the original bid, and the new bid (lower) from the original ask.
    const bid = pair.invert ? 1 / sourceAsk : sourceBid;
    const ask = pair.invert ? 1 / sourceBid : sourceAsk;
    return { bid, ask, time: Math.floor(Number(quote.time)) };
  }

  async testConnection(): Promise<ConnectionTestResult> {
    try {
      this.assertConfigured();
      if (!this.accountId) {
        return { ok: false, message: "OANDA account ID is not configured" };
      }
      const url = new URL(`${this.baseUrl}/v3/accounts/${this.accountId}/summary`);
      const res = await fetch(url, { headers: this.headers() });
      if (!res.ok) {
        return { ok: false, message: `OANDA responded with ${res.status}` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }
}
