import type { DatabaseSync } from "node:sqlite";
import type { Candle, Granularity } from "../types.js";
import { GRANULARITIES, GRANULARITY_SECONDS } from "../types.js";

/**
 * SQLite-backed candle cache. Serves two purposes:
 *  1. Persist historical candles fetched from sources that natively provide
 *     OHLC history (e.g. OANDA), so restarts don't require refetching.
 *  2. Be the *only* source of history for sources that don't provide OHLC
 *     candles at all (e.g. CoinMarketCap): appendTick() buckets each polled
 *     price into every granularity's current candle, building up real
 *     history over time.
 */
export class CandleRepository {
  constructor(private db: DatabaseSync) {}

  upsertCandles(pair: string, granularity: Granularity, candles: Candle[]): void {
    if (candles.length === 0) return;
    const stmt = this.db.prepare(`
      INSERT INTO candles (pair, granularity, time, open, high, low, close, volume)
      VALUES (@pair, @granularity, @time, @open, @high, @low, @close, @volume)
      ON CONFLICT(pair, granularity, time) DO UPDATE SET
        open = excluded.open,
        high = excluded.high,
        low = excluded.low,
        close = excluded.close,
        volume = excluded.volume
    `);
    this.db.exec("BEGIN");
    try {
      for (const c of candles) {
        stmt.run({
          pair,
          granularity,
          time: c.time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          volume: c.volume ?? 0,
        });
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  getCandles(pair: string, granularity: Granularity, count: number): Candle[] {
    const rows = this.db
      .prepare(
        `SELECT time, open, high, low, close, volume FROM candles
         WHERE pair = ? AND granularity = ?
         ORDER BY time DESC LIMIT ?`,
      )
      .all(pair, granularity, count) as unknown as Candle[];
    return rows.reverse();
  }

  /** Buckets a live tick into the current candle of every granularity, or only of those given. */
  appendTick(pair: string, time: number, price: number, granularities: Granularity[] = GRANULARITIES): void {
    this.db.exec("BEGIN");
    try {
      for (const granularity of granularities) {
        const bucketSeconds = GRANULARITY_SECONDS[granularity];
        const bucketStart = Math.floor(time / bucketSeconds) * bucketSeconds;
        const existing = this.db
          .prepare(`SELECT high, low FROM candles WHERE pair = ? AND granularity = ? AND time = ?`)
          .get(pair, granularity, bucketStart) as unknown as { high: number; low: number } | undefined;

        if (existing) {
          this.db
            .prepare(
              `UPDATE candles SET high = ?, low = ?, close = ?
               WHERE pair = ? AND granularity = ? AND time = ?`,
            )
            .run(Math.max(existing.high, price), Math.min(existing.low, price), price, pair, granularity, bucketStart);
        } else {
          this.db
            .prepare(
              `INSERT INTO candles (pair, granularity, time, open, high, low, close, volume)
               VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
            )
            .run(pair, granularity, bucketStart, price, price, price, price);
        }
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }
}
