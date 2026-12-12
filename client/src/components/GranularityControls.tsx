import { GRANULARITIES, GRANULARITY_LABELS } from "../types";
import type { Granularity } from "../types";

export function granularityShortLabel(g: Granularity): string {
  if (g === "S10") return "10s";
  if (g === "D") return "1D";
  if (g === "W") return "1W (quarter zoom)";
  if (g === "M") return "1M (annual zoom)";
  return g;
}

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
          {granularityShortLabel(g)}
        </button>
      ))}
    </div>
  );
}
