import type { AssetClass, Granularity } from "../types.js";
import { GRANULARITY_SECONDS } from "../types.js";

/**
 * Maps "k candles into the future" to concrete candle start times, so a model
 * that only knows step order can be drawn on the chart's real time axis.
 *
 * Forex and metals (served by OANDA) have no candles between Friday 17:00 and
 * Sunday 17:00 New York time, so forecast steps must skip that closure or they
 * would land where the chart has no candles. Crypto trades 24/7. Exchange
 * holidays are not modelled. Around DST changes intraday slots can be off by
 * one hour from the source's own alignment; this only affects where a forecast
 * point is drawn, and forecasts are recomputed from fresh candles anyway.
 */

const nyFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  hour: "numeric",
  minute: "numeric",
  hourCycle: "h23",
});

const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function newYorkParts(unixSeconds: number): { weekday: number; minutesOfDay: number } {
  const parts = nyFormatter.formatToParts(new Date(unixSeconds * 1000));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "0";
  return {
    weekday: WEEKDAY_INDEX[get("weekday")] ?? 0,
    minutesOfDay: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

const CLOSE_MINUTE = 17 * 60;

/** True when an intraday candle starting at `t` falls inside the Fri 17:00 - Sun 17:00 NY closure. */
function isIntradayClosed(t: number): boolean {
  const { weekday, minutesOfDay } = newYorkParts(t);
  if (weekday === 6) return true;
  if (weekday === 5) return minutesOfDay >= CLOSE_MINUTE;
  if (weekday === 0) return minutesOfDay < CLOSE_MINUTE;
  return false;
}

/**
 * Daily FX candles start at 17:00 NY and are labelled by the trading day they
 * end in. A candle starting Fri 17:00 or Sat 17:00 would be labelled Sat/Sun,
 * which has no trading. The 7h shift moves the start into that label day and
 * keeps the check stable across a one-hour DST drift.
 */
function isDailyClosed(t: number): boolean {
  const { weekday } = newYorkParts(t + 7 * 3600);
  return weekday === 6 || weekday === 0;
}

function addCalendarMonths(t: number, months: number): number {
  // Shift by 12h so a month candle that starts the evening before the 1st
  // (NY alignment, expressed in UTC) is treated as belonging to the 1st.
  const base = new Date((t + 12 * 3600) * 1000);
  const year = base.getUTCFullYear();
  const month = base.getUTCMonth() + months;
  const daysInTarget = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(base.getUTCDate(), daysInTarget);
  const shifted = Date.UTC(
    year,
    month,
    day,
    base.getUTCHours(),
    base.getUTCMinutes(),
    base.getUTCSeconds(),
  );
  return Math.floor(shifted / 1000) - 12 * 3600;
}

export function nextCandleTimes(
  lastTime: number,
  granularity: Granularity,
  assetClass: AssetClass,
  count: number,
): number[] {
  const times: number[] = [];
  if (count <= 0) return times;

  if (granularity === "M") {
    for (let k = 1; k <= count; k++) times.push(addCalendarMonths(lastTime, k));
    return times;
  }

  const step = GRANULARITY_SECONDS[granularity];
  const continuous = assetClass === "crypto";
  let t = lastTime;
  while (times.length < count) {
    t += step;
    if (!continuous) {
      if (granularity === "D" && isDailyClosed(t)) continue;
      if (granularity !== "D" && granularity !== "W" && isIntradayClosed(t)) continue;
    }
    times.push(t);
  }
  return times;
}
