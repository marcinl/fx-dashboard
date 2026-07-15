import { useDashboardStore } from "../store/dashboardStore";
import { CandleChart } from "../charts/CandleChart";
import { ErrorBanner } from "./ErrorBanner";
import { GranularityControls } from "./GranularityControls";
import { IndicatorControls } from "./IndicatorControls";
import { BuySellPanel } from "./BuySellPanel";

export function FocusedChart() {
  const focusedPair = useDashboardStore((s) => s.focusedPair);
  const pairs = useDashboardStore((s) => s.pairs);
  const granularity = useDashboardStore((s) => s.granularity);
  const indicatorPlacements = useDashboardStore((s) => s.indicatorPlacements);
  const candlesByPair = useDashboardStore((s) => s.candlesByPair);
  const lastTickByPair = useDashboardStore((s) => s.lastTickByPair);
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
      <div className="chart-with-overlay">
        <BuySellPanel bid={tick?.bid} ask={tick?.ask} />
        <CandleChart
          candles={data?.candles ?? []}
          indicators={data?.indicators ?? []}
          granularity={granularity}
          height={440}
          resetKey={`${focusedPair}:${granularity}`}
        />
      </div>
      <IndicatorControls placements={indicatorPlacements} onChange={setIndicatorPlacement} />
    </section>
  );
}
