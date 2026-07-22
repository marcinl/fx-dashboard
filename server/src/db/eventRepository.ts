import type { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import type { EventInput, MarketEvent } from "../types.js";

/**
 * SQLite-backed store for MarketEvents (trades, news releases, etc.) that get
 * plotted as markers on a pair's candlestick chart. This is the "local SQL
 * database" event source; events posted via POST /api/events land here.
 */
export class EventRepository {
  constructor(private db: DatabaseSync) {}

  /** Inserts a new event, or updates it in place if `input.id` already exists. */
  upsertEvent(input: EventInput): MarketEvent {
    const id = input.id ?? crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO events (id, pair, time, type, title, description, value, url)
         VALUES (@id, @pair, @time, @type, @title, @description, @value, @url)
         ON CONFLICT(id) DO UPDATE SET
           pair = excluded.pair,
           time = excluded.time,
           type = excluded.type,
           title = excluded.title,
           description = excluded.description,
           value = excluded.value,
           url = excluded.url`,
      )
      .run({
        id,
        pair: input.pair,
        time: input.time,
        type: input.type,
        title: input.title,
        description: input.description ?? null,
        value: input.value ?? null,
        url: input.url ?? null,
      });
    return { ...input, id, description: input.description, value: input.value, url: input.url };
  }

  getEvents(pair: string, from?: number, to?: number): MarketEvent[] {
    const lower = from ?? Number.MIN_SAFE_INTEGER;
    const upper = to ?? Number.MAX_SAFE_INTEGER;
    const rows = this.db
      .prepare(
        `SELECT id, pair, time, type, title, description, value, url FROM events
         WHERE pair = ? AND time >= ? AND time <= ?
         ORDER BY time ASC`,
      )
      .all(pair, lower, upper) as unknown as Array<{
      id: string;
      pair: string;
      time: number;
      type: string;
      title: string;
      description: string | null;
      value: number | null;
      url: string | null;
    }>;

    return rows.map((row) => ({
      id: row.id,
      pair: row.pair,
      time: row.time,
      type: row.type,
      title: row.title,
      description: row.description ?? undefined,
      value: row.value ?? undefined,
      url: row.url ?? undefined,
    }));
  }

  /** Returns true if a row was deleted. */
  deleteEvent(id: string): boolean {
    const result = this.db.prepare(`DELETE FROM events WHERE id = ?`).run(id);
    return Number(result.changes) > 0;
  }
}
