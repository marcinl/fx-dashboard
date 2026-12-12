import fs from "node:fs";
import path from "node:path";
import type { AppSettings, DataSourceCredentials } from "../types.js";
import { CredentialStore, type CredentialsMap } from "./credentials.js";
import { DEFAULT_SETTINGS } from "./defaults.js";

/** Everything in AppSettings except credentials; this is all that config.json holds. */
type Preferences = Omit<AppSettings, "sources">;

const DEFAULT_DATA_DIR = () => process.env.FX_DASHBOARD_DATA_DIR ?? path.resolve(process.cwd(), "data");

function mergeSources(base: CredentialsMap, override: CredentialsMap): CredentialsMap {
  const sources: CredentialsMap = { ...base };
  for (const [id, creds] of Object.entries(override)) {
    sources[id] = { ...sources[id], ...creds };
  }
  return sources;
}

function mergePreferences(base: Preferences, override: Partial<AppSettings>): Preferences {
  return {
    refreshIntervalSeconds: override.refreshIntervalSeconds ?? base.refreshIntervalSeconds,
    enabledPairs: override.enabledPairs ?? base.enabledPairs,
    focusedPair: override.focusedPair ?? base.focusedPair,
    // Full replace (like enabledPairs), not a per-key merge: the Settings UI
    // always submits its complete map, and a plain merge would make removing
    // a custom event type impossible (a key missing from the patch would
    // just be left alone forever instead of being deleted).
    eventStyles: override.eventStyles ?? base.eventStyles,
  };
}

/**
 * Preferences are stored in `data/config.json`; credentials live only in the
 * credentials file (see CredentialStore). This class presents both as one
 * AppSettings object.
 */
export class ConfigStore {
  private preferences: Preferences;
  private configPath: string;

  constructor(
    dataDir: string = DEFAULT_DATA_DIR(),
    private credentials: CredentialStore = new CredentialStore(),
  ) {
    this.configPath = path.join(dataDir, "config.json");
    this.preferences = this.load();
  }

  private load(): Preferences {
    const { sources: _defaults, ...defaults } = DEFAULT_SETTINGS;
    let saved: Partial<AppSettings>;
    try {
      saved = JSON.parse(fs.readFileSync(this.configPath, "utf-8")) as Partial<AppSettings>;
    } catch {
      return defaults;
    }
    const preferences = mergePreferences(defaults, saved);
    if (saved.sources) {
      try {
        this.moveOutCredentials(saved.sources, preferences);
      } catch (err) {
        // Not worth refusing to start: config.json is left as it was and retried next time.
        console.warn(`Could not move keys out of config.json: ${(err as NodeJS.ErrnoException).code ?? (err as Error).name}`);
      }
    }
    return preferences;
  }

  /**
   * One-time cleanup of config files written by earlier versions, which held a copy of every
   * key. The credentials file wins; only fields it does not have at all are moved across.
   */
  private moveOutCredentials(saved: CredentialsMap, preferences: Preferences): void {
    const current = this.credentials.read();
    if (this.credentials.getError()) return; // keep the old copy until the file is readable

    const missing: CredentialsMap = {};
    let discards = false;
    for (const [id, fields] of Object.entries(saved)) {
      for (const [field, value] of Object.entries(fields) as Array<[keyof DataSourceCredentials, string]>) {
        const existing = current[id]?.[field];
        const fallback = DEFAULT_SETTINGS.sources[id]?.[field] ?? "";
        if (existing === undefined && value && value !== fallback) {
          missing[id] = { ...missing[id], [field]: value };
        } else if (existing !== undefined && value && value !== existing) {
          discards = true;
        }
      }
    }

    if (discards) this.keepOldConfig();
    this.credentials.update(missing);
    this.persist(preferences);
  }

  /** Saves the old config next to the credentials, so a discarded key can still be recovered. */
  private keepOldConfig(): void {
    this.credentials.saveCopy(this.configPath, "config-backup.json");
  }

  private persist(preferences: Preferences): void {
    fs.mkdirSync(path.dirname(this.configPath), { recursive: true });
    fs.writeFileSync(this.configPath, JSON.stringify(preferences, null, 2), "utf-8");
  }

  getSettings(): AppSettings {
    const sources = mergeSources(DEFAULT_SETTINGS.sources, this.credentials.read());
    const credentialsError = this.credentials.getError();
    return { ...this.preferences, sources, ...(credentialsError ? { credentialsError } : {}) };
  }

  getSourceCredentials(sourceId: string): DataSourceCredentials {
    return this.getSettings().sources[sourceId] ?? {};
  }

  /** Changes whenever the credentials file does, so sources know to re-read their keys. */
  credentialsVersion(): number {
    return this.credentials.version();
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    if (patch.sources) {
      // Only real changes reach the file: a form echoing defaults back must not rewrite it.
      const effective = this.getSettings().sources;
      const changes: CredentialsMap = {};
      for (const [id, fields] of Object.entries(patch.sources)) {
        for (const [field, value] of Object.entries(fields) as Array<[keyof DataSourceCredentials, string]>) {
          if (value !== (effective[id]?.[field] ?? "")) changes[id] = { ...changes[id], [field]: value };
        }
      }
      // Written first: if the file cannot be written, nothing else is changed either.
      this.credentials.update(changes);
    }
    this.preferences = mergePreferences(this.preferences, patch);
    this.persist(this.preferences);
    return this.getSettings();
  }
}
