import fs from "node:fs";
import path from "node:path";
import type { AppSettings, DataSourceCredentials } from "../types.js";
import { DEFAULT_SETTINGS } from "./defaults.js";

const DATA_DIR = process.env.FX_DASHBOARD_DATA_DIR ?? path.resolve(process.cwd(), "data");
const CONFIG_PATH = path.join(DATA_DIR, "config.json");

function ensureDataDir(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function mergeSettings(base: AppSettings, override: Partial<AppSettings>): AppSettings {
  const sources: Record<string, DataSourceCredentials> = { ...base.sources };
  if (override.sources) {
    for (const [id, creds] of Object.entries(override.sources)) {
      sources[id] = { ...sources[id], ...creds };
    }
  }
  return {
    refreshIntervalSeconds: override.refreshIntervalSeconds ?? base.refreshIntervalSeconds,
    enabledPairs: override.enabledPairs ?? base.enabledPairs,
    focusedPair: override.focusedPair ?? base.focusedPair,
    sources,
    // Full replace (like enabledPairs), not a per-key merge: the Settings UI
    // always submits its complete map, and a plain merge would make removing
    // a custom event type impossible (a key missing from the patch would
    // just be left alone forever instead of being deleted).
    eventStyles: override.eventStyles ?? base.eventStyles,
  };
}

/**
 * Simple JSON-file-backed settings store. Loaded once at process start and
 * kept in memory; every mutation is flushed to disk immediately. Good enough
 * for a single-user personal dashboard, no need for a real database here.
 */
export class ConfigStore {
  private settings: AppSettings;

  constructor() {
    this.settings = this.load();
  }

  private load(): AppSettings {
    try {
      const raw = fs.readFileSync(CONFIG_PATH, "utf-8");
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      return mergeSettings(DEFAULT_SETTINGS, parsed);
    } catch {
      return mergeSettings(DEFAULT_SETTINGS, {});
    }
  }

  private persist(): void {
    ensureDataDir();
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(this.settings, null, 2), "utf-8");
  }

  getSettings(): AppSettings {
    return this.settings;
  }

  getSourceCredentials(sourceId: string): DataSourceCredentials {
    return this.settings.sources[sourceId] ?? {};
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    this.settings = mergeSettings(this.settings, patch);
    this.persist();
    return this.settings;
  }
}
