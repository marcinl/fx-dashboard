import { useEffect, useRef, useState } from "react";
import { formatPrice } from "../charts/priceFormat";

/** True for ~500ms right after `value` changes (and not on first mount). */
function useBlinkOnChange(value: number | undefined): boolean {
  const [flashing, setFlashing] = useState(false);
  const prevRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = value;
    if (prev !== undefined && value !== undefined && prev !== value) {
      setFlashing(true);
      const timer = setTimeout(() => setFlashing(false), 500);
      return () => clearTimeout(timer);
    }
  }, [value]);

  return flashing;
}

function PriceBox({ label, value, variant }: { label: string; value: number | undefined; variant: "buy" | "sell" }) {
  const flashing = useBlinkOnChange(value);
  if (value === undefined) return null;

  const formatted = formatPrice(value);
  const splitAt = Math.max(0, formatted.length - 2);
  const head = formatted.slice(0, splitAt);
  const tail = formatted.slice(splitAt);

  return (
    <div className={`price-box price-box-${variant}${flashing ? " price-box-flash" : ""}`}>
      <span className="price-box-label">{label}</span>
      <span className="price-box-value">
        {head}
        <span className="price-box-tail">{tail}</span>
      </span>
    </div>
  );
}

export function BuySellPanel({ bid, ask }: { bid: number | undefined; ask: number | undefined }) {
  if (bid === undefined && ask === undefined) return null;
  return (
    <div className="buy-sell-panel">
      <PriceBox label="SELL" value={bid} variant="sell" />
      <PriceBox label="BUY" value={ask} variant="buy" />
    </div>
  );
}
