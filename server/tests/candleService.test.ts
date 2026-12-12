import { beforeEach, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { openDatabase } from "../src/db/database.js";
import { CandleRepository } from "../src/db/candleRepository.js";
import { CandleService, UnknownPairError } from "../src/services/candleService.js";
import { ConnectionStatusTracker } from "../src/services/connectionStatus.js";
import type { DataSource } from "../src/sources/DataSource.js";
import type { SourceRegistry } from "../src/sources/registry.js";
import type { Candle } from "../src/types.js";

function fakeRegistry(sources: Record<string, DataSource>): SourceRegistry {
  return {
    get: (id: string) => {
      const source = sources[id];
      if (!source) throw new Error(`Unknown data source: ${id}`);
      return source;
    },
    all: () => Object.values(sources),
    reconfigure: () => {},
  } as unknown as SourceRegistry;
}

function makeOandaLikeSource(overrides: Partial<DataSource> = {}): DataSource {
  return {
    id: "oanda",
    label: "OANDA",
    supportsHistoricalCandles: true,
    configure: () => {},
    getCandles: async () => [],
    getLatestPrice: async () => ({ bid: 1.23, ask: 1.23, time: 1000 }),
    testConnection: async () => ({ ok: true }),
    ...overrides,
  };
}

function makeCryptoLikeSource(overrides: Partial<DataSource> = {}): DataSource {
  return {
    id: "coinmarketcap",
    label: "CoinMarketCap",
    supportsHistoricalCandles: false,
    configure: () => {},
    getCandles: async () => {
      throw new Error("no historical candles");
    },
    getLatestPrice: async () => ({ bid: 65000, ask: 65000, time: 1000 }),
    testConnection: async () => ({ ok: true }),
    ...overrides,
  };
}

describe("CandleService", () => {
  let db: DatabaseSync;
  let repository: CandleRepository;
  let status: ConnectionStatusTracker;

  beforeEach(() => {
    db = openDatabase(":memory:");
    repository = new CandleRepository(db);
    status = new ConnectionStatusTracker();
  });

  it("throws UnknownPairError for a symbol that isn't configured", async () => {
    const service = new CandleService(fakeRegistry({}), repository, status);
    await expect(service.getCandles("XYZ/ABC", "M5", 10)).rejects.toBeInstanceOf(UnknownPairError);
  });

  it("fetches from the source and caches candles for sources with historical support", async () => {
    const candles: Candle[] = [{ time: 100, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 }];
    const oanda = makeOandaLikeSource({ getCandles: async () => candles });
    const service = new CandleService(fakeRegistry({ oanda }), repository, status);

    const result = await service.getCandles("USD/EUR", "M5", 10);
    expect(result).toEqual(candles);

    // Cached copy should now be readable directly from the repository too.
    expect(repository.getCandles("USD/EUR", "M5", 10)).toEqual(candles);
    expect(status.get("oanda")?.ok).toBe(true);
  });

  it("falls back to the cache when the live source call fails", async () => {
    const candles: Candle[] = [{ time: 100, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 }];
    repository.upsertCandles("USD/EUR", "M5", candles);

    const failingOanda = makeOandaLikeSource({
      getCandles: async () => {
        throw new Error("network down");
      },
    });
    const service = new CandleService(fakeRegistry({ oanda: failingOanda }), repository, status);

    const result = await service.getCandles("USD/EUR", "M5", 10);
    expect(result).toEqual(candles);
    expect(status.get("oanda")?.ok).toBe(false);
    expect(status.get("oanda")?.message).toMatch(/network down/);
  });

  it("rethrows when the source fails and there is no cached data", async () => {
    const failingOanda = makeOandaLikeSource({
      getCandles: async () => {
        throw new Error("network down");
      },
    });
    const service = new CandleService(fakeRegistry({ oanda: failingOanda }), repository, status);
    await expect(service.getCandles("USD/EUR", "M5", 10)).rejects.toThrow(/network down/);
  });

  it("serves candles purely from the local aggregate cache for sources without historical candles", async () => {
    const crypto = makeCryptoLikeSource();
    const service = new CandleService(fakeRegistry({ bitstamp: crypto }), repository, status);

    // No ticks yet -> empty.
    expect(await service.getCandles("BTC/USD", "M5", 10)).toEqual([]);

    await service.refreshPair("BTC/USD");
    const afterOneTick = await service.getCandles("BTC/USD", "M5", 10);
    expect(afterOneTick).toHaveLength(1);
    expect(afterOneTick[0].close).toBe(65000);
  });

  it("builds only the unsupported granularities from ticks for a historical source", async () => {
    const live: Candle[] = [{ time: 600, open: 1, high: 2, low: 0.5, close: 1.5 }];
    const bitstamp = makeCryptoLikeSource({
      id: "bitstamp",
      supportsHistoricalCandles: true,
      tickBuiltGranularities: ["S10"],
      getCandles: async () => live,
    });
    const service = new CandleService(fakeRegistry({ bitstamp }), repository, status);

    await service.refreshPair("BTC/USD");

    expect((await service.getCandles("BTC/USD", "S10", 10)).map((c) => c.close)).toEqual([65000]);
    expect(repository.getCandles("BTC/USD", "M5", 10)).toEqual([]); // ticks do not pollute native sizes
    expect(await service.getCandles("BTC/USD", "M5", 10)).toEqual(live);
  });

  it("reports connection status when refreshPair succeeds and fails", async () => {
    let shouldFail = false;
    const oanda = makeOandaLikeSource({
      getLatestPrice: async () => {
        if (shouldFail) throw new Error("timeout");
        return { bid: 1.1, ask: 1.1, time: 1 };
      },
    });
    const service = new CandleService(fakeRegistry({ oanda }), repository, status);

    await service.refreshPair("USD/EUR");
    expect(status.get("oanda")?.ok).toBe(true);

    shouldFail = true;
    await expect(service.refreshPair("USD/EUR")).rejects.toThrow(/timeout/);
    expect(status.get("oanda")?.ok).toBe(false);
  });
});
