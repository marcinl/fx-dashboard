import { describe, expect, it } from "vitest";
import { loadControlsOpen, saveControlsOpen } from "../src/store/controlsPanelPrefs";

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe("controls panel preference", () => {
  it("is closed until the user opens it", () => {
    expect(loadControlsOpen(memory())).toBe(false);
  });

  it("remembers the last state", () => {
    const storage = memory();
    saveControlsOpen(true, storage);
    expect(loadControlsOpen(storage)).toBe(true);
    saveControlsOpen(false, storage);
    expect(loadControlsOpen(storage)).toBe(false);
  });

  it("copes with storage that throws", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadControlsOpen(blocked)).toBe(false);
    expect(() => saveControlsOpen(true, blocked)).not.toThrow();
  });
});
