import type { MarketEvent } from "../types.js";

export interface EventQuery {
  pair: string;
  from?: number;
  to?: number;
}

/**
 * Read-only contract for a provider of MarketEvents, mirroring
 * sources/DataSource.ts for prices. The bundled implementation
 * (LocalEventSource) reads from the local SQLite database; a future remote
 * feed (a news calendar API, a broker's trade blotter, etc.) plugs in by
 * implementing this interface and registering it in eventRegistry.ts -
 * nothing else needs to change. Writes (ingesting new events) always go
 * through EventService straight to local storage, since only the local
 * source is writable from this app's perspective.
 */
export interface EventSource {
  readonly id: string;
  getEvents(query: EventQuery): Promise<MarketEvent[]>;
}
