import { create } from "zustand";
import type {
  AppSettings,
  CandlesResponse,
  Granularity,
  IndicatorId,
  IndicatorPlacement,
  MarketEvent,
  PairInfo,
  PriceTick,
  SourceConnectionStatus,
} from "../types";
import * as api from "../api/apiClient";
import { DashboardSocket } from "../api/wsClient";

export const TILE_GRANULARITY: Granularity = "H1";
export const FOCUSED_DEFAULT_GRANULARITY: Granularity = "M15";
export const FOCUSED_CANDLE_COUNT = 300;
export const TILE_CANDLE_COUNT = 120;

export type IndicatorPlacements = Record<IndicatorId, IndicatorPlacement>;

const DEFAULT_INDICATOR_PLACEMENTS: IndicatorPlacements = {
  ROC: "off",
  WILLIAMS_R: "off",
  RSI: "off",
  STDDEV: "off",
};

interface DashboardState {
  pairs: PairInfo[];
  settings: AppSettings | null;
  statusBySource: Record<string, SourceConnectionStatus>;
  focusedPair: string;
  granularity: Granularity;
  indicatorPlacements: IndicatorPlacements;
  candlesByPair: Record<string, CandlesResponse>;
  lastTickByPair: Record<string, PriceTick>;
  /** Only ever populated for the focused pair (see FocusedChart) - tiles don't render markers. */
  eventsByPair: Record<string, MarketEvent[]>;
  loading: boolean;
  loadError: string | undefined;
  socket: DashboardSocket | null;

  init(): Promise<void>;
  setFocusedPair(symbol: string): void;
  setGranularity(g: Granularity): void;
  setIndicatorPlacement(id: IndicatorId, placement: IndicatorPlacement): void;
  refreshFocused(): Promise<void>;
  refreshTile(symbol: string): Promise<void>;
  refreshAllVisible(): Promise<void>;
  manualRefresh(): Promise<void>;
  loadSettings(): Promise<void>;
  saveSettings(patch: Partial<AppSettings>): Promise<void>;
  statusForPair(pair: PairInfo | undefined): SourceConnectionStatus | undefined;
}

export const useDashboardStore = create<DashboardState>((set, get) => ({
  pairs: [],
  settings: null,
  statusBySource: {},
  focusedPair: "USD/EUR",
  granularity: FOCUSED_DEFAULT_GRANULARITY,
  indicatorPlacements: DEFAULT_INDICATOR_PLACEMENTS,
  candlesByPair: {},
  lastTickByPair: {},
  eventsByPair: {},
  loading: true,
  loadError: undefined,
  socket: null,

  async init() {
    try {
      const [pairs, settings, statuses] = await Promise.all([
        api.fetchPairs(),
        api.fetchSettings(),
        api.fetchStatus(),
      ]);
      const statusBySource: Record<string, SourceConnectionStatus> = {};
      for (const s of statuses) statusBySource[s.sourceId] = s;

      set({
        pairs,
        settings,
        statusBySource,
        focusedPair: settings.enabledPairs.includes(settings.focusedPair)
          ? settings.focusedPair
          : settings.enabledPairs[0] ?? "USD/EUR",
        loading: false,
      });

      const socket = new DashboardSocket();
      socket.onTick((tick) => {
        set((state) => ({ lastTickByPair: { ...state.lastTickByPair, [tick.symbol]: tick } }));
      });
      socket.onStatus((status) => {
        set((state) => ({ statusBySource: { ...state.statusBySource, [status.sourceId]: status } }));
      });
      socket.connect();
      set({ socket });

      await get().refreshAllVisible();
    } catch (err) {
      set({ loading: false, loadError: (err as Error).message });
    }
  },

  setFocusedPair(symbol) {
    set({ focusedPair: symbol });
    void get().refreshFocused();
  },

  setGranularity(g) {
    set({ granularity: g });
    void get().refreshFocused();
  },

  setIndicatorPlacement(id, placement) {
    set((state) => ({ indicatorPlacements: { ...state.indicatorPlacements, [id]: placement } }));
    void get().refreshFocused();
  },

  async refreshFocused() {
    const { focusedPair, granularity, indicatorPlacements } = get();
    try {
      const data = await api.fetchCandles(
        focusedPair,
        granularity,
        FOCUSED_CANDLE_COUNT,
        (Object.entries(indicatorPlacements) as Array<[IndicatorId, IndicatorPlacement]>).map(
          ([id, placement]) => ({ id, placement }),
        ),
      );
      set((state) => ({ candlesByPair: { ...state.candlesByPair, [focusedPair]: data } }));
    } catch {
      // status banner is driven by /api/status + WS; nothing else to do here
    }

    try {
      const events = await api.fetchEvents(focusedPair);
      set((state) => ({ eventsByPair: { ...state.eventsByPair, [focusedPair]: events } }));
    } catch {
      // non-critical: chart just renders without markers
    }
  },

  async refreshTile(symbol) {
    if (symbol === get().focusedPair) return get().refreshFocused();
    try {
      const data = await api.fetchCandles(symbol, TILE_GRANULARITY, TILE_CANDLE_COUNT, []);
      set((state) => ({ candlesByPair: { ...state.candlesByPair, [symbol]: data } }));
    } catch {
      // ignore, tile will show its own stale-data/error state from status
    }
  },

  async refreshAllVisible() {
    const { settings, focusedPair } = get();
    if (!settings) return;
    await Promise.allSettled(
      settings.enabledPairs.map((symbol) => (symbol === focusedPair ? get().refreshFocused() : get().refreshTile(symbol))),
    );
  },

  async manualRefresh() {
    const { focusedPair } = get();
    try {
      const { ticks } = await api.refreshPair(focusedPair);
      if (ticks.length > 0) {
        set((state) => ({ lastTickByPair: { ...state.lastTickByPair, [focusedPair]: ticks[0] } }));
      }
    } catch {
      // fall through to refetch regardless; status banner reflects the failure
    }
    await get().refreshFocused();
  },

  async loadSettings() {
    set({ settings: await api.fetchSettings() });
  },

  async saveSettings(patch) {
    const updated = await api.updateSettings(patch);
    set({ settings: updated });
    await get().refreshAllVisible();
  },

  statusForPair(pair) {
    if (!pair) return undefined;
    return get().statusBySource[pair.sourceId];
  },
}));
