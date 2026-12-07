import { FORECAST_HORIZONS } from "../store/forecastPrefs";
import type { ForecastResponse } from "../types";

interface MessageProps {
  loading: boolean;
  forecast: ForecastResponse | undefined;
  error: string | undefined;
}

/** Why no forecast is showing. Kept by the chart, so it is visible while the controls are hidden. */
export function ForecastMessage({ loading, forecast, error }: MessageProps) {
  let message: string | undefined;
  if (error) message = error;
  else if (loading && !forecast) message = "Computing forecast...";
  else if (forecast?.status === "insufficient_data") {
    message = `Forecast not available yet (have ${forecast.have} of ${forecast.need} candles needed)`;
  }
  if (!message) return null;
  return <p className={error ? "forecast-message forecast-error" : "forecast-message"}>{message}</p>;
}

interface Props {
  enabled: boolean;
  horizon: number;
  forecast: ForecastResponse | undefined;
  onToggle: (enabled: boolean) => void;
  onHorizonChange: (horizon: number) => void;
}

export function ForecastControls({ enabled, horizon, forecast, onToggle, onHorizonChange }: Props) {
  return (
    <div className="forecast-controls">
      <label className="forecast-toggle">
        <input type="checkbox" checked={enabled} onChange={(e) => onToggle(e.target.checked)} />
        <span>Forecast (Timestral)</span>
      </label>
      {enabled && (
        <div className="chip-group">
          {FORECAST_HORIZONS.map((h) => (
            <button key={h} className={h === horizon ? "chip chip-active" : "chip"} onClick={() => onHorizonChange(h)}>
              +{h}
            </button>
          ))}
        </div>
      )}
      {enabled && forecast?.status === "ok" && (
        <span className="forecast-legend">
          White line: median · Shaded: 50% range (price ends up outside it about half the time) · Red dashes: 80% range · Coloured dashes: forecasts for ATR, ADX, RSI, Williams %R, Bollinger width and STDDEV below
        </span>
      )}
    </div>
  );
}
