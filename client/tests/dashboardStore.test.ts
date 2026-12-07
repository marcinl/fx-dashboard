import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../src/api/apiClient";
import { useDashboardStore, FOCUSED_DEFAULT_GRANULARITY } from "../src/store/dashboardStore";
import type { CandlesResponse, ForecastResponse, MarketEvent, PairInfo } from "../src/types";

vi.mock("../src/api/apiClient", () => ({
  fetchPairs: vi.fn(),
  fetchSettings: vi.fn(),
  fetchStatus: vi.fn(),
  fetchCandles: vi.fn(),
  fetchEvents: vi.fn(),
  fetchForecast: vi.fn(),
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
    forecastEnabled: false,
    forecastHorizon: 30,
    forecast: undefined,
    forecastLoading: false,
    forecastError: undefined,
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

  it("ignores a slow candle reply that arrives after a newer indicator choice", async () => {
    vi.mocked(api.fetchCandles).mockImplementation(async (pair) => candlesFor(pair, 1));
    await useDashboardStore.getState().init();

    let resolveSlow: (r: CandlesResponse) => void = () => {};
    vi.mocked(api.fetchCandles)
      .mockImplementationOnce(() => new Promise<CandlesResponse>((resolve) => (resolveSlow = resolve)))
      .mockImplementationOnce(async (pair) => candlesFor(pair, 3));
    useDashboardStore.getState().setIndicatorPlacement("RSI", "pane"); // slow
    useDashboardStore.getState().setIndicatorPlacement("ATR", "pane"); // fast
    await vi.waitFor(() => expect(useDashboardStore.getState().candlesByPair["USD/EUR"].candles[0].close).toBe(3));

    resolveSlow(candlesFor("USD/EUR", 2));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(useDashboardStore.getState().candlesByPair["USD/EUR"].candles[0].close).toBe(3);
    useDashboardStore.setState({
      indicatorPlacements: { ...useDashboardStore.getState().indicatorPlacements, RSI: "off", ATR: "off" },
    });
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

  describe("forecast", () => {
    const okForecast = (pair: string): ForecastResponse => ({
      status: "ok",
      pair,
      granularity: FOCUSED_DEFAULT_GRANULARITY,
      model: "m",
      points: [{ time: 2, median: 1, lower: 0.9, upper: 1.1, innerLower: 0.95, innerUpper: 1.05 }],
    });

    it("does not call the forecast API while disabled", async () => {
      vi.mocked(api.fetchCandles).mockImplementation(async (pair) => candlesFor(pair, 1));
      await useDashboardStore.getState().init();
      useDashboardStore.getState().setFocusedPair("USD/AUD");
      expect(api.fetchForecast).not.toHaveBeenCalled();
    });

    it("fetches when enabled and refetches (clearing the old one) when the pair changes", async () => {
      vi.mocked(api.fetchCandles).mockImplementation(async (pair) => candlesFor(pair, 1));
      vi.mocked(api.fetchForecast).mockImplementation(async (pair) => okForecast(pair));
      await useDashboardStore.getState().init();

      useDashboardStore.getState().setForecastEnabled(true);
      await vi.waitFor(() => expect(useDashboardStore.getState().forecast?.pair).toBe("USD/EUR"));

      useDashboardStore.getState().setFocusedPair("USD/AUD");
      expect(useDashboardStore.getState().forecast).toBeUndefined();
      await vi.waitFor(() => expect(useDashboardStore.getState().forecast?.pair).toBe("USD/AUD"));
      expect(api.fetchForecast).toHaveBeenLastCalledWith("USD/AUD", FOCUSED_DEFAULT_GRANULARITY, 30, expect.any(Array));
    });

    it("refetches with the enabled indicators when one is switched on", async () => {
      vi.mocked(api.fetchCandles).mockImplementation(async (pair) => candlesFor(pair, 1));
      vi.mocked(api.fetchForecast).mockImplementation(async (pair) => okForecast(pair));
      await useDashboardStore.getState().init();
      useDashboardStore.getState().setForecastEnabled(true);
      useDashboardStore.getState().setIndicatorPlacement("RSI", "pane");
      await vi.waitFor(() =>
        expect(vi.mocked(api.fetchForecast).mock.lastCall?.[3]).toContainEqual({ id: "RSI", placement: "pane" }),
      );
      useDashboardStore.getState().setIndicatorPlacement("RSI", "off");
    });

    it("keeps the insufficient_data status so the UI can explain it", async () => {
      vi.mocked(api.fetchCandles).mockImplementation(async (pair) => candlesFor(pair, 1));
      vi.mocked(api.fetchForecast).mockResolvedValue({
        status: "insufficient_data",
        pair: "USD/EUR",
        granularity: FOCUSED_DEFAULT_GRANULARITY,
        have: 12,
        need: 240,
      });
      await useDashboardStore.getState().init();
      useDashboardStore.getState().setForecastEnabled(true);
      await vi.waitFor(() => expect(useDashboardStore.getState().forecast?.status).toBe("insufficient_data"));
    });

    it("surfaces an error and ignores a response that arrives after the view changed", async () => {
      vi.mocked(api.fetchCandles).mockImplementation(async (pair) => candlesFor(pair, 1));
      let resolveSlow: (f: ForecastResponse) => void = () => {};
      vi.mocked(api.fetchForecast).mockImplementationOnce(
        () => new Promise<ForecastResponse>((resolve) => (resolveSlow = resolve)),
      );
      await useDashboardStore.getState().init();

      useDashboardStore.getState().setForecastEnabled(true); // slow EUR request pending
      vi.mocked(api.fetchForecast).mockRejectedValueOnce(new Error("Forecast service is not reachable"));
      useDashboardStore.getState().setFocusedPair("USD/AUD");
      await vi.waitFor(() =>
        expect(useDashboardStore.getState().forecastError).toBe("Forecast service is not reachable"),
      );

      resolveSlow(okForecast("USD/EUR"));
      await Promise.resolve();
      expect(useDashboardStore.getState().forecast).toBeUndefined();
    });
  });
});
