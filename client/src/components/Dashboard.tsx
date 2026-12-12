import { useEffect } from "react";
import { useDashboardStore } from "../store/dashboardStore";
import { FocusedChart } from "./FocusedChart";
import { PairTile } from "./PairTile";
import { ControlsPanel } from "./ControlsPanel";

export function Dashboard() {
  const settings = useDashboardStore((s) => s.settings);
  const pairs = useDashboardStore((s) => s.pairs);
  const focusedPair = useDashboardStore((s) => s.focusedPair);
  const refreshAllVisible = useDashboardStore((s) => s.refreshAllVisible);

  useEffect(() => {
    const seconds = settings?.refreshIntervalSeconds ?? 10;
    const id = setInterval(() => void refreshAllVisible(), Math.max(1, seconds) * 1000);
    return () => clearInterval(id);
  }, [settings?.refreshIntervalSeconds, refreshAllVisible]);

  if (!settings) return null;

  const otherPairs = pairs.filter((p) => settings.enabledPairs.includes(p.symbol) && p.symbol !== focusedPair);

  return (
    <div className="dashboard">
      <FocusedChart />
      {otherPairs.length > 0 && (
        <section className="pair-grid">
          {otherPairs.map((pair) => (
            <PairTile key={pair.symbol} pair={pair} />
          ))}
        </section>
      )}
      <ControlsPanel />
    </div>
  );
}
