import { useEffect, useRef } from "react";
import { createChart, LineStyle, type IChartApi, type ISeriesApi, type MouseEventParams, type Time, type UTCTimestamp } from "lightweight-charts";
import type { Candle, EventTypeStyle, ForecastResponse, Granularity, IndicatorSeries, MarketEvent } from "../types";
import { decimalsForMagnitude, formatPrice } from "./priceFormat";
import { buildEventMarkers } from "./eventMarkers";
import { BandFill } from "./bandFill";
import {
  buildForecastOverlay,
  buildIndicatorForecasts,
  FORECAST_BACKGROUND_COLOR,
  FORECAST_BAND_COLOR,
  FORECAST_INNER_FILL_COLOR,
  FORECAST_MEDIAN_COLOR,
} from "./forecastOverlay";

export const INDICATOR_COLORS: Record<string, string[]> = {
  ROC: ["#3b82f6"],
  WILLIAMS_R: ["#f59e0b"],
  RSI: ["#a855f7"],
  STDDEV: ["#22c55e", "#94a3b8", "#22c55e"],
  EMA: ["#38bdf8", "#f472b6", "#facc15"],
  TREND: ["#38bdf8", "#f472b6", "#facc15"],
  MACD_HIST: ["#2dd4bf"],
  ADX: ["#fb923c"],
  ATR: ["#c084fc"],
  BB_WIDTH: ["#a3e635"],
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
  /** Optional forecast overlay; only drawn when its status is "ok". */
  forecast?: ForecastResponse;
  events?: MarketEvent[];
  eventStyles?: Record<string, EventTypeStyle>;
  /** Fired when the user clicks a bar carrying event marker(s); may be more than one event if they land on the same candle. */
  onMarkerClick?: (events: MarketEvent[], point: { x: number; y: number }) => void;
  /** Fired on any other click (e.g. to dismiss an open event detail panel). */
  onBackgroundClick?: () => void;
}

export function CandleChart({
  candles,
  indicators,
  granularity,
  height = 420,
  resetKey,
  forecast,
  events = [],
  eventStyles = {},
  onMarkerClick,
  onBackgroundClick,
}: CandleChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const indicatorSeriesRef = useRef<ISeriesApi<"Line">[]>([]);
  const forecastSeriesRef = useRef<Array<ISeriesApi<"Line"> | ISeriesApi<"Area">>>([]);
  const lastResetKeyRef = useRef<string | null>(null);
  const lastForecastKeyRef = useRef<string | null>(null);
  const eventsAtTimeRef = useRef<Map<number, MarketEvent[]>>(new Map());
  const onMarkerClickRef = useRef(onMarkerClick);
  const onBackgroundClickRef = useRef(onBackgroundClick);

  useEffect(() => {
    onMarkerClickRef.current = onMarkerClick;
    onBackgroundClickRef.current = onBackgroundClick;
  });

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

    function handleClick(param: MouseEventParams<Time>) {
      const matches = param.time !== undefined ? eventsAtTimeRef.current.get(param.time as number) : undefined;
      if (matches && matches.length > 0 && param.point) {
        onMarkerClickRef.current?.(matches, { x: param.point.x, y: param.point.y });
      } else {
        onBackgroundClickRef.current?.();
      }
    }
    chart.subscribeClick(handleClick);

    return () => {
      chart.unsubscribeClick(handleClick);
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      indicatorSeriesRef.current = [];
      forecastSeriesRef.current = [];
      lastResetKeyRef.current = null;
      lastForecastKeyRef.current = null;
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

    // Precision that keeps ~6 significant digits regardless of the pair's
    // magnitude (e.g. 4155.00 for XAU/USD vs. 0.00888399 for JPY/AUD),
    // instead of lightweight-charts' fixed 2-decimal default.
    const referencePrice = candles.at(-1)?.close ?? candles[0]?.close ?? 1;
    const minMove = Math.pow(10, -decimalsForMagnitude(referencePrice));
    candleSeries.applyOptions({ priceFormat: { type: "custom", formatter: formatPrice, minMove } });

    // Snap events to their candle bucket and group same-bucket events into a
    // single marker (with a count badge) instead of overlapping markers -
    // see eventMarkers.ts for why. Events outside the currently loaded range
    // are dropped until you zoom/pan or widen the count to include them.
    const { markers, eventsAtTime } = buildEventMarkers(events, candles, granularity, eventStyles);
    candleSeries.setMarkers(markers);
    eventsAtTimeRef.current = eventsAtTime;

    // In-chart name/value tags sit exactly over the forecast region, so they are dropped while
    // a forecast is drawn; the key under the chart names the lines instead.
    const overlay = buildForecastOverlay(candles, forecast);
    const showTags = overlay === undefined;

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
        const sharesPriceScale = indicator.id === "EMA";
        const priceScaleId = sharesPriceScale ? "right" : `overlay-${indicator.id}`;
        // STDDEV lines are genuine price-unit values (bands around price);
        // the others are percentages/oscillator values, so leave them at the
        // default 2-decimal format.
        const lineFormat =
          indicator.id === "STDDEV" || sharesPriceScale
            ? { priceFormat: { type: "custom" as const, formatter: formatPrice, minMove } }
            : {};
        const series = chart.addLineSeries({
          color: colors[lineIdx % colors.length],
          lineWidth: 1,
          priceScaleId,
          lastValueVisible: showTags && lineIdx === 0,
          priceLineVisible: false,
          title: !showTags ? "" : indicator.lines.length > 1 ? `${indicator.label} (${line.key})` : indicator.label,
          ...lineFormat,
        });
        if (!sharesPriceScale) {
          series.priceScale().applyOptions({
            scaleMargins: { top: 0.05, bottom: 1 - priceBottom },
            visible: false,
          });
        }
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
        const lineFormat =
          indicator.id === "STDDEV"
            ? {
                priceFormat: {
                  type: "custom" as const,
                  formatter: formatPrice,
                  minMove: Math.pow(10, -decimalsForMagnitude(line.points.at(-1)?.value ?? referencePrice)),
                },
              }
            : {};
        const series = chart.addLineSeries({
          color: colors[lineIdx % colors.length],
          lineWidth: 1,
          priceScaleId,
          lastValueVisible: showTags && lineIdx === 0,
          priceLineVisible: false,
          title: !showTags ? "" : indicator.lines.length > 1 ? `${indicator.label} (${line.key})` : indicator.label,
          autoscaleInfoProvider: indicator.fixedRange
            ? () => ({
                priceRange: { minValue: indicator.fixedRange![0], maxValue: indicator.fixedRange![1] },
              })
            : undefined,
          ...lineFormat,
        });
        series.priceScale().applyOptions({
          scaleMargins: { top: regionTop, bottom: 1 - regionBottom },
          visible: lineIdx === 0,
        });
        series.setData(line.points.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        indicatorSeriesRef.current.push(series);
      });
    });

    for (const series of forecastSeriesRef.current) chart.removeSeries(series);
    forecastSeriesRef.current = [];
    if (overlay) {
      // lightweight-charts v4 has no shaded-region primitive, so the golden
      // background is a full-height area series (a histogram leaves visible
      // gaps between bars) on its own hidden 0..1 price scale.
      const background = chart.addAreaSeries({
        topColor: FORECAST_BACKGROUND_COLOR,
        bottomColor: FORECAST_BACKGROUND_COLOR,
        lineVisible: false,
        priceScaleId: "forecast-background",
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 1 } }),
      });
      background.priceScale().applyOptions({ scaleMargins: { top: 0, bottom: 0 }, visible: false });
      background.setData(overlay.background.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
      forecastSeriesRef.current.push(background);

      const addLine = (
        data: Array<{ time: number; value: number }>,
        color: string,
        lineStyle: LineStyle,
        lineWidth: 1 | 2 = 2,
      ) => {
        const series = chart.addLineSeries({
          color,
          lineWidth,
          lineStyle,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
          priceFormat: { type: "custom", formatter: formatPrice, minMove },
        });
        series.setData(data.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        forecastSeriesRef.current.push(series);
        return series;
      };
      addLine(overlay.upper, FORECAST_BAND_COLOR, LineStyle.Dashed, 1);
      addLine(overlay.lower, FORECAST_BAND_COLOR, LineStyle.Dashed, 1);
      const median = addLine(overlay.median, FORECAST_MEDIAN_COLOR, LineStyle.Solid);
      // Removed together with the median series on the next redraw.
      median.attachPrimitive(new BandFill(overlay.innerUpper, overlay.innerLower, FORECAST_INNER_FILL_COLOR));

      // Indicator forecasts go on the same price scale as their history, or they would not line up.
      for (const line of buildIndicatorForecasts(indicators, forecast)) {
        const onPriceScale = line.placement === "overlay" && line.id === "EMA";
        const colors = INDICATOR_COLORS[line.id] ?? ["#eab308"];
        const series = chart.addLineSeries({
          color: colors[line.lineIndex % colors.length],
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          priceScaleId: onPriceScale ? "right" : `${line.placement}-${line.id}`,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
          ...(onPriceScale || line.id === "STDDEV"
            ? { priceFormat: { type: "custom" as const, formatter: formatPrice, minMove } }
            : {}),
        });
        series.setData(line.data.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        forecastSeriesRef.current.push(series);
      }
    }

    // Refit once when a forecast first appears (or its horizon changes) so the
    // new future region is on screen; plain polling refreshes leave zoom alone.
    const forecastKey = overlay ? `${resetKey}:${overlay.background.length}` : null;
    const forecastChanged = forecastKey !== null && forecastKey !== lastForecastKeyRef.current;
    lastForecastKeyRef.current = forecastKey;

    if (lastResetKeyRef.current !== resetKey || forecastChanged) {
      lastResetKeyRef.current = resetKey;
      chart.timeScale().fitContent();
    }
  }, [candles, indicators, granularity, resetKey, forecast, events, eventStyles]);

  return <div ref={containerRef} style={{ width: "100%", height }} />;
}
