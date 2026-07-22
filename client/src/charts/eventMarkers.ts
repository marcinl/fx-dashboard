import type { SeriesMarker, SeriesMarkerPosition, SeriesMarkerShape, UTCTimestamp } from "lightweight-charts";
import type { Candle, EventTypeStyle, Granularity, MarketEvent } from "../types";
import { GRANULARITY_SECONDS } from "../types";

export const FALLBACK_EVENT_STYLE: EventTypeStyle = { label: "Event", shape: "circle", color: "#94a3b8" };

export function markerVisual(style: EventTypeStyle): { shape: SeriesMarkerShape; position: SeriesMarkerPosition } {
  switch (style.shape) {
    case "arrow":
      // Points down at the bar from above, per the "arrow pointing to it from above" spec.
      return { shape: "arrowDown", position: "aboveBar" };
    case "rectangle":
      return { shape: "square", position: "inBar" };
    case "circle":
    default:
      return { shape: "circle", position: "inBar" };
  }
}

export interface EventMarkerResult {
  markers: SeriesMarker<UTCTimestamp>[];
  eventsAtTime: Map<number, MarketEvent[]>;
}

/**
 * Snaps events to the candle bucket they fall into and groups them so each
 * bucket produces exactly one lightweight-charts marker (with a count badge
 * when more than one event lands on the same candle) instead of multiple
 * markers stacked directly on top of each other - lightweight-charts does
 * not auto-offset markers that share a time and position.
 */
export function buildEventMarkers(
  events: MarketEvent[],
  candles: Candle[],
  granularity: Granularity,
  eventStyles: Record<string, EventTypeStyle>,
): EventMarkerResult {
  const bucketSeconds = GRANULARITY_SECONDS[granularity];
  const candleTimes = new Set(candles.map((c) => c.time));
  const eventsAtTime = new Map<number, MarketEvent[]>();

  for (const event of events) {
    const bucketTime = Math.floor(event.time / bucketSeconds) * bucketSeconds;
    if (!candleTimes.has(bucketTime)) continue;
    const existing = eventsAtTime.get(bucketTime);
    if (existing) existing.push(event);
    else eventsAtTime.set(bucketTime, [event]);
  }

  const markers: SeriesMarker<UTCTimestamp>[] = Array.from(eventsAtTime.entries())
    .map(([bucketTime, group]) => {
      const style = eventStyles[group[0].type] ?? eventStyles.default ?? FALLBACK_EVENT_STYLE;
      const { shape, position } = markerVisual(style);
      return {
        time: bucketTime as UTCTimestamp,
        position,
        shape,
        color: style.color,
        id: group[0].id,
        text: group.length > 1 ? String(group.length) : undefined,
      };
    })
    .sort((a, b) => (a.time as number) - (b.time as number));

  return { markers, eventsAtTime };
}
