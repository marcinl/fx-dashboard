import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CredentialStore, CredentialsFileError } from "../src/config/credentials.js";

let dir: string;
let file: string;
const write = (content: unknown) => fs.writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
const onDisk = () => JSON.parse(fs.readFileSync(file, "utf-8"));
const backups = () => fs.readdirSync(dir).filter((f) => f.startsWith("credentials-backup.json.")).sort();
const fixedClock = () => new Date(2026, 11, 12, 23, 15, 0);

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "fx-cred-"));
  file = path.join(dir, "credentials.json");
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("CredentialStore", () => {
  it("returns nothing, without throwing, when the file is missing", () => {
    expect(new CredentialStore(file).read()).toEqual({});
    expect(new CredentialStore(file).getError()).toBeUndefined();
  });

  it("picks up edits made to the file", () => {
    write({ oanda: { apiKey: "one" } });
    const store = new CredentialStore(file);
    const before = store.version();
    write({ oanda: { apiKey: "second" } });
    expect(store.read().oanda.apiKey).toBe("second");
    expect(store.version()).toBeGreaterThan(before);
  });

  it("backs the file up before writing, keeping other entries", () => {
    write({ oanda: { apiKey: "old", accountId: "acc" }, custom: { apiKey: "keep" } });
    const store = new CredentialStore(file, fixedClock);

    expect(store.update({ oanda: { apiKey: "new" } })).toBe(true);

    expect(onDisk()).toEqual({ oanda: { apiKey: "new", accountId: "acc" }, custom: { apiKey: "keep" } });
    expect(backups()).toEqual(["credentials-backup.json.2026-12-12_23-15-00"]);
    const backup = path.join(dir, backups()[0]);
    expect(JSON.parse(fs.readFileSync(backup, "utf-8")).oanda.apiKey).toBe("old");
    expect(fs.statSync(backup).mode & 0o777).toBe(0o600);
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
  });

  it("does not overwrite an earlier backup made in the same second", () => {
    write({ oanda: { apiKey: "a" } });
    const store = new CredentialStore(file, fixedClock);
    store.update({ oanda: { apiKey: "b" } });
    store.update({ oanda: { apiKey: "c" } });
    expect(backups()).toEqual([
      "credentials-backup.json.2026-12-12_23-15-00",
      "credentials-backup.json.2026-12-12_23-15-00-1",
    ]);
  });

  it("writes nothing when no value differs", () => {
    write({ oanda: { apiKey: "same" } });
    expect(new CredentialStore(file).update({ oanda: { apiKey: "same" } })).toBe(false);
    expect(backups()).toEqual([]);
  });

  it("creates the file, with no backup, when there was none", () => {
    new CredentialStore(file).update({ oanda: { apiKey: "first" } });
    expect(onDisk()).toEqual({ oanda: { apiKey: "first" } });
    expect(backups()).toEqual([]);
  });

  it("keeps the last good values and refuses to overwrite a broken file", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    write({ oanda: { apiKey: "good" } });
    const store = new CredentialStore(file);
    store.read();
    write('{"oanda": {"apiKey": "half-typed');

    expect(store.read().oanda.apiKey).toBe("good");
    expect(store.getError()).toMatch(/not valid JSON/);
    expect(store.getError()).not.toContain("half-typed");
    expect(() => store.update({ oanda: { apiKey: "x" } })).toThrow(CredentialsFileError);
    expect(fs.readFileSync(file, "utf-8")).toContain("half-typed");
  });
});
