/** Remembers the forecast toggle and horizon across page reloads (per browser). */

const STORAGE_KEY = "fx-dashboard.forecast";
export const FORECAST_HORIZONS = [10, 30, 60, 120];
export const FORECAST_DEFAULT_HORIZON = 30;

export interface ForecastPrefs {
  enabled: boolean;
  horizon: number;
}

// Storage can be missing or throw (private browsing, blocked site data, non-browser tests);
// the preference is a convenience, so every failure just means "use the defaults".
export function loadForecastPrefs(): ForecastPrefs {
  try {
    const raw = JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<ForecastPrefs>;
    return {
      // On unless the user has explicitly switched it off.
      enabled: raw.enabled !== false,
      horizon: FORECAST_HORIZONS.includes(raw.horizon as number) ? (raw.horizon as number) : FORECAST_DEFAULT_HORIZON,
    };
  } catch {
    return { enabled: true, horizon: FORECAST_DEFAULT_HORIZON };
  }
}

export function saveForecastPrefs(prefs: ForecastPrefs): void {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // not persisted; the current session still works
  }
}
