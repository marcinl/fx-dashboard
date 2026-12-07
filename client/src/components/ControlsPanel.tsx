import { useState } from "react";
import { useDashboardStore } from "../store/dashboardStore";
import { loadControlsOpen, saveControlsOpen } from "../store/controlsPanelPrefs";
import { GranularityControls } from "./GranularityControls";
import { IndicatorControls } from "./IndicatorControls";
import { ForecastControls } from "./ForecastControls";

/** Every chart control, collected at the bottom of the dashboard and hidden until asked for. */
export function ControlsPanel() {
  const granularity = useDashboardStore((s) => s.granularity);
  const indicatorPlacements = useDashboardStore((s) => s.indicatorPlacements);
  const setGranularity = useDashboardStore((s) => s.setGranularity);
  const setIndicatorPlacement = useDashboardStore((s) => s.setIndicatorPlacement);
  const manualRefresh = useDashboardStore((s) => s.manualRefresh);
  const forecastEnabled = useDashboardStore((s) => s.forecastEnabled);
  const forecastHorizon = useDashboardStore((s) => s.forecastHorizon);
  const forecast = useDashboardStore((s) => s.forecast);
  const setForecastEnabled = useDashboardStore((s) => s.setForecastEnabled);
  const setForecastHorizon = useDashboardStore((s) => s.setForecastHorizon);
  const [open, setOpen] = useState(() => loadControlsOpen());

  function toggle() {
    setOpen(!open);
    saveControlsOpen(!open);
  }

  return (
    <section className="controls-panel">
      <button className="controls-toggle" aria-expanded={open} aria-controls="controls-panel-body" onClick={toggle}>
        {open ? "▾ Hide FX indicators and chart controls" : "▸ To enable FX indicators click here …"}
      </button>
      {open && (
        <div id="controls-panel-body">
          <div className="controls-toolbar">
            <GranularityControls value={granularity} onChange={setGranularity} />
            <button className="refresh-button" onClick={() => void manualRefresh()}>
              Refresh now
            </button>
          </div>
          <ForecastControls
            enabled={forecastEnabled}
            horizon={forecastHorizon}
            forecast={forecast}
            onToggle={setForecastEnabled}
            onHorizonChange={setForecastHorizon}
          />
          <IndicatorControls placements={indicatorPlacements} onChange={setIndicatorPlacement} />
        </div>
      )}
    </section>
  );
}
