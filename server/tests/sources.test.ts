import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OandaSource } from "../src/sources/oanda.js";
import { MetalsApiSource } from "../src/sources/metalsApi.js";
import { CoinMarketCapSource } from "../src/sources/coinMarketCap.js";
import { aggregateDaily, BitstampSource } from "../src/sources/bitstamp.js";
import { findPairDefinition } from "../src/config/defaults.js";

function jsonResponse(body: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("OandaSource", () => {
  const eurUsd = findPairDefinition("USD/EUR")!; // OANDA instrument EUR_USD, inverted
  const eurAud = findPairDefinition("EUR/AUD")!; // OANDA instrument EUR_AUD, not inverted

  it("parses candles and inverts the OHLC values for inverted pairs", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        candles: [
          { time: "1000", complete: true, volume: 10, mid: { o: "1.10", h: "1.12", l: "1.08", c: "1.11" } },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const source = new OandaSource();
    source.configure({ apiKey: "key", accountId: "acc", environment: "demo" });
    const candles = await source.getCandles({ pair: eurUsd, granularity: "M5", count: 1 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const requestedUrl = String(fetchMock.mock.calls[0][0]);
    expect(requestedUrl).toContain("/v3/instruments/EUR_USD/candles");
    expect(requestedUrl).toContain("api-fxpractice.oanda.com");

    expect(candles).toHaveLength(1);
    // Inverted: open = 1/1.10, high = 1/low(1.08), low = 1/high(1.12), close = 1/1.11
    expect(candles[0].open).toBeCloseTo(1 / 1.1, 10);
    expect(candles[0].high).toBeCloseTo(1 / 1.08, 10);
    expect(candles[0].low).toBeCloseTo(1 / 1.12, 10);
    expect(candles[0].close).toBeCloseTo(1 / 1.11, 10);
  });

  it("does not invert candles for pairs that match OANDA's native direction", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        candles: [{ time: "1000", complete: true, volume: 5, mid: { o: "1.6", h: "1.65", l: "1.55", c: "1.62" } }],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const source = new OandaSource();
    source.configure({ apiKey: "key", accountId: "acc" });
    const candles = await source.getCandles({ pair: eurAud, granularity: "D", count: 1 });

    expect(candles[0].open).toBe(1.6);
    expect(candles[0].close).toBe(1.62);
  });

  it("uses the live host when environment is 'live'", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ candles: [] }));
    vi.stubGlobal("fetch", fetchMock);

    const source = new OandaSource();
    source.configure({ apiKey: "key", accountId: "acc", environment: "live" });
    await source.getCandles({ pair: eurAud, granularity: "D", count: 1 });

    expect(String(fetchMock.mock.calls[0][0])).toContain("api-fxtrade.oanda.com");
  });

  it("inverts and swaps bid/ask for inverted pairs", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ prices: [{ time: "1000", bids: [{ price: "1.10" }], asks: [{ price: "1.12" }] }] }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const source = new OandaSource();
    source.configure({ apiKey: "key", accountId: "acc" });
    const { bid, ask } = await source.getLatestPrice(eurUsd);

    // EUR_USD bid=1.10/ask=1.12 -> inverted USD/EUR bid=1/1.12, ask=1/1.10
    expect(bid).toBeCloseTo(1 / 1.12, 10);
    expect(ask).toBeCloseTo(1 / 1.1, 10);
    expect(bid).toBeLessThan(ask);
  });

  it("reports a failed connection test when the request errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, false, 401)));
    const source = new OandaSource();
    source.configure({ apiKey: "bad-key", accountId: "acc" });
    const result = await source.testConnection();
    expect(result.ok).toBe(false);
  });

  it("throws a clear error when not configured", async () => {
    const source = new OandaSource();
    await expect(source.getCandles({ pair: eurUsd, granularity: "D", count: 1 })).rejects.toThrow(/not configured/);
  });
});

describe("MetalsApiSource", () => {
  const xauUsd = findPairDefinition("XAU/USD")!;

  it("inverts the metals-api rate (currency-per-metal) into a metal price", async () => {
    // metals-api returns e.g. rates.XAU = 0.00047 (ounces of gold per 1 USD)
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ success: true, base: "USD", timestamp: 1000, rates: { XAU: 0.0005 } })),
    );
    const source = new MetalsApiSource();
    source.configure({ apiKey: "key" });
    const { bid, ask } = await source.getLatestPrice(xauUsd);
    expect(bid).toBeCloseTo(1 / 0.0005, 10);
    expect(ask).toBeCloseTo(1 / 0.0005, 10);
  });

  it("throws when the API responds with success: false", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ success: false, error: { message: "invalid key" } })),
    );
    const source = new MetalsApiSource();
    source.configure({ apiKey: "bad" });
    await expect(source.getLatestPrice(xauUsd)).rejects.toThrow(/invalid key/);
  });
});

describe("CoinMarketCapSource", () => {
  const btcUsd = findPairDefinition("BTC/USD")!;

  const ok = { error_code: 0, error_message: null };
  const v3Body = (overrides: Record<string, unknown> = {}) => ({
    status: ok,
    data: [
      {
        id: 1,
        symbol: "BTC",
        last_updated: "2024-01-01T00:00:05.000Z",
        quote: { USD: { price: 65000.5, last_updated: "2024-01-01T00:00:00.000Z" } },
        ...overrides,
      },
    ],
  });
  const v2Body = {
    status: ok,
    data: { BTC: [{ quote: { USD: { price: 64000.25, last_updated: "2024-01-01T00:00:00.000Z" } } }] },
  };
  const errorBody = (message: string) => ({ status: { error_code: 1006, error_message: message } });

  function configured() {
    const source = new CoinMarketCapSource();
    source.configure({ apiKey: "key" });
    return source;
  }

  function urlsCalled(fetchMock: ReturnType<typeof vi.fn>): string[] {
    return fetchMock.mock.calls.map((c) => String(c[0]));
  }

  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("defines numeric CoinMarketCap ids for BTC and ETH", () => {
    expect(btcUsd.sourceAssetId).toBe("1");
    expect(findPairDefinition("ETH/USD")!.sourceAssetId).toBe("1027");
  });

  it("requests v3 by id and parses the array response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(v3Body()));
    vi.stubGlobal("fetch", fetchMock);

    const quote = await configured().getLatestPrice(btcUsd);

    expect(quote).toEqual({ bid: 65000.5, ask: 65000.5, time: Math.floor(Date.parse("2024-01-01T00:00:00.000Z") / 1000) });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = new URL(urlsCalled(fetchMock)[0]);
    expect(url.pathname).toBe("/v3/cryptocurrency/quotes/latest");
    expect(url.searchParams.get("id")).toBe("1");
    expect(url.searchParams.get("convert")).toBe("USD");
    expect(fetchMock.mock.calls[0][1].headers["X-CMC_PRO_API_KEY"]).toBe("key");
  });

  it("falls back to the record-level last_updated when the quote has none", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse(v3Body({ quote: { USD: { price: 10 } } }))),
    );
    const quote = await configured().getLatestPrice(btcUsd);
    expect(quote.time).toBe(Math.floor(Date.parse("2024-01-01T00:00:05.000Z") / 1000));
  });

  it("picks the record matching the requested id, not just the first one", async () => {
    const body = {
      status: ok,
      data: [
        { id: 999, quote: { USD: { price: 1, last_updated: "2024-01-01T00:00:00.000Z" } } },
        { id: 1, quote: { USD: { price: 65000.5, last_updated: "2024-01-01T00:00:00.000Z" } } },
      ],
    };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(body)));
    expect((await configured().getLatestPrice(btcUsd)).bid).toBe(65000.5);
  });

  it.each([403, 404, 400])("falls back to v2 by symbol when v3 returns HTTP %i", async (status) => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(errorBody("plan does not include this endpoint"), false, status))
      .mockResolvedValueOnce(jsonResponse(v2Body));
    vi.stubGlobal("fetch", fetchMock);

    const quote = await configured().getLatestPrice(btcUsd);

    expect(quote.bid).toBe(64000.25);
    const [first, second] = urlsCalled(fetchMock).map((u) => new URL(u));
    expect(first.pathname).toBe("/v3/cryptocurrency/quotes/latest");
    expect(second.pathname).toBe("/v2/cryptocurrency/quotes/latest");
    expect(second.searchParams.get("symbol")).toBe("BTC");
  });

  it("falls back to v2 when v3 answers 200 with no usable quote (e.g. changed shape)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ status: ok, data: {} }))
      .mockResolvedValueOnce(jsonResponse(v2Body));
    vi.stubGlobal("fetch", fetchMock);
    expect((await configured().getLatestPrice(btcUsd)).bid).toBe(64000.25);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([401, 429])("does not fall back on HTTP %i and surfaces the error", async (status) => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(errorBody("key problem"), false, status));
    vi.stubGlobal("fetch", fetchMock);

    await expect(configured().getLatestPrice(btcUsd)).rejects.toThrow(/key problem/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports both failures when v3 and the v2 fallback fail", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(errorBody("no v3"), false, 403))
        .mockResolvedValueOnce(jsonResponse(errorBody("no v2 either"), false, 500)),
    );
    await expect(configured().getLatestPrice(btcUsd)).rejects.toThrow(/no v3.*v2 fallback also failed: .*no v2 either/);
  });

  it("stays on v2 after a fallback and re-probes v3 after an hour", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2024-01-01T00:00:00Z"));
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(errorBody("no v3"), false, 403)) // v3 probe fails
      .mockResolvedValueOnce(jsonResponse(v2Body)) // fallback
      .mockResolvedValueOnce(jsonResponse(v2Body)) // next poll goes straight to v2
      .mockResolvedValueOnce(jsonResponse(v3Body())); // hour later: v3 works again
    vi.stubGlobal("fetch", fetchMock);
    const source = configured();

    await source.getLatestPrice(btcUsd);
    await source.getLatestPrice(btcUsd);
    expect(urlsCalled(fetchMock).map((u) => new URL(u).pathname)).toEqual([
      "/v3/cryptocurrency/quotes/latest",
      "/v2/cryptocurrency/quotes/latest",
      "/v2/cryptocurrency/quotes/latest",
    ]);

    vi.setSystemTime(new Date("2024-01-01T01:00:01Z"));
    expect((await source.getLatestPrice(btcUsd)).bid).toBe(65000.5);
    expect(new URL(urlsCalled(fetchMock)[3]).pathname).toBe("/v3/cryptocurrency/quotes/latest");
  });

  it("uses v2 by symbol for a pair without a CoinMarketCap id", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(v2Body));
    vi.stubGlobal("fetch", fetchMock);
    const { sourceAssetId: _omit, ...withoutId } = btcUsd;

    expect((await configured().getLatestPrice(withoutId)).bid).toBe(64000.25);
    expect(new URL(urlsCalled(fetchMock)[0]).pathname).toBe("/v2/cryptocurrency/quotes/latest");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a zero price", { quote: { USD: { price: 0, last_updated: "2024-01-01T00:00:00.000Z" } } }],
    ["a negative price", { quote: { USD: { price: -5, last_updated: "2024-01-01T00:00:00.000Z" } } }],
    ["a non-numeric price", { quote: { USD: { price: "n/a", last_updated: "2024-01-01T00:00:00.000Z" } } }],
    ["an unparsable timestamp", { last_updated: "garbage", quote: { USD: { price: 5, last_updated: "garbage" } } }],
    ["a missing timestamp", { last_updated: undefined, quote: { USD: { price: 5 } } }],
  ])("never stores a quote with %s", async (_label, overrides) => {
    // Both versions return the bad quote, so the failure surfaces instead of writing NaN into candles.
    const bad = v3Body(overrides);
    const badV2 = { status: ok, data: { BTC: [{ quote: (overrides as { quote: unknown }).quote }] } };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(jsonResponse(bad)).mockResolvedValueOnce(jsonResponse(badV2)),
    );
    await expect(configured().getLatestPrice(btcUsd)).rejects.toThrow(/No CoinMarketCap quote returned for BTC\/USD/);
  });

  it("fails clearly when the API key is missing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const source = new CoinMarketCapSource();
    await expect(source.getLatestPrice(btcUsd)).rejects.toThrow(/API key is not configured/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("testConnection reports which version answered, and failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(v3Body())));
    expect(await configured().testConnection()).toEqual({ ok: true, message: "v3" });

    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(errorBody("no v3"), false, 403))
        .mockResolvedValueOnce(jsonResponse(v2Body)),
    );
    expect(await configured().testConnection()).toEqual({ ok: true, message: "v2 (fallback)" });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(errorBody("bad key"), false, 401)));
    expect(await configured().testConnection()).toEqual({ ok: false, message: "CoinMarketCap request failed: bad key" });

    expect((await new CoinMarketCapSource().testConnection()).ok).toBe(false);
  });

  it("does not support historical candles", async () => {
    const source = new CoinMarketCapSource();
    expect(source.supportsHistoricalCandles).toBe(false);
    await expect(source.getCandles({ pair: btcUsd, granularity: "M5", count: 1 })).rejects.toThrow();
  });
});

describe("BitstampSource", () => {
  const btcUsd = findPairDefinition("BTC/USD")!;
  const row = (time: number, close = 100) => ({
    timestamp: String(time),
    open: "100",
    high: "110",
    low: "90",
    close: String(close),
    volume: "2",
  });
  const page = (times: number[]) => jsonResponse({ data: { ohlc: times.map((t) => row(t)) } });
  const urls = (mock: ReturnType<typeof vi.fn>) => mock.mock.calls.map((c) => new URL(String(c[0])));

  it("serves BTC/USD and ETH/USD", () => {
    expect(btcUsd.sourceId).toBe("bitstamp");
    expect(findPairDefinition("ETH/USD")!.sourceId).toBe("bitstamp");
  });

  it("requests native candles and parses the string fields", async () => {
    const fetchMock = vi.fn().mockResolvedValue(page([3600, 7200]));
    vi.stubGlobal("fetch", fetchMock);
    const candles = await new BitstampSource().getCandles({ pair: btcUsd, granularity: "H1", count: 2 });
    expect(candles[0]).toEqual({ time: 3600, open: 100, high: 110, low: 90, close: 100, volume: 2 });
    const [url] = urls(fetchMock);
    expect(url.pathname).toBe("/api/v2/ohlc/btcusd/");
    expect(url.searchParams.get("step")).toBe("3600");
    expect(url.searchParams.get("limit")).toBe("2");
  });

  it("pages backwards until it has enough, without duplicates", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(page([300, 360])).mockResolvedValueOnce(page([180, 240, 300]));
    vi.stubGlobal("fetch", fetchMock);
    const candles = await new BitstampSource().getCandles({ pair: btcUsd, granularity: "M1", count: 4 });
    expect(candles.map((c) => c.time)).toEqual([180, 240, 300, 360]);
    expect(urls(fetchMock)[1].searchParams.get("end")).toBe("299");
  });

  it("stops when history runs out", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(page([60, 120])).mockResolvedValue(page([]));
    vi.stubGlobal("fetch", fetchMock);
    const candles = await new BitstampSource().getCandles({ pair: btcUsd, granularity: "M1", count: 5000 });
    expect(candles).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("builds Monday-based weekly candles and drops a partial first week", () => {
    const day = (iso: string, close: number, high: number): import("../src/types.js").Candle => ({
      time: Date.parse(iso) / 1000,
      open: close - 1,
      high,
      low: close - 2,
      close,
      volume: 1,
    });
    const weekly = aggregateDaily(
      [
        day("2024-01-04T00:00:00Z", 10, 11), // Thursday: its week is incomplete
        day("2024-01-08T00:00:00Z", 20, 25), // Monday
        day("2024-01-09T00:00:00Z", 22, 23),
      ],
      "W",
    );
    expect(weekly).toEqual([{ time: Date.parse("2024-01-08T00:00:00Z") / 1000, open: 19, high: 25, low: 18, close: 22, volume: 2 }]);
  });

  it("builds calendar-month candles", () => {
    const mk = (iso: string, close: number) => ({ time: Date.parse(iso) / 1000, open: close, high: close, low: close, close });
    const monthly = aggregateDaily([mk("2024-01-01T00:00:00Z", 1), mk("2024-01-31T00:00:00Z", 2), mk("2024-02-01T00:00:00Z", 3)], "M");
    expect(monthly.map((c) => [c.time, c.close])).toEqual([
      [Date.parse("2024-01-01T00:00:00Z") / 1000, 2],
      [Date.parse("2024-02-01T00:00:00Z") / 1000, 3],
    ]);
  });

  it("returns a real bid/ask quote and rejects an unusable one", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ bid: "48098.77", ask: "48098.78", timestamp: "1796626539" })));
    expect(await new BitstampSource().getLatestPrice(btcUsd)).toEqual({ bid: 48098.77, ask: 48098.78, time: 1796626539 });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({})));
    await expect(new BitstampSource().getLatestPrice(btcUsd)).rejects.toThrow(/No Bitstamp quote/);
  });

  it("surfaces HTTP errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, false, 429)));
    await expect(new BitstampSource().getCandles({ pair: btcUsd, granularity: "H1", count: 1 })).rejects.toThrow(/429/);
    expect((await new BitstampSource().testConnection()).ok).toBe(false);
  });

  it("leaves 10-second candles to be built from ticks", async () => {
    const source = new BitstampSource();
    expect(source.tickBuiltGranularities).toEqual(["S10"]);
    await expect(source.getCandles({ pair: btcUsd, granularity: "S10", count: 1 })).rejects.toThrow(/does not provide/);
  });
});
