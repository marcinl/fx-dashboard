import { describe, expect, it } from "vitest";
import { changedSources } from "../src/store/changedSources";

describe("changedSources", () => {
  const loaded = { oanda: { apiKey: "a", accountId: "1" }, coinmarketcap: { apiKey: "c" } };

  it("is empty when nothing was edited", () => {
    expect(changedSources(loaded, structuredClone(loaded))).toEqual({});
  });

  it("holds only the edited fields, including a cleared one", () => {
    const edited = { oanda: { apiKey: "b", accountId: "1" }, coinmarketcap: { apiKey: "" } };
    expect(changedSources(loaded, edited)).toEqual({ oanda: { apiKey: "b" }, coinmarketcap: { apiKey: "" } });
  });
});
