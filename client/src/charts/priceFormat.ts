/**
 * Decimal places needed so a price shows roughly 6 significant digits,
 * regardless of magnitude: thousands -> dddd.dd, tens -> dd.dddd, sub-1
 * values (e.g. JPY/AUD ~ 0.0089) get progressively more decimals so their
 * leading zeros don't eat into the significant digits shown.
 */
export function decimalsForMagnitude(price: number): number {
  if (!Number.isFinite(price) || price === 0) return 2;
  const magnitude = Math.floor(Math.log10(Math.abs(price)));
  return Math.min(10, Math.max(0, 5 - magnitude));
}

export function formatPrice(price: number): string {
  if (!Number.isFinite(price)) return "";
  return price.toFixed(decimalsForMagnitude(price));
}
