import type {
  ISeriesPrimitive,
  ISeriesPrimitivePaneRenderer,
  ISeriesPrimitivePaneView,
  SeriesAttachedParameter,
  Time,
  UTCTimestamp,
} from "lightweight-charts";
import type { TimedValue } from "./forecastOverlay";

/**
 * Fills the area between two lines. lightweight-charts has no band series, and the usual
 * "mask with a second area series" trick fails on a translucent background, so this draws
 * the polygon itself behind the series it is attached to.
 */
export class BandFill implements ISeriesPrimitive<Time> {
  private attachedTo: SeriesAttachedParameter<Time> | undefined;

  constructor(
    private readonly upper: TimedValue[],
    private readonly lower: TimedValue[],
    private readonly color: string,
  ) {}

  attached(param: SeriesAttachedParameter<Time>): void {
    this.attachedTo = param;
    param.requestUpdate();
  }

  detached(): void {
    this.attachedTo = undefined;
  }

  paneViews(): readonly ISeriesPrimitivePaneView[] {
    const renderer: ISeriesPrimitivePaneRenderer = {
      draw: (target) => {
        target.useMediaCoordinateSpace(({ context }) => {
          // Coordinates are resolved at draw time so the fill follows zoom and pan.
          const points = [...this.toPixels(this.upper), ...this.toPixels(this.lower).reverse()];
          if (points.length < 3) return;
          context.beginPath();
          points.forEach(([x, y], i) => (i === 0 ? context.moveTo(x, y) : context.lineTo(x, y)));
          context.closePath();
          context.fillStyle = this.color;
          context.fill();
        });
      },
    };
    return [{ zOrder: () => "bottom", renderer: () => renderer }];
  }

  private toPixels(line: TimedValue[]): Array<[number, number]> {
    if (!this.attachedTo) return [];
    const { chart, series } = this.attachedTo;
    const pixels: Array<[number, number]> = [];
    for (const point of line) {
      const x = chart.timeScale().timeToCoordinate(point.time as UTCTimestamp);
      const y = series.priceToCoordinate(point.value);
      if (x !== null && y !== null) pixels.push([x, y]);
    }
    return pixels;
  }
}
