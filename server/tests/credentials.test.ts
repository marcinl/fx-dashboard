import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import { loadSeedCredentials } from "../src/config/credentials.js";

describe("loadSeedCredentials", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("parses credentials.json when present", () => {
    vi.spyOn(fs, "readFileSync").mockReturnValue(
      JSON.stringify({ oanda: { apiKey: "secret", accountId: "acc", environment: "demo" } }),
    );
    expect(loadSeedCredentials()).toEqual({
      oanda: { apiKey: "secret", accountId: "acc", environment: "demo" },
    });
  });

  it("returns an empty object when the file is missing, instead of throwing", () => {
    vi.spyOn(fs, "readFileSync").mockImplementation(() => {
      throw new Error("ENOENT: no such file");
    });
    expect(loadSeedCredentials()).toEqual({});
  });
});
