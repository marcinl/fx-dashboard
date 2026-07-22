import type { EventTypeStyle, MarketEvent } from "../types";

interface Props {
  /** Usually one event; more than one when several events land on the same candle. */
  events: MarketEvent[];
  point: { x: number; y: number };
  eventStyles: Record<string, EventTypeStyle>;
  defaultStyle: EventTypeStyle;
  onClose: () => void;
}

export function EventDetailPanel({ events, point, eventStyles, defaultStyle, onClose }: Props) {
  return (
    <div className="event-panel" style={{ left: point.x + 12, top: point.y + 12 }}>
      <div className="event-panel-toolbar">
        {events.length > 1 && <span className="event-panel-count">{events.length} events on this candle</span>}
        <button className="event-panel-close" onClick={onClose} aria-label="Close">
          &times;
        </button>
      </div>
      {events.map((event, i) => {
        const style = eventStyles[event.type] ?? eventStyles.default ?? defaultStyle;
        return (
          <div key={event.id} className={i > 0 ? "event-panel-entry event-panel-entry-divided" : "event-panel-entry"}>
            <div className="event-panel-header" style={{ borderColor: style.color }}>
              <span className="event-panel-type" style={{ color: style.color }}>
                {style.label}
              </span>
            </div>
            <div className="event-panel-title">{event.title}</div>
            <div className="event-panel-time">{new Date(event.time * 1000).toLocaleString()}</div>
            {event.value !== undefined && <div className="event-panel-value">{event.value}</div>}
            {event.description && <p className="event-panel-description">{event.description}</p>}
            {event.url && (
              <a className="event-panel-link" href={event.url} target="_blank" rel="noreferrer">
                Open source &rarr;
              </a>
            )}
          </div>
        );
      })}
    </div>
  );
}
