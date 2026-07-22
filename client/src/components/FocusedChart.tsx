import { useEffect, useRef, useState } from "react";
import { useDashboardStore } from "../store/dashboardStore";
import { CandleChart } from "../charts/CandleChart";
import { ErrorBanner } from "./ErrorBanner";
import { GranularityControls } from "./GranularityControls";
import { IndicatorControls } from "./IndicatorControls";
import { BuySellPanel } from "./BuySellPanel";
import { EventDetailPanel } from "./EventDetailPanel";
import type { MarketEvent } from "../types";

const DEFAULT_EVENT_STYLE = { label: "Event", shape: "circle" as const, color: "#94a3b8" };
const PANEL_WIDTH = 240;

export function FocusedChart() {
  const focusedPair = useDashboardStore((s) => s.focusedPair);
  const pairs = useDashboardStore((s) => s.pairs);
  const granularity = useDashboardStore((s) => s.granularity);
  const indicatorPlacements = useDashboardStore((s) => s.indicatorPlacements);
  const candlesByPair = useDashboardStore((s) => s.candlesByPair);
  const lastTickByPair = useDashboardStore((s) => s.lastTickByPair);
  const eventsByPair = useDashboardStore((s) => s.eventsByPair);
  const settings = useDashboardStore((s) => s.settings);
  const setGranularity = useDashboardStore((s) => s.setGranularity);
  const setIndicatorPlacement = useDashboardStore((s) => s.setIndicatorPlacement);
  const manualRefresh = useDashboardStore((s) => s.manualRefresh);
  const statusForPair = useDashboardStore((s) => s.statusForPair);

  const pair = pairs.find((p) => p.symbol === focusedPair);
  const data = candlesByPair[focusedPair];
  const tick = lastTickByPair[focusedPair];
  const status = statusForPair(pair);
  const lastClose = data?.candles.at(-1)?.close;
  const price = tick?.price ?? lastClose;
  const events = eventsByPair[focusedPair] ?? [];
  const eventStyles = settings?.eventStyles ?? {};

  const wrapperRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<{ events: MarketEvent[]; point: { x: number; y: number } } | null>(null);

  useEffect(() => {
    setSelected(null);
  }, [focusedPair]);

  function handleMarkerClick(events: MarketEvent[], point: { x: number; y: number }) {
    const wrapperWidth = wrapperRef.current?.clientWidth ?? point.x + PANEL_WIDTH;
    const clampedX = Math.min(point.x, Math.max(0, wrapperWidth - PANEL_WIDTH - 24));
    setSelected({ events, point: { x: clampedX, y: point.y } });
  }

  return (
    <section className="focused-chart">
      <div className="focused-header">
        <div>
          <h2>{focusedPair}</h2>
          {price !== undefined && <span className="price">{price.toPrecision(6)}</span>}
        </div>
        <button className="refresh-button" onClick={() => void manualRefresh()}>
          Refresh now
        </button>
      </div>
      {status && !status.ok && <ErrorBanner message={status.message ?? `${pair?.sourceId} unreachable`} />}
      <GranularityControls value={granularity} onChange={setGranularity} />
      <div className="chart-with-overlay" ref={wrapperRef}>
        <BuySellPanel bid={tick?.bid} ask={tick?.ask} />
        <CandleChart
          candles={data?.candles ?? []}
          indicators={data?.indicators ?? []}
          granularity={granularity}
          height={440}
          resetKey={`${focusedPair}:${granularity}`}
          events={events}
          eventStyles={eventStyles}
          onMarkerClick={handleMarkerClick}
          onBackgroundClick={() => setSelected(null)}
        />
        {selected && (
          <EventDetailPanel
            events={selected.events}
            point={selected.point}
            eventStyles={eventStyles}
            defaultStyle={DEFAULT_EVENT_STYLE}
            onClose={() => setSelected(null)}
          />
        )}
      </div>
      <IndicatorControls placements={indicatorPlacements} onChange={setIndicatorPlacement} />
    </section>
  );
}
