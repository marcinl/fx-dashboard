import { useEffect, useRef } from "react";
import {
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Candle, Granularity, IndicatorSeries } from "../types";

const INDICATOR_COLORS: Record<string, string[]> = {
  ROC: ["#3b82f6"],
  WILLIAMS_R: ["#f59e0b"],
  RSI: ["#a855f7"],
  STDDEV: ["#22c55e", "#94a3b8", "#22c55e"],
};

interface CandleChartProps {
  candles: Candle[];
  indicators: IndicatorSeries[];
  granularity: Granularity;
  height?: number;
  /**
   * Identifies "which view" is being shown (typically `${pair}:${granularity}`).
   * The x-axis zoom/pan is refit to the new data whenever this changes, but
   * left untouched on same-view data refreshes so periodic polling doesn't
   * fight the user's manual zoom/pan.
   */
  resetKey: string;
}

export function CandleChart({ candles, indicators, granularity, height = 420, resetKey }: CandleChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const indicatorSeriesRef = useRef<ISeriesApi<"Line">[]>([]);
  const lastResetKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const chart = createChart(containerRef.current, {
      autoSize: true,
      layout: { background: { color: "transparent" }, textColor: "#cbd5e1" },
      grid: {
        vertLines: { color: "rgba(148, 163, 184, 0.1)" },
        horzLines: { color: "rgba(148, 163, 184, 0.1)" },
      },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: true },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
    });
    const candleSeries = chart.addCandlestickSeries({
      upColor: "#22c55e",
      downColor: "#ef4444",
      borderVisible: false,
      wickUpColor: "#22c55e",
      wickDownColor: "#ef4444",
    });
    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;

    return () => {
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      indicatorSeriesRef.current = [];
      lastResetKeyRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    if (!chart || !candleSeries) return;

    const timeVisible = granularity !== "D" && granularity !== "W" && granularity !== "M";
    const secondsVisible = granularity === "S10" || granularity === "M1";
    chart.applyOptions({ timeScale: { timeVisible, secondsVisible } });

    candleSeries.setData(
      candles.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      })),
    );

    for (const series of indicatorSeriesRef.current) chart.removeSeries(series);
    indicatorSeriesRef.current = [];

    const overlayIndicators = indicators.filter((i) => i.placement === "overlay");
    const paneIndicators = indicators.filter((i) => i.placement === "pane");

    const paneHeight = paneIndicators.length > 0 ? Math.min(0.22, 0.55 / paneIndicators.length) : 0;
    const priceBottom = 1 - paneIndicators.length * paneHeight - (paneIndicators.length > 0 ? 0.03 : 0.03);

    candleSeries.priceScale().applyOptions({ scaleMargins: { top: 0.05, bottom: 1 - priceBottom } });

    overlayIndicators.forEach((indicator, idx) => {
      const colors = INDICATOR_COLORS[indicator.id] ?? ["#eab308"];
      indicator.lines.forEach((line, lineIdx) => {
        const priceScaleId = `overlay-${indicator.id}`;
        const series = chart.addLineSeries({
          color: colors[lineIdx % colors.length],
          lineWidth: 1,
          priceScaleId,
          lastValueVisible: lineIdx === 0,
          priceLineVisible: false,
          title: indicator.lines.length > 1 ? `${indicator.label} (${line.key})` : indicator.label,
        });
        series.priceScale().applyOptions({
          scaleMargins: { top: 0.05, bottom: 1 - priceBottom },
          visible: false,
        });
        series.setData(line.points.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        indicatorSeriesRef.current.push(series);
      });
      void idx;
    });

    paneIndicators.forEach((indicator, paneIdx) => {
      const regionTop = priceBottom + 0.03 + paneIdx * paneHeight;
      const regionBottom = regionTop + paneHeight - 0.02;
      const colors = INDICATOR_COLORS[indicator.id] ?? ["#eab308"];
      indicator.lines.forEach((line, lineIdx) => {
        const priceScaleId = `pane-${indicator.id}`;
        const series = chart.addLineSeries({
          color: colors[lineIdx % colors.length],
          lineWidth: 1,
          priceScaleId,
          lastValueVisible: lineIdx === 0,
          priceLineVisible: false,
          title: indicator.label,
          autoscaleInfoProvider: indicator.fixedRange
            ? () => ({
                priceRange: { minValue: indicator.fixedRange![0], maxValue: indicator.fixedRange![1] },
              })
            : undefined,
        });
        series.priceScale().applyOptions({
          scaleMargins: { top: regionTop, bottom: 1 - regionBottom },
          visible: lineIdx === 0,
        });
        series.setData(line.points.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        indicatorSeriesRef.current.push(series);
      });
    });

    if (lastResetKeyRef.current !== resetKey) {
      lastResetKeyRef.current = resetKey;
      chart.timeScale().fitContent();
    }
  }, [candles, indicators, granularity, resetKey]);

  return <div ref={containerRef} style={{ width: "100%", height }} />;
}
