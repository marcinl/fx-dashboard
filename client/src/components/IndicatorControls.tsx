import { INDICATOR_LABELS } from "../types";
import type { IndicatorId, IndicatorPlacement } from "../types";
import type { IndicatorPlacements } from "../store/dashboardStore";

const INDICATOR_IDS: IndicatorId[] = ["ROC", "WILLIAMS_R", "RSI", "STDDEV"];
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
            {PLACEMENTS.map((p) => (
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
