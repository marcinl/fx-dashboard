import { afterEach, describe, expect, it, vi } from "vitest";
import { loadForecastPrefs, saveForecastPrefs } from "../src/store/forecastPrefs";

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const defaults = { enabled: true, horizon: 30 };

describe("forecast preferences", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("defaults to on with a 30-step horizon", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    expect(loadForecastPrefs()).toEqual(defaults);
  });

  it("round-trips a saved choice", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    saveForecastPrefs({ enabled: true, horizon: 120 });
    expect(loadForecastPrefs()).toEqual({ enabled: true, horizon: 120 });
  });

  it("remembers that the user switched it off", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    saveForecastPrefs({ enabled: false, horizon: 30 });
    expect(loadForecastPrefs().enabled).toBe(false);
  });

  it("ignores corrupt or unsupported stored values", () => {
    const storage = memoryStorage();
    vi.stubGlobal("localStorage", storage);
    storage.setItem("fx-dashboard.forecast", "not json");
    expect(loadForecastPrefs()).toEqual(defaults);
    storage.setItem("fx-dashboard.forecast", JSON.stringify({ enabled: "yes", horizon: 9999 }));
    expect(loadForecastPrefs()).toEqual(defaults);
  });

  it("keeps working when storage throws", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
    expect(loadForecastPrefs()).toEqual(defaults);
    expect(() => saveForecastPrefs({ enabled: true, horizon: 10 })).not.toThrow();
  });
});
