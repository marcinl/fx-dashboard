import type { AppSettings, EventTypeStyle, PairDefinition } from "../types.js";
import { loadSeedCredentials } from "./credentials.js";

const seedCredentials = loadSeedCredentials();

/**
 * Default marker appearance per event type. "default" is the fallback used
 * for any event `type` the user hasn't configured a style for, so a new/
 * unrecognized type still renders instead of being silently dropped. All of
 * this is editable from Settings - these are just the out-of-the-box values.
 */
export const DEFAULT_EVENT_STYLES: Record<string, EventTypeStyle> = {
  buy: { label: "Buy", shape: "arrow", color: "#22c55e" },
  sell: { label: "Sell", shape: "arrow", color: "#ef4444" },
  news: { label: "News", shape: "circle", color: "#3b82f6" },
  earnings: { label: "Earnings", shape: "rectangle", color: "#f59e0b" },
  default: { label: "Event", shape: "circle", color: "#94a3b8" },
};

/**
 * Default source assignment per pair. OANDA covers forex + XAU/USD directly.
 * Metals-API is registered as a secondary source (used for cross-checking
 * XAU/USD and as the landing spot for future metal pairs). CoinMarketCap only
 * exposes latest quotes on free keys, so crypto pairs build their own candle
 * history locally from polled ticks (see db/candleRepository.ts).
 *
 * OANDA instrument codes are fixed by market convention (e.g. AUD_JPY, not
 * JPY_AUD) so some pairs must be inverted to match the requested display
 * symbol.
 */
export const PAIR_DEFINITIONS: PairDefinition[] = [
  {
    symbol: "USD/EUR",
    base: "USD",
    quote: "EUR",
    assetClass: "forex",
    sourceId: "oanda",
    sourceSymbol: "EUR_USD",
    invert: true,
  },
  {
    symbol: "USD/AUD",
    base: "USD",
    quote: "AUD",
    assetClass: "forex",
    sourceId: "oanda",
    sourceSymbol: "AUD_USD",
    invert: true,
  },
  {
    symbol: "EUR/AUD",
    base: "EUR",
    quote: "AUD",
    assetClass: "forex",
    sourceId: "oanda",
    sourceSymbol: "EUR_AUD",
    invert: false,
  },
  {
    symbol: "XAU/USD",
    base: "XAU",
    quote: "USD",
    assetClass: "metal",
    sourceId: "oanda",
    sourceSymbol: "XAU_USD",
    invert: false,
  },
  {
    symbol: "BTC/USD",
    base: "BTC",
    quote: "USD",
    assetClass: "crypto",
    sourceId: "coinmarketcap",
    sourceSymbol: "BTC",
    invert: false,
  },
  {
    symbol: "ETH/USD",
    base: "ETH",
    quote: "USD",
    assetClass: "crypto",
    sourceId: "coinmarketcap",
    sourceSymbol: "ETH",
    invert: false,
  },
  {
    symbol: "JPY/AUD",
    base: "JPY",
    quote: "AUD",
    assetClass: "forex",
    sourceId: "oanda",
    sourceSymbol: "AUD_JPY",
    invert: true,
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  refreshIntervalSeconds: 10,
  enabledPairs: PAIR_DEFINITIONS.map((p) => p.symbol),
  focusedPair: "USD/EUR",
  sources: {
    oanda: {
      apiKey: seedCredentials.oanda?.apiKey ?? "",
      accountId: seedCredentials.oanda?.accountId ?? "",
      environment: seedCredentials.oanda?.environment ?? "demo",
    },
    "metals-api": {
      apiKey: seedCredentials["metals-api"]?.apiKey ?? "",
    },
    coinmarketcap: {
      apiKey: seedCredentials.coinmarketcap?.apiKey ?? "",
    },
  },
  eventStyles: DEFAULT_EVENT_STYLES,
};

export function findPairDefinition(symbol: string): PairDefinition | undefined {
  return PAIR_DEFINITIONS.find((p) => p.symbol === symbol);
}
