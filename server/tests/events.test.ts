import { beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "../src/db/database.js";
import { EventRepository } from "../src/db/eventRepository.js";
import { EventService } from "../src/services/eventService.js";
import { EventRegistry } from "../src/events/eventRegistry.js";
import { LocalEventSource } from "../src/events/localEventSource.js";
import type { EventInput } from "../src/types.js";

describe("EventRepository", () => {
  let repository: EventRepository;

  beforeEach(() => {
    repository = new EventRepository(openDatabase(":memory:"));
  });

  it("upserts an event and generates an id when none is given", () => {
    const created = repository.upsertEvent({ pair: "USD/EUR", time: 1000, type: "buy", title: "Opened long" });
    expect(created.id).toBeTruthy();
    expect(created.pair).toBe("USD/EUR");

    const fetched = repository.getEvents("USD/EUR");
    expect(fetched).toHaveLength(1);
    expect(fetched[0]).toEqual(created);
  });

  it("updates an existing event in place when the same id is posted again", () => {
    const first = repository.upsertEvent({ id: "evt-1", pair: "USD/EUR", time: 1000, type: "news", title: "Draft" });
    const updated = repository.upsertEvent({
      id: "evt-1",
      pair: "USD/EUR",
      time: 1000,
      type: "news",
      title: "Final headline",
    });

    expect(updated.id).toBe(first.id);
    const all = repository.getEvents("USD/EUR");
    expect(all).toHaveLength(1);
    expect(all[0].title).toBe("Final headline");
  });

  it("filters by pair and by time range", () => {
    repository.upsertEvent({ pair: "USD/EUR", time: 100, type: "buy", title: "A" });
    repository.upsertEvent({ pair: "USD/EUR", time: 200, type: "sell", title: "B" });
    repository.upsertEvent({ pair: "XAU/USD", time: 150, type: "news", title: "C" });

    expect(repository.getEvents("USD/EUR").map((e) => e.title)).toEqual(["A", "B"]);
    expect(repository.getEvents("USD/EUR", 150, 300).map((e) => e.title)).toEqual(["B"]);
    expect(repository.getEvents("XAU/USD").map((e) => e.title)).toEqual(["C"]);
  });

  it("returns optional fields only when present", () => {
    repository.upsertEvent({ pair: "USD/EUR", time: 100, type: "buy", title: "Minimal" });
    const [event] = repository.getEvents("USD/EUR");
    expect(event.description).toBeUndefined();
    expect(event.value).toBeUndefined();
    expect(event.url).toBeUndefined();
  });

  it("deletes an event and reports whether it existed", () => {
    const created = repository.upsertEvent({ pair: "USD/EUR", time: 100, type: "buy", title: "A" });
    expect(repository.deleteEvent(created.id)).toBe(true);
    expect(repository.deleteEvent(created.id)).toBe(false);
    expect(repository.getEvents("USD/EUR")).toEqual([]);
  });
});

describe("EventService", () => {
  function makeService() {
    const repository = new EventRepository(openDatabase(":memory:"));
    const registry = new EventRegistry();
    registry.register(new LocalEventSource(repository));
    return { service: new EventService(registry, repository), repository };
  }

  it("createEvent persists via the repository and getEvents reads it back sorted by time", async () => {
    const { service } = makeService();
    const input: EventInput = { pair: "USD/EUR", time: 200, type: "sell", title: "Later" };
    service.createEvent({ pair: "USD/EUR", time: 100, type: "buy", title: "Earlier" });
    service.createEvent(input);

    const events = await service.getEvents("USD/EUR");
    expect(events.map((e) => e.title)).toEqual(["Earlier", "Later"]);
  });

  it("deleteEvent removes the event from subsequent reads", async () => {
    const { service } = makeService();
    const created = service.createEvent({ pair: "USD/EUR", time: 100, type: "buy", title: "A" });
    expect(service.deleteEvent(created.id)).toBe(true);
    expect(await service.getEvents("USD/EUR")).toEqual([]);
  });

  it("de-dupes events that appear from more than one registered source", async () => {
    const repository = new EventRepository(openDatabase(":memory:"));
    const registry = new EventRegistry();
    const local = new LocalEventSource(repository);
    registry.register(local);
    registry.register(local); // simulate a second source that happens to surface the same events
    const service = new EventService(registry, repository);

    service.createEvent({ id: "evt-1", pair: "USD/EUR", time: 100, type: "buy", title: "A" });
    const events = await service.getEvents("USD/EUR");
    expect(events).toHaveLength(1);
  });
});
