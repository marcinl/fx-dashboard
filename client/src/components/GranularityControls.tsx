import { GRANULARITIES, GRANULARITY_LABELS } from "../types";
import type { Granularity } from "../types";

interface Props {
  value: Granularity;
  onChange: (g: Granularity) => void;
}

export function GranularityControls({ value, onChange }: Props) {
  return (
    <div className="granularity-controls">
      {GRANULARITIES.map((g) => (
        <button
          key={g}
          className={g === value ? "chip chip-active" : "chip"}
          title={GRANULARITY_LABELS[g]}
          onClick={() => onChange(g)}
        >
          {g === "S10" ? "10s" : g === "D" ? "1D" : g === "W" ? "1W (quarter zoom)" : g === "M" ? "1M (annual zoom)" : g}
        </button>
      ))}
    </div>
  );
}
