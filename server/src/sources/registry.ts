import type { ConfigStore } from "../config/configStore.js";
import type { DataSource } from "./DataSource.js";
import { OandaSource } from "./oanda.js";
import { MetalsApiSource } from "./metalsApi.js";
import { CoinMarketCapSource } from "./coinMarketCap.js";
import { BitstampSource } from "./bitstamp.js";

/**
 * Central place a new data source gets wired in: instantiate it here (or via
 * an injected factory) and it becomes available to candleService by id.
 * Adding a brand-new provider in the future only requires implementing
 * DataSource and adding one line to `factories` below - no other module
 * needs to change.
 */
const factories: Record<string, () => DataSource> = {
  oanda: () => new OandaSource(),
  "metals-api": () => new MetalsApiSource(),
  coinmarketcap: () => new CoinMarketCapSource(),
  bitstamp: () => new BitstampSource(),
};

export class SourceRegistry {
  private sources = new Map<string, DataSource>();

  constructor(private configStore: ConfigStore) {
    for (const [id, factory] of Object.entries(factories)) {
      const source = factory();
      source.configure(configStore.getSourceCredentials(id));
      this.sources.set(id, source);
    }
  }

  get(id: string): DataSource {
    const source = this.sources.get(id);
    if (!source) {
      throw new Error(`Unknown data source: ${id}`);
    }
    return source;
  }

  all(): DataSource[] {
    return Array.from(this.sources.values());
  }

  /** Re-applies credentials from the config store, e.g. after a Settings update. */
  reconfigure(): void {
    for (const source of this.sources.values()) {
      source.configure(this.configStore.getSourceCredentials(source.id));
    }
  }
}
