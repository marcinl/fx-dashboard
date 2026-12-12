import { useEffect, useState } from "react";
import { useDashboardStore } from "../store/dashboardStore";
import { changedSources } from "../store/changedSources";
import { MARKER_SHAPE_LABELS } from "../types";
import type { AppSettings, DataSourceCredentials, EventTypeStyle, MarkerShape } from "../types";

const SOURCE_LABELS: Record<string, string> = {
  oanda: "OANDA (forex + XAU/USD)",
  "metals-api": "Metals-API (secondary metals source)",
  coinmarketcap: "CoinMarketCap (not currently used: BTC/USD and ETH/USD come from Bitstamp, no key needed)",
};

export function Settings() {
  const settings = useDashboardStore((s) => s.settings);
  const pairs = useDashboardStore((s) => s.pairs);
  const saveSettings = useDashboardStore((s) => s.saveSettings);
  const loadSettings = useDashboardStore((s) => s.loadSettings);

  const [form, setForm] = useState<AppSettings | null>(null);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [newEventType, setNewEventType] = useState("");
  const [newEventShape, setNewEventShape] = useState<MarkerShape>("circle");
  const [newEventColor, setNewEventColor] = useState("#94a3b8");

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  // The credentials file may have been edited since the page loaded.
  useEffect(() => {
    loadSettings().catch((err: Error) => setSaveError(err.message));
  }, [loadSettings]);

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

  function updateEventStyle(type: string, patch: Partial<EventTypeStyle>) {
    setForm((prev) => {
      if (!prev) return prev;
      return { ...prev, eventStyles: { ...prev.eventStyles, [type]: { ...prev.eventStyles[type], ...patch } } };
    });
  }

  function removeEventType(type: string) {
    setForm((prev) => {
      if (!prev) return prev;
      const eventStyles = { ...prev.eventStyles };
      delete eventStyles[type];
      return { ...prev, eventStyles };
    });
  }

  function addEventType() {
    const type = newEventType.trim();
    if (!type || form?.eventStyles[type]) return;
    setForm((prev) =>
      prev
        ? {
            ...prev,
            eventStyles: { ...prev.eventStyles, [type]: { label: type, shape: newEventShape, color: newEventColor } },
          }
        : prev,
    );
    setNewEventType("");
    setNewEventShape("circle");
    setNewEventColor("#94a3b8");
  }

  async function handleSave() {
    if (!form || !settings) return;
    setSaveError(null);
    const { credentialsError: _serverOnly, ...patch } = form;
    try {
      await saveSettings({ ...patch, sources: changedSources(settings.sources, form.sources) });
    } catch (err) {
      setSaveError((err as Error).message);
      return;
    }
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
        <h3>Event marker styles</h3>
        <p className="settings-hint">
          Controls how events posted through the events API are drawn on the focused chart (shape and color) and
          the label shown when you click one. "default" is used for any event type not listed here.
        </p>
        <div className="event-style-table">
          {Object.entries(form.eventStyles).map(([type, style]) => (
            <div key={type} className="event-style-row">
              <span className="event-style-type">{type}</span>
              <input
                type="text"
                className="event-style-label"
                value={style.label}
                onChange={(e) => updateEventStyle(type, { label: e.target.value })}
              />
              <select value={style.shape} onChange={(e) => updateEventStyle(type, { shape: e.target.value as MarkerShape })}>
                {(Object.keys(MARKER_SHAPE_LABELS) as MarkerShape[]).map((shape) => (
                  <option key={shape} value={shape}>
                    {MARKER_SHAPE_LABELS[shape]}
                  </option>
                ))}
              </select>
              <input type="color" value={style.color} onChange={(e) => updateEventStyle(type, { color: e.target.value })} />
              <button className="chip" onClick={() => removeEventType(type)}>
                Remove
              </button>
            </div>
          ))}
          <div className="event-style-row event-style-add">
            <input
              type="text"
              placeholder="New event type, e.g. earnings-miss"
              value={newEventType}
              onChange={(e) => setNewEventType(e.target.value)}
            />
            <select value={newEventShape} onChange={(e) => setNewEventShape(e.target.value as MarkerShape)}>
              {(Object.keys(MARKER_SHAPE_LABELS) as MarkerShape[]).map((shape) => (
                <option key={shape} value={shape}>
                  {MARKER_SHAPE_LABELS[shape]}
                </option>
              ))}
            </select>
            <input type="color" value={newEventColor} onChange={(e) => setNewEventColor(e.target.value)} />
            <button className="chip" onClick={addEventType}>
              Add type
            </button>
          </div>
        </div>
      </section>

      <section>
        <h3>Data source credentials</h3>
        <p className="settings-hint">
          Stored only in the credentials file on the server. A backup of that file is made before each change.
        </p>
        {form.credentialsError && <p className="settings-error">{form.credentialsError}</p>}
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
      {saveError && <p className="settings-error">{saveError}</p>}
    </div>
  );
}
