import { useEffect, useState } from "react";
import { useDashboardStore } from "../store/dashboardStore";
import type { AppSettings, DataSourceCredentials } from "../types";

const SOURCE_LABELS: Record<string, string> = {
  oanda: "OANDA (forex + XAU/USD)",
  "metals-api": "Metals-API (secondary metals source)",
  coinmarketcap: "CoinMarketCap (BTC/USD, ETH/USD)",
};

export function Settings() {
  const settings = useDashboardStore((s) => s.settings);
  const pairs = useDashboardStore((s) => s.pairs);
  const saveSettings = useDashboardStore((s) => s.saveSettings);

  const [form, setForm] = useState<AppSettings | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  if (!form) return null;

  function togglePair(symbol: string) {
    setForm((prev) => {
      if (!prev) return prev;
      const enabled = prev.enabledPairs.includes(symbol)
        ? prev.enabledPairs.filter((s) => s !== symbol)
        : [...prev.enabledPairs, symbol];
      return { ...prev, enabledPairs: enabled };
    });
  }

  function updateSource(sourceId: string, patch: Partial<DataSourceCredentials>) {
    setForm((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sources: { ...prev.sources, [sourceId]: { ...prev.sources[sourceId], ...patch } },
      };
    });
  }

  async function handleSave() {
    if (!form) return;
    await saveSettings(form);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="settings">
      <section>
        <h3>Displayed currency pairs</h3>
        <div className="pair-checkboxes">
          {pairs.map((pair) => (
            <label key={pair.symbol} className="checkbox-label">
              <input
                type="checkbox"
                checked={form.enabledPairs.includes(pair.symbol)}
                onChange={() => togglePair(pair.symbol)}
              />
              {pair.symbol}
            </label>
          ))}
        </div>
      </section>

      <section>
        <h3>Refresh frequency</h3>
        <label className="checkbox-label">
          Refresh every
          <input
            type="number"
            min={1}
            value={form.refreshIntervalSeconds}
            onChange={(e) =>
              setForm((prev) => (prev ? { ...prev, refreshIntervalSeconds: Number(e.target.value) || 1 } : prev))
            }
            style={{ width: 70, margin: "0 8px" }}
          />
          seconds (default 10)
        </label>
      </section>

      <section>
        <h3>Data source credentials</h3>
        {Object.keys(SOURCE_LABELS).map((sourceId) => {
          const creds = form.sources[sourceId] ?? {};
          return (
            <fieldset key={sourceId} className="source-fieldset">
              <legend>{SOURCE_LABELS[sourceId]}</legend>
              <label className="field-row">
                API key
                <input
                  type="password"
                  value={creds.apiKey ?? ""}
                  onChange={(e) => updateSource(sourceId, { apiKey: e.target.value })}
                />
              </label>
              {sourceId === "oanda" && (
                <>
                  <label className="field-row">
                    Account ID
                    <input
                      type="text"
                      value={creds.accountId ?? ""}
                      onChange={(e) => updateSource(sourceId, { accountId: e.target.value })}
                    />
                  </label>
                  <label className="field-row">
                    Environment
                    <select
                      value={creds.environment ?? "demo"}
                      onChange={(e) => updateSource(sourceId, { environment: e.target.value })}
                    >
                      <option value="demo">Demo / practice</option>
                      <option value="live">Live</option>
                    </select>
                  </label>
                </>
              )}
            </fieldset>
          );
        })}
      </section>

      <button className="refresh-button" onClick={() => void handleSave()}>
        Save settings
      </button>
      {saved && <span className="saved-indicator">Saved</span>}
    </div>
  );
}
