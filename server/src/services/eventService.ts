import type { EventRepository } from "../db/eventRepository.js";
import type { EventRegistry } from "../events/eventRegistry.js";
import type { EventInput, MarketEvent } from "../types.js";

/**
 * Orchestrates event reads across every registered EventSource (today just
 * the local database, potentially remote feeds later) and routes writes
 * straight to local storage.
 */
export class EventService {
  constructor(
    private registry: EventRegistry,
    private repository: EventRepository,
  ) {}

  async getEvents(pair: string, from?: number, to?: number): Promise<MarketEvent[]> {
    const results = await Promise.allSettled(
      this.registry.all().map((source) => source.getEvents({ pair, from, to })),
    );
    const events = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));

    // De-dupe by id (in case the same event were ever reachable from more
    // than one source) and keep chronological order for the chart.
    const byId = new Map(events.map((e) => [e.id, e]));
    return Array.from(byId.values()).sort((a, b) => a.time - b.time);
  }

  createEvent(input: EventInput): MarketEvent {
    return this.repository.upsertEvent(input);
  }

  deleteEvent(id: string): boolean {
    return this.repository.deleteEvent(id);
  }
}
