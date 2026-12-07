import type { FeatureSet } from "../indicators/features.js";

export interface SidecarRequest {
  context: number[];
  covariates: FeatureSet;
  horizon: number;
}

export interface SidecarResult {
  model: string;
  median: number[];
  lower: number[];
  upper: number[];
  innerLower: number[];
  innerUpper: number[];
}

export interface ForecastClient {
  forecast(request: SidecarRequest): Promise<SidecarResult>;
}

export class ForecastUnavailableError extends Error {}

export const DEFAULT_FORECAST_SERVICE_URL = "http://127.0.0.1:4174";

/** Talks to the Python Timestral sidecar (see forecast-service/). */
export class HttpForecastClient implements ForecastClient {
  constructor(private baseUrl: string = process.env.FORECAST_SERVICE_URL ?? DEFAULT_FORECAST_SERVICE_URL) {}

  async forecast(request: SidecarRequest): Promise<SidecarResult> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/forecast`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // NaN is not valid JSON; warm-up gaps are sent as null and restored by the sidecar.
        body: JSON.stringify(request, (_k, v) => (typeof v === "number" && Number.isNaN(v) ? null : v)),
      });
    } catch {
      throw new ForecastUnavailableError(
        `Forecast service is not reachable at ${this.baseUrl}. Start it with the forecast-service instructions in the README.`,
      );
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new ForecastUnavailableError(body.error ?? `Forecast service failed with ${res.status}`);
    }
    return (await res.json()) as SidecarResult;
  }
}
