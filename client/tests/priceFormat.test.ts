import { describe, expect, it } from "vitest";
import { decimalsForMagnitude, formatPrice } from "../src/charts/priceFormat";

describe("decimalsForMagnitude", () => {
  it("uses 2 decimals for thousands-magnitude prices (dddd.dd)", () => {
    expect(decimalsForMagnitude(4155.9)).toBe(2);
  });

  it("uses 4 decimals for tens-magnitude prices (dd.dddd)", () => {
    expect(decimalsForMagnitude(14.4)).toBe(4);
  });

  it("uses 5 decimals for ones-magnitude prices", () => {
    expect(decimalsForMagnitude(1.4)).toBe(5);
  });

  it("allocates more decimals for sub-1 prices to preserve significant digits", () => {
    expect(decimalsForMagnitude(0.88)).toBe(6);
    expect(decimalsForMagnitude(0.00888399)).toBe(8);
  });
});

describe("formatPrice", () => {
  it("formats each magnitude with at least ~6 significant digits", () => {
    expect(formatPrice(4155.9)).toBe("4155.90");
    expect(formatPrice(14.4)).toBe("14.4000");
    expect(formatPrice(0.00888399)).toBe("0.00888399");
  });
});
