import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { openDatabase } from "../src/db/database.js";
import { CandleRepository } from "../src/db/candleRepository.js";
import { EventRepository } from "../src/db/eventRepository.js";
import { CandleService } from "../src/services/candleService.js";
import { EventService } from "../src/services/eventService.js";
import { ForecastService } from "../src/services/forecastService.js";
import { EventRegistry } from "../src/events/eventRegistry.js";
import { LocalEventSource } from "../src/events/localEventSource.js";
import { ConnectionStatusTracker } from "../src/services/connectionStatus.js";
import type { DataSource } from "../src/sources/DataSource.js";
import type { SourceRegistry } from "../src/sources/registry.js";
import type { ConfigStore } from "../src/config/configStore.js";
import type { AppSettings, Candle } from "../src/types.js";
import { DEFAULT_EVENT_STYLES } from "../src/config/defaults.js";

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

function fakeConfigStore(initial: AppSettings): ConfigStore {
  let settings = initial;
  return {
    getSettings: () => settings,
    getSourceCredentials: (id: string) => settings.sources[id] ?? {},
    updateSettings: (patch: Partial<AppSettings>) => {
      settings = { ...settings, ...patch, sources: { ...settings.sources, ...(patch.sources ?? {}) } };
      return settings;
    },
  } as unknown as ConfigStore;
}

const baseSettings: AppSettings = {
  refreshIntervalSeconds: 10,
  enabledPairs: ["USD/EUR"],
  focusedPair: "USD/EUR",
  sources: { oanda: { apiKey: "key", accountId: "acc", environment: "demo" } },
  eventStyles: DEFAULT_EVENT_STYLES,
};

describe("API routes", () => {
  let app: ReturnType<typeof createApp>;
  let candles: Candle[];

  beforeEach(() => {
    candles = [
      { time: 100, open: 1, high: 1.1, low: 0.9, close: 1.05, volume: 1 },
      { time: 200, open: 1.05, high: 1.2, low: 1.0, close: 1.15, volume: 2 },
    ];
    const oanda: DataSource = {
      id: "oanda",
      label: "OANDA",
      supportsHistoricalCandles: true,
      configure: () => {},
      getCandles: async () => candles,
      getLatestPrice: async () => ({ bid: 1.14, ask: 1.16, time: 200 }),
      testConnection: async () => ({ ok: true }),
    };

    const db = openDatabase(":memory:");
    const repository = new CandleRepository(db);
    const status = new ConnectionStatusTracker();
    const candleService = new CandleService(fakeRegistry({ oanda }), repository, status);
    const configStore = fakeConfigStore(structuredClone(baseSettings));

    const eventRepository = new EventRepository(db);
    const eventRegistry = new EventRegistry();
    eventRegistry.register(new LocalEventSource(eventRepository));
    const eventService = new EventService(eventRegistry, eventRepository);

    app = createApp({
      configStore,
      sourceRegistry: fakeRegistry({ oanda }),
      candleService,
      status,
      eventService,
      forecastService: new ForecastService(candleService, {
        forecast: async () => {
          throw new Error("not used in api tests");
        },
      }),
      getScheduler: () => undefined,
      serveClient: false,
    });
  });

  it("GET /api/pairs lists all supported pairs", async () => {
    const res = await request(app).get("/api/pairs");
    expect(res.status).toBe(200);
    const symbols = res.body.map((p: { symbol: string }) => p.symbol);
    expect(symbols).toEqual(
      expect.arrayContaining(["USD/EUR", "USD/AUD", "EUR/AUD", "XAU/USD", "BTC/USD", "ETH/USD", "JPY/AUD"]),
    );
  });

  it("GET /api/candles returns candles and requested indicators for a known pair", async () => {
    const res = await request(app).get("/api/candles").query({ pair: "USD/EUR", granularity: "M5", count: 2 });
    expect(res.status).toBe(200);
    expect(res.body.candles).toEqual(candles);
    expect(res.body.indicators).toEqual([]);
  });

  it("GET /api/candles loads warm-up history for indicators but returns only the requested candles", async () => {
    const all = Array.from({ length: 400 }, (_, i) => ({ time: i, open: 1, high: 1.1, low: 0.9, close: 1 + i * 0.001, volume: 1 }));
    candles.splice(0, candles.length, ...all);
    const res = await request(app)
      .get("/api/candles")
      .query({ pair: "USD/EUR", granularity: "M5", count: 50, indicators: "EMA:overlay" });
    expect(res.status).toBe(200);
    expect(res.body.candles).toHaveLength(50);
    // EMA 200 is already warmed up at the left edge of the displayed range.
    expect(res.body.indicators[0].lines[2].points).toHaveLength(50);
    expect(res.body.indicators[0].lines[2].points[0].time).toBe(res.body.candles[0].time);
  });

  it("GET /api/candles rejects an unknown granularity", async () => {
    const res = await request(app).get("/api/candles").query({ pair: "USD/EUR", granularity: "Q1" });
    expect(res.status).toBe(400);
  });

  it("GET /api/candles returns 404 for an unknown pair", async () => {
    const res = await request(app).get("/api/candles").query({ pair: "ZZZ/YYY", granularity: "M5" });
    expect(res.status).toBe(404);
  });

  it("GET then PUT /api/settings round-trips settings changes", async () => {
    const before = await request(app).get("/api/settings");
    expect(before.body.refreshIntervalSeconds).toBe(10);

    const after = await request(app).put("/api/settings").send({ refreshIntervalSeconds: 30 });
    expect(after.status).toBe(200);
    expect(after.body.refreshIntervalSeconds).toBe(30);

    const confirm = await request(app).get("/api/settings");
    expect(confirm.body.refreshIntervalSeconds).toBe(30);
  });

  it("POST /api/refresh triggers a live price fetch and reports it", async () => {
    const res = await request(app).post("/api/refresh").query({ pair: "USD/EUR" });
    expect(res.status).toBe(200);
    expect(res.body.ticks).toEqual([{ symbol: "USD/EUR", price: 1.15, bid: 1.14, ask: 1.16, time: 200 }]);
  });

  it("GET /api/status reflects the outcome of prior fetches", async () => {
    await request(app).get("/api/candles").query({ pair: "USD/EUR", granularity: "M5" });
    const res = await request(app).get("/api/status");
    expect(res.body).toEqual(expect.arrayContaining([expect.objectContaining({ sourceId: "oanda", ok: true })]));
  });

  it("POST /api/events creates an event and GET /api/events returns it for that pair", async () => {
    const created = await request(app)
      .post("/api/events")
      .send({ pair: "USD/EUR", time: 100, type: "buy", title: "Opened long", value: 1.05 });
    expect(created.status).toBe(201);
    expect(created.body.id).toBeTruthy();
    expect(created.body).toMatchObject({ pair: "USD/EUR", time: 100, type: "buy", title: "Opened long", value: 1.05 });

    const listed = await request(app).get("/api/events").query({ pair: "USD/EUR" });
    expect(listed.status).toBe(200);
    expect(listed.body).toHaveLength(1);
    expect(listed.body[0].id).toBe(created.body.id);

    const otherPair = await request(app).get("/api/events").query({ pair: "XAU/USD" });
    expect(otherPair.body).toEqual([]);
  });

  it("POST /api/events rejects a body missing required fields", async () => {
    const res = await request(app).post("/api/events").send({ pair: "USD/EUR", type: "buy", title: "Missing time" });
    expect(res.status).toBe(400);
  });

  it("GET /api/events requires a pair query parameter", async () => {
    const res = await request(app).get("/api/events");
    expect(res.status).toBe(400);
  });

  it("DELETE /api/events/:id removes the event, and 404s on a second delete", async () => {
    const created = await request(app)
      .post("/api/events")
      .send({ pair: "USD/EUR", time: 100, type: "news", title: "To be deleted" });

    const deleted = await request(app).delete(`/api/events/${created.body.id}`);
    expect(deleted.status).toBe(204);

    const again = await request(app).delete(`/api/events/${created.body.id}`);
    expect(again.status).toBe(404);

    const listed = await request(app).get("/api/events").query({ pair: "USD/EUR" });
    expect(listed.body).toEqual([]);
  });
});
