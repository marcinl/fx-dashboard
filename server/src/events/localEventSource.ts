import type { EventRepository } from "../db/eventRepository.js";
import type { MarketEvent } from "../types.js";
import type { EventQuery, EventSource } from "./EventSource.js";

/** The "local SQL database" event source - always registered, always writable. */
export class LocalEventSource implements EventSource {
  readonly id = "local";

  constructor(private repository: EventRepository) {}

  async getEvents(query: EventQuery): Promise<MarketEvent[]> {
    return this.repository.getEvents(query.pair, query.from, query.to);
  }
}
