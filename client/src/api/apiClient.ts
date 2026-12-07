import type {
  AppSettings,
  CandlesResponse,
  ForecastResponse,
  Granularity,
  IndicatorId,
  IndicatorPlacement,
  MarketEvent,
  PairInfo,
  PriceTick,
  SourceConnectionStatus,
} from "../types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error ?? `Request to ${path} failed with ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export function fetchPairs(): Promise<PairInfo[]> {
  return request("/api/pairs");
}

export function fetchSettings(): Promise<AppSettings> {
  return request("/api/settings");
}

export function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  return request("/api/settings", { method: "PUT", body: JSON.stringify(patch) });
}

export function fetchStatus(): Promise<SourceConnectionStatus[]> {
  return request("/api/status");
}

export interface IndicatorRequest {
  id: IndicatorId;
  placement: IndicatorPlacement;
}

export function fetchCandles(
  pair: string,
  granularity: Granularity,
  count: number,
  indicators: IndicatorRequest[],
): Promise<CandlesResponse> {
  const params = new URLSearchParams({ pair, granularity, count: String(count) });
  const activeIndicators = indicators.filter((i) => i.placement !== "off");
  if (activeIndicators.length > 0) {
    params.set("indicators", activeIndicators.map((i) => `${i.id}:${i.placement}`).join(","));
  }
  return request(`/api/candles?${params.toString()}`);
}

export function refreshPair(pair?: string): Promise<{ ticks: PriceTick[]; errors: unknown[] }> {
  const query = pair ? `?pair=${encodeURIComponent(pair)}` : "";
  return request(`/api/refresh${query}`, { method: "POST" });
}

export function fetchEvents(pair: string, from?: number, to?: number): Promise<MarketEvent[]> {
  const params = new URLSearchParams({ pair });
  if (from !== undefined) params.set("from", String(from));
  if (to !== undefined) params.set("to", String(to));
  return request(`/api/events?${params.toString()}`);
}

export function fetchForecast(
  pair: string,
  granularity: Granularity,
  horizon: number,
  indicators: IndicatorRequest[] = [],
): Promise<ForecastResponse> {
  const params = new URLSearchParams({ pair, granularity, horizon: String(horizon) });
  const activeIndicators = indicators.filter((i) => i.placement !== "off");
  if (activeIndicators.length > 0) {
    params.set("indicators", activeIndicators.map((i) => `${i.id}:${i.placement}`).join(","));
  }
  return request(`/api/forecast?${params.toString()}`);
}
