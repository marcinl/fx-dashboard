import { describe, expect, it } from "vitest";
import { buildEventMarkers } from "../src/charts/eventMarkers";
import type { Candle, EventTypeStyle, MarketEvent } from "../src/types";

const styles: Record<string, EventTypeStyle> = {
  buy: { label: "Buy", shape: "arrow", color: "#22c55e" },
  sell: { label: "Sell", shape: "arrow", color: "#ef4444" },
  news: { label: "News", shape: "circle", color: "#3b82f6" },
  default: { label: "Event", shape: "circle", color: "#94a3b8" },
};

function candle(time: number): Candle {
  return { time, open: 1, high: 1, low: 1, close: 1 };
}

function event(id: string, time: number, type: string): MarketEvent {
  return { id, pair: "USD/EUR", time, type, title: id };
}

describe("buildEventMarkers", () => {
  it("produces one marker per event when each lands on a distinct candle", () => {
    const candles = [candle(0), candle(900), candle(1800)];
    const events = [event("a", 0, "buy"), event("b", 900, "sell")];
    const { markers, eventsAtTime } = buildEventMarkers(events, candles, "M15", styles);

    expect(markers).toHaveLength(2);
    expect(markers.every((m) => m.text === undefined)).toBe(true);
    expect(eventsAtTime.get(0)).toEqual([events[0]]);
    expect(eventsAtTime.get(900)).toEqual([events[1]]);
  });

  it("groups multiple events on the same candle into a single marker with a count badge", () => {
    const candles = [candle(900)];
    const events = [event("a", 900, "buy"), event("b", 900, "sell"), event("c", 900, "news")];
    const { markers, eventsAtTime } = buildEventMarkers(events, candles, "M15", styles);

    expect(markers).toHaveLength(1);
    expect(markers[0].time).toBe(900);
    expect(markers[0].text).toBe("3");
    expect(eventsAtTime.get(900)).toHaveLength(3);
  });

  it("snaps event timestamps to the start of their candle bucket, not just an exact match", () => {
    const candles = [candle(900)];
    // 950s falls inside the [900, 1800) M15 bucket, not exactly on the candle time.
    const events = [event("a", 950, "buy")];
    const { markers, eventsAtTime } = buildEventMarkers(events, candles, "M15", styles);

    expect(markers).toHaveLength(1);
    expect(markers[0].time).toBe(900);
    expect(eventsAtTime.get(900)).toEqual(events);
  });

  it("drops events whose bucket isn't in the currently loaded candles", () => {
    const candles = [candle(900)];
    const events = [event("a", 999999, "buy")];
    const { markers, eventsAtTime } = buildEventMarkers(events, candles, "M15", styles);

    expect(markers).toHaveLength(0);
    expect(eventsAtTime.size).toBe(0);
  });

  it("falls back to the default style, then a hardcoded fallback, for an unrecognized type", () => {
    const candles = [candle(0), candle(900)];
    const withDefault = buildEventMarkers([event("a", 0, "unknown-type")], candles, "M15", styles);
    expect(withDefault.markers[0].color).toBe(styles.default.color);

    const withoutDefault = buildEventMarkers([event("b", 900, "unknown-type")], candles, "M15", {});
    expect(withoutDefault.markers[0].color).toBe("#94a3b8");
  });

  it("re-updating an event by id (upsert) replaces its content rather than adding a duplicate marker", () => {
    // Simulates what the server does: same id posted twice with different title.
    const candles = [candle(900)];
    const original = [event("a", 900, "buy")];
    const updated = [{ ...original[0], title: "Updated title" }];

    const before = buildEventMarkers(original, candles, "M15", styles);
    const after = buildEventMarkers(updated, candles, "M15", styles);

    expect(before.markers).toHaveLength(1);
    expect(after.markers).toHaveLength(1);
    expect(after.eventsAtTime.get(900)?.[0].title).toBe("Updated title");
  });
});
