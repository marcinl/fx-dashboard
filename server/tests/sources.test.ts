import { afterEach, describe, expect, it, vi } from "vitest";
import { OandaSource } from "../src/sources/oanda.js";
import { MetalsApiSource } from "../src/sources/metalsApi.js";
import { CoinMarketCapSource } from "../src/sources/coinMarketCap.js";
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

  it("parses the v2 quotes/latest response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          status: { error_code: 0, error_message: null },
          data: { BTC: [{ quote: { USD: { price: 65000.5, last_updated: "2024-01-01T00:00:00.000Z" } } }] },
        }),
      ),
    );
    const source = new CoinMarketCapSource();
    source.configure({ apiKey: "key" });
    const { bid, ask } = await source.getLatestPrice(btcUsd);
    expect(bid).toBe(65000.5);
    expect(ask).toBe(65000.5);
  });

  it("does not support historical candles", async () => {
    const source = new CoinMarketCapSource();
    expect(source.supportsHistoricalCandles).toBe(false);
    await expect(source.getCandles({ pair: btcUsd, granularity: "M5", count: 1 })).rejects.toThrow();
  });
});
