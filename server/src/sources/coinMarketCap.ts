import type { Candle, DataSourceCredentials, PairDefinition, PriceQuote } from "../types.js";
import type { CandleQuery, ConnectionTestResult, DataSource } from "./DataSource.js";

const BASE_URL = "https://pro-api.coinmarketcap.com";
/** After v3 is rejected, stay on v2 this long before probing v3 again (so a plan upgrade is picked up). */
const V3_REPROBE_MS = 60 * 60 * 1000;

interface CmcStatus {
  error_code: number;
  error_message: string | null;
}

interface CmcQuoteEntry {
  price: number;
  last_updated?: string;
}

/** v3: `data` is an array of asset records (see the "get latest crypto prices" guide). */
interface CmcV3Response {
  status?: CmcStatus;
  data?: Array<{ id: number; last_updated?: string; quote?: Record<string, CmcQuoteEntry> }>;
}

/** v2 (legacy): `data` is keyed by symbol, each holding an array of coins with that symbol. */
interface CmcV2Response {
  status?: CmcStatus;
  data?: Record<string, Array<{ quote?: Record<string, CmcQuoteEntry> }>>;
}

type ApiVersion = "v3" | "v2";

/** A failed CoinMarketCap call, carrying the HTTP status so callers can decide whether falling back to v2 is sensible. */
class CmcRequestError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number | undefined,
  ) {
    super(message);
  }

  /**
   * Fall back to v2 when v3 looks unavailable for this key/plan or unusable (400/403/404, or a
   * 200 with no usable quote). Never on a bad key (401) or rate limiting (429): v2 would fail
   * identically, and the retry would hide the real problem or burn more of the shared quota.
   */
  get allowsFallback(): boolean {
    return this.httpStatus !== 401 && this.httpStatus !== 429;
  }
}

/**
 * CoinMarketCap adapter (https://coinmarketcap.com/api/documentation/) for BTC/USD and
 * ETH/USD. Uses the v3 quotes/latest endpoint (requested by numeric asset id), with an
 * automatic fall back to the legacy v2 endpoint (requested by symbol) when v3 is not
 * available to the configured key. The free "Basic" plan is not documented to include
 * historical OHLCV, so unlike OANDA this source cannot backfill history: candleService builds
 * local candle history for crypto pairs by bucketing polled ticks from getLatestPrice (see
 * db/candleRepository.ts appendTick).
 */
export class CoinMarketCapSource implements DataSource {
  readonly id = "coinmarketcap";
  readonly label = "CoinMarketCap";
  readonly supportsHistoricalCandles = false;

  private apiKey = "";
  private v3UnavailableUntil = 0;
  private lastServedVersion: ApiVersion | undefined;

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
    return (await this.fetchQuote(pair)).quote;
  }

  async testConnection(): Promise<ConnectionTestResult> {
    try {
      const btc: PairDefinition = {
        symbol: "BTC/USD",
        base: "BTC",
        quote: "USD",
        assetClass: "crypto",
        sourceId: this.id,
        sourceSymbol: "BTC",
        sourceAssetId: "1",
        invert: false,
      };
      const { version } = await this.fetchQuote(btc);
      return { ok: true, message: version === "v3" ? "v3" : "v2 (fallback)" };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }

  private async fetchQuote(pair: PairDefinition): Promise<{ quote: PriceQuote; version: ApiVersion }> {
    this.assertConfigured();

    const canUseV3 = pair.sourceAssetId !== undefined && Date.now() >= this.v3UnavailableUntil;
    if (!canUseV3) {
      const quote = await this.fetchV2(pair);
      return { quote, version: this.served("v2") };
    }

    try {
      const quote = await this.fetchV3(pair);
      this.v3UnavailableUntil = 0;
      return { quote, version: this.served("v3") };
    } catch (v3Error) {
      if (!(v3Error instanceof CmcRequestError) || !v3Error.allowsFallback) throw v3Error;
      try {
        const quote = await this.fetchV2(pair);
        this.v3UnavailableUntil = Date.now() + V3_REPROBE_MS;
        return { quote, version: this.served("v2") };
      } catch (v2Error) {
        throw new Error(`${v3Error.message}; v2 fallback also failed: ${(v2Error as Error).message}`);
      }
    }
  }

  /** Records which API version answered and logs when that changes, so the active version is visible. */
  private served(version: ApiVersion): ApiVersion {
    if (this.lastServedVersion !== version) {
      console.warn(
        version === "v3"
          ? "CoinMarketCap: using v3 quotes/latest"
          : "CoinMarketCap: using legacy v2 quotes/latest (v3 unavailable for this key/plan or pair)",
      );
      this.lastServedVersion = version;
    }
    return version;
  }

  private async fetchV3(pair: PairDefinition): Promise<PriceQuote> {
    const url = new URL(`${BASE_URL}/v3/cryptocurrency/quotes/latest`);
    url.searchParams.set("id", pair.sourceAssetId as string);
    url.searchParams.set("convert", pair.quote);
    const { body } = await this.request<CmcV3Response>(url);

    // Guard the shape: an unexpected `data` (object, null) must become a "no usable quote" error
    // that can fall back to v2, not a TypeError that escapes.
    const record = Array.isArray(body.data) ? body.data.find((d) => String(d?.id) === pair.sourceAssetId) : undefined;
    return this.toQuote(record?.quote?.[pair.quote], record?.last_updated, pair);
  }

  private async fetchV2(pair: PairDefinition): Promise<PriceQuote> {
    const url = new URL(`${BASE_URL}/v2/cryptocurrency/quotes/latest`);
    url.searchParams.set("symbol", pair.sourceSymbol);
    url.searchParams.set("convert", pair.quote);
    const { body } = await this.request<CmcV2Response>(url);

    return this.toQuote(body.data?.[pair.sourceSymbol]?.[0]?.quote?.[pair.quote], undefined, pair);
  }

  private async request<T extends { status?: CmcStatus }>(url: URL): Promise<{ body: T }> {
    const res = await fetch(url, { headers: { "X-CMC_PRO_API_KEY": this.apiKey, Accept: "application/json" } });
    const body = (await res.json().catch(() => ({}))) as T;
    const errorCode = body.status?.error_code ?? 0;
    if (!res.ok || errorCode !== 0) {
      throw new CmcRequestError(
        `CoinMarketCap request failed: ${body.status?.error_message ?? res.status}`,
        res.ok ? undefined : res.status,
      );
    }
    return { body };
  }

  /**
   * appendTick buckets candles on `time` and writes `price` verbatim, so a malformed value would
   * silently corrupt stored history. Reject anything that is not a finite positive price with a
   * parsable timestamp. CoinMarketCap's quotes/latest has no bid/ask spread, hence bid === ask.
   */
  private toQuote(entry: CmcQuoteEntry | undefined, recordLastUpdated: string | undefined, pair: PairDefinition): PriceQuote {
    const price = entry?.price;
    const time = Math.floor(new Date(entry?.last_updated ?? recordLastUpdated ?? "").getTime() / 1000);
    if (typeof price !== "number" || !Number.isFinite(price) || price <= 0 || !Number.isFinite(time)) {
      throw new CmcRequestError(`No CoinMarketCap quote returned for ${pair.sourceSymbol}/${pair.quote}`, undefined);
    }
    return { bid: price, ask: price, time };
  }
}
