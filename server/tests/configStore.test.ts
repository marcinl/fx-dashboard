import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ConfigStore } from "../src/config/configStore.js";
import { CredentialStore } from "../src/config/credentials.js";
import { SourceRegistry } from "../src/sources/registry.js";
import type { OandaSource } from "../src/sources/oanda.js";

let dir: string;
let credFile: string;
let configFile: string;
const readJson = (f: string) => JSON.parse(fs.readFileSync(f, "utf-8"));
const writeJson = (f: string, v: unknown) => fs.writeFileSync(f, JSON.stringify(v));
const copies = (prefix: string) => fs.readdirSync(dir).filter((f) => f.startsWith(prefix));
const open = () => new ConfigStore(dir, new CredentialStore(credFile));

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "fx-config-"));
  credFile = path.join(dir, "credentials.json");
  configFile = path.join(dir, "config.json");
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("ConfigStore", () => {
  it("never writes keys to config.json", () => {
    writeJson(credFile, { oanda: { apiKey: "secret-key" } });
    const store = open();
    store.updateSettings({ refreshIntervalSeconds: 30 });

    expect(readJson(configFile).sources).toBeUndefined();
    expect(fs.readFileSync(configFile, "utf-8")).not.toContain("secret-key");
    expect(store.getSettings().sources.oanda.apiKey).toBe("secret-key");
  });

  it("writes a changed key to the credentials file, but not an echoed form", () => {
    writeJson(credFile, { oanda: { apiKey: "old" } });
    const store = open();

    store.updateSettings({ sources: store.getSettings().sources });
    expect(copies("credentials-backup.json.")).toHaveLength(0);
    expect(readJson(credFile)).toEqual({ oanda: { apiKey: "old" } });

    store.updateSettings({ sources: { oanda: { apiKey: "new" } } });
    expect(readJson(credFile).oanda.apiKey).toBe("new");
    expect(copies("credentials-backup.json.")).toHaveLength(1);
  });

  it("lets the credentials file win over keys left in an old config.json", () => {
    writeJson(credFile, { oanda: { apiKey: "current" } });
    writeJson(configFile, {
      refreshIntervalSeconds: 42,
      sources: { oanda: { apiKey: "stale" }, coinmarketcap: { apiKey: "only-in-config" } },
    });

    const settings = open().getSettings();

    expect(settings.refreshIntervalSeconds).toBe(42);
    expect(settings.sources.oanda.apiKey).toBe("current");
    expect(settings.sources.coinmarketcap.apiKey).toBe("only-in-config");
    expect(readJson(credFile).coinmarketcap.apiKey).toBe("only-in-config");
    expect(readJson(configFile).sources).toBeUndefined();
    expect(copies("config-backup.json.")).toHaveLength(1); // the discarded key is recoverable
  });

  it("leaves config.json alone while the credentials file is unreadable", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    fs.writeFileSync(credFile, "{broken");
    writeJson(configFile, { sources: { oanda: { apiKey: "only-copy" } } });

    const settings = open().getSettings();

    expect(settings.credentialsError).toMatch(/not valid JSON/);
    expect(readJson(configFile).sources.oanda.apiKey).toBe("only-copy");
  });

  it("gives sources a hand-edited key without a restart", () => {
    writeJson(credFile, { oanda: { apiKey: "first" } });
    const registry = new SourceRegistry(open());
    const apiKey = () => (registry.get("oanda") as OandaSource as unknown as { apiKey: string }).apiKey;
    expect(apiKey()).toBe("first");

    writeJson(credFile, { oanda: { apiKey: "second-key" } });
    expect(apiKey()).toBe("second-key");
  });
});
