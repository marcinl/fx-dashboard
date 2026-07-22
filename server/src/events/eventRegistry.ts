import type { EventSource } from "./EventSource.js";

/**
 * Analogous to sources/registry.ts: a future remote event feed (a news
 * calendar API, etc.) registers itself here alongside LocalEventSource, and
 * EventService queries every registered source and merges the results.
 */
export class EventRegistry {
  private sources: EventSource[] = [];

  register(source: EventSource): void {
    this.sources.push(source);
  }

  all(): EventSource[] {
    return this.sources;
  }
}
