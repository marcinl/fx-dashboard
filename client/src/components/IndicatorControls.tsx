import { INDICATOR_LABELS } from "../types";
import type { IndicatorId, IndicatorPlacement } from "../types";
import type { IndicatorPlacements } from "../store/dashboardStore";

const INDICATOR_IDS: IndicatorId[] = [
  "ROC",
  "WILLIAMS_R",
  "RSI",
  "STDDEV",
  "EMA",
  "TREND",
  "MACD_HIST",
  "ADX",
  "ATR",
  "BB_WIDTH",
];

/** EMAs are price levels, so only make sense on price; the rest have their own units, so go below. */
const ALLOWED_PLACEMENTS: Partial<Record<IndicatorId, IndicatorPlacement[]>> = {
  EMA: ["off", "overlay"],
  TREND: ["off", "pane"],
  MACD_HIST: ["off", "pane"],
  ADX: ["off", "pane"],
  ATR: ["off", "pane"],
  BB_WIDTH: ["off", "pane"],
};
const PLACEMENTS: Array<{ value: IndicatorPlacement; label: string }> = [
  { value: "off", label: "Off" },
  { value: "overlay", label: "On price" },
  { value: "pane", label: "Below" },
];

interface Props {
  placements: IndicatorPlacements;
  onChange: (id: IndicatorId, placement: IndicatorPlacement) => void;
}

export function IndicatorControls({ placements, onChange }: Props) {
  return (
    <div className="indicator-controls">
      {INDICATOR_IDS.map((id) => (
        <div key={id} className="indicator-row">
          <span className="indicator-name">{INDICATOR_LABELS[id]}</span>
          <div className="chip-group">
            {PLACEMENTS.filter((p) => ALLOWED_PLACEMENTS[id]?.includes(p.value) ?? true).map((p) => (
              <button
                key={p.value}
                className={placements[id] === p.value ? "chip chip-active" : "chip"}
                onClick={() => onChange(id, p.value)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
