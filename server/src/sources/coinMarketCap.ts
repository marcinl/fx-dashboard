import type { Candle, DataSourceCredentials, PairDefinition, PriceQuote } from "../types.js";
import type { CandleQuery, ConnectionTestResult, DataSource } from "./DataSource.js";

interface CmcQuoteResponse {
  status: { error_code: number; error_message: string | null };
  data: Record<string, Array<{ quote: Record<string, { price: number; last_updated: string }> }>>;
}

/**
 * CoinMarketCap adapter (https://coinmarketcap.com/api/documentation/v1/) for
 * BTC/USD and ETH/USD. The free "Basic" plan only grants the latest-quote
 * endpoint, not historical OHLCV - so, unlike OANDA, this source cannot
 * backfill history. candleService builds up local candle history for crypto
 * pairs by bucketing polled ticks from getLatestPrice (see
 * db/candleRepository.ts appendTick).
 */
export class CoinMarketCapSource implements DataSource {
  readonly id = "coinmarketcap";
  readonly label = "CoinMarketCap";
  readonly supportsHistoricalCandles = false;

  private apiKey = "";

  configure(credentials: DataSourceCredentials): void {
    this.apiKey = credentials.apiKey ?? "";
  }

  private assertConfigured(): void {
    if (!this.apiKey) {
      throw new Error("CoinMarketCap API key is not configured");
    }
  }

  async getCandles(_query: CandleQuery): Promise<Candle[]> {
    throw new Error("CoinMarketCap free tier does not provide historical OHLCV candles");
  }

  async getLatestPrice(pair: PairDefinition): Promise<PriceQuote> {
    this.assertConfigured();
    const url = new URL("https://pro-api.coinmarketcap.com/v2/cryptocurrency/quotes/latest");
    url.searchParams.set("symbol", pair.sourceSymbol);
    url.searchParams.set("convert", pair.quote);

    const res = await fetch(url, { headers: { "X-CMC_PRO_API_KEY": this.apiKey } });
    const data = (await res.json()) as CmcQuoteResponse;
    if (!res.ok || data.status.error_code !== 0) {
      throw new Error(`CoinMarketCap request failed: ${data.status.error_message ?? res.status}`);
    }
    const entry = data.data[pair.sourceSymbol]?.[0];
    const quote = entry?.quote[pair.quote];
    if (!quote) {
      throw new Error(`No CoinMarketCap quote returned for ${pair.sourceSymbol}/${pair.quote}`);
    }
    // CoinMarketCap's quotes/latest endpoint has no bid/ask spread.
    return {
      bid: quote.price,
      ask: quote.price,
      time: Math.floor(new Date(quote.last_updated).getTime() / 1000),
    };
  }

  async testConnection(): Promise<ConnectionTestResult> {
    try {
      this.assertConfigured();
      const url = new URL("https://pro-api.coinmarketcap.com/v2/cryptocurrency/quotes/latest");
      url.searchParams.set("symbol", "BTC");
      url.searchParams.set("convert", "USD");
      const res = await fetch(url, { headers: { "X-CMC_PRO_API_KEY": this.apiKey } });
      const data = (await res.json()) as CmcQuoteResponse;
      if (!res.ok || data.status.error_code !== 0) {
        return { ok: false, message: data.status.error_message ?? `HTTP ${res.status}` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }
}
