import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../src/api/apiClient";
import { useDashboardStore, FOCUSED_DEFAULT_GRANULARITY } from "../src/store/dashboardStore";
import type { CandlesResponse, MarketEvent, PairInfo } from "../src/types";

vi.mock("../src/api/apiClient", () => ({
  fetchPairs: vi.fn(),
  fetchSettings: vi.fn(),
  fetchStatus: vi.fn(),
  fetchCandles: vi.fn(),
  fetchEvents: vi.fn(),
  updateSettings: vi.fn(),
  refreshPair: vi.fn(),
}));

vi.mock("../src/api/wsClient", () => ({
  DashboardSocket: vi.fn().mockImplementation(function DashboardSocket() {
    return {
      connect: vi.fn(),
      onTick: vi.fn(() => () => {}),
      onStatus: vi.fn(() => () => {}),
      close: vi.fn(),
    };
  }),
}));

const pairs: PairInfo[] = [
  { symbol: "USD/EUR", base: "USD", quote: "EUR", assetClass: "forex", sourceId: "oanda" },
  { symbol: "USD/AUD", base: "USD", quote: "AUD", assetClass: "forex", sourceId: "oanda" },
];

function candlesFor(pair: string, closeValue: number): CandlesResponse {
  return {
    pair,
    granularity: FOCUSED_DEFAULT_GRANULARITY,
    candles: [{ time: 1, open: closeValue, high: closeValue, low: closeValue, close: closeValue }],
    indicators: [],
  };
}

function resetStore() {
  useDashboardStore.setState({
    pairs: [],
    settings: null,
    statusBySource: {},
    focusedPair: "USD/EUR",
    granularity: FOCUSED_DEFAULT_GRANULARITY,
    candlesByPair: {},
    lastTickByPair: {},
    eventsByPair: {},
    loading: true,
    loadError: undefined,
    socket: null,
  });
}

describe("dashboardStore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetStore();

    vi.mocked(api.fetchPairs).mockResolvedValue(pairs);
    vi.mocked(api.fetchSettings).mockResolvedValue({
      refreshIntervalSeconds: 10,
      enabledPairs: ["USD/EUR", "USD/AUD"],
      focusedPair: "USD/EUR",
      sources: {},
      eventStyles: {},
    });
    vi.mocked(api.fetchStatus).mockResolvedValue([]);
    vi.mocked(api.fetchEvents).mockResolvedValue([]);
  });

  it("loads pairs/settings on init and fetches candles for every enabled pair", async () => {
    vi.mocked(api.fetchCandles).mockImplementation(async (pair) => candlesFor(pair, pair === "USD/EUR" ? 1.1 : 1.5));

    await useDashboardStore.getState().init();

    const state = useDashboardStore.getState();
    expect(state.pairs).toEqual(pairs);
    expect(state.focusedPair).toBe("USD/EUR");
    expect(state.candlesByPair["USD/EUR"].candles[0].close).toBe(1.1);
    expect(state.candlesByPair["USD/AUD"].candles[0].close).toBe(1.5);
  });

  it("fetches fresh data for the newly focused pair when the user switches currency pairs", async () => {
    let callCount = 0;
    vi.mocked(api.fetchCandles).mockImplementation(async (pair) => {
      callCount += 1;
      // Distinguish "old" vs "new" data by a monotonically increasing close price.
      return candlesFor(pair, callCount);
    });

    await useDashboardStore.getState().init();
    expect(useDashboardStore.getState().focusedPair).toBe("USD/EUR");
    const initialAudData = useDashboardStore.getState().candlesByPair["USD/AUD"];

    vi.mocked(api.fetchCandles).mockClear();
    useDashboardStore.getState().setFocusedPair("USD/AUD");
    // setFocusedPair updates state synchronously, then kicks off an async refetch.
    expect(useDashboardStore.getState().focusedPair).toBe("USD/AUD");

    await vi.waitFor(() => {
      expect(api.fetchCandles).toHaveBeenCalledWith(
        "USD/AUD",
        FOCUSED_DEFAULT_GRANULARITY,
        expect.any(Number),
        expect.any(Array),
      );
    });

    const updatedAudData = useDashboardStore.getState().candlesByPair["USD/AUD"];
    expect(updatedAudData.candles[0].close).not.toBe(initialAudData.candles[0].close);
  });

  it("does not mix up data between pairs after switching focus twice", async () => {
    vi.mocked(api.fetchCandles).mockImplementation(async (pair, granularity, count) =>
      candlesFor(pair, pair === "USD/EUR" ? 1.11 : 1.55),
    );

    await useDashboardStore.getState().init();
    useDashboardStore.getState().setFocusedPair("USD/AUD");
    await vi.waitFor(() => {
      expect(useDashboardStore.getState().candlesByPair["USD/AUD"].pair).toBe("USD/AUD");
    });
    useDashboardStore.getState().setFocusedPair("USD/EUR");
    await vi.waitFor(() => {
      expect(useDashboardStore.getState().focusedPair).toBe("USD/EUR");
    });

    const state = useDashboardStore.getState();
    expect(state.candlesByPair["USD/EUR"].candles[0].close).toBe(1.11);
    expect(state.candlesByPair["USD/AUD"].candles[0].close).toBe(1.55);
  });

  it("fetches events for the focused pair only, keyed by pair", async () => {
    vi.mocked(api.fetchCandles).mockImplementation(async (pair) => candlesFor(pair, 1));
    const eurEvent: MarketEvent = { id: "1", pair: "USD/EUR", time: 1, type: "buy", title: "EUR event" };
    const audEvent: MarketEvent = { id: "2", pair: "USD/AUD", time: 1, type: "sell", title: "AUD event" };
    vi.mocked(api.fetchEvents).mockImplementation(async (pair) => (pair === "USD/EUR" ? [eurEvent] : [audEvent]));

    await useDashboardStore.getState().init();
    expect(useDashboardStore.getState().eventsByPair["USD/EUR"]).toEqual([eurEvent]);

    useDashboardStore.getState().setFocusedPair("USD/AUD");
    await vi.waitFor(() => {
      expect(useDashboardStore.getState().eventsByPair["USD/AUD"]).toEqual([audEvent]);
    });
  });
});
