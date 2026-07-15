import { useDashboardStore, TILE_GRANULARITY } from "../store/dashboardStore";
import { CandleChart } from "../charts/CandleChart";
import { ErrorBanner } from "./ErrorBanner";
import type { PairInfo } from "../types";

export function PairTile({ pair }: { pair: PairInfo }) {
  const candlesByPair = useDashboardStore((s) => s.candlesByPair);
  const lastTickByPair = useDashboardStore((s) => s.lastTickByPair);
  const setFocusedPair = useDashboardStore((s) => s.setFocusedPair);
  const statusForPair = useDashboardStore((s) => s.statusForPair);

  const data = candlesByPair[pair.symbol];
  const tick = lastTickByPair[pair.symbol];
  const status = statusForPair(pair);
  const lastClose = data?.candles.at(-1)?.close;
  const price = tick?.price ?? lastClose;

  return (
    <button className="pair-tile" onClick={() => setFocusedPair(pair.symbol)}>
      <div className="pair-tile-header">
        <span className="pair-tile-symbol">{pair.symbol}</span>
        {price !== undefined && <span className="pair-tile-price">{price.toPrecision(6)}</span>}
      </div>
      {status && !status.ok && <ErrorBanner message={status.message ?? `${pair.sourceId} unreachable`} />}
      <CandleChart
        candles={data?.candles ?? []}
        indicators={[]}
        granularity={TILE_GRANULARITY}
        height={140}
        resetKey={pair.symbol}
      />
    </button>
  );
}
