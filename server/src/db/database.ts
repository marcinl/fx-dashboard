import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const DATA_DIR = process.env.FX_DASHBOARD_DATA_DIR ?? path.resolve(process.cwd(), "data");

/**
 * Uses Node's built-in `node:sqlite` (no native module compilation required,
 * unlike better-sqlite3) so `npm install` stays zero-hassle across Node
 * versions/platforms for a personal-use package.
 */
export function openDatabase(filename = "candles.sqlite3"): DatabaseSync {
  const isInMemory = filename === ":memory:";
  if (!isInMemory) fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(isInMemory ? filename : path.join(DATA_DIR, filename));
  if (!isInMemory) db.exec("PRAGMA journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS candles (
      pair TEXT NOT NULL,
      granularity TEXT NOT NULL,
      time INTEGER NOT NULL,
      open REAL NOT NULL,
      high REAL NOT NULL,
      low REAL NOT NULL,
      close REAL NOT NULL,
      volume REAL NOT NULL DEFAULT 0,
      PRIMARY KEY (pair, granularity, time)
    );
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      pair TEXT NOT NULL,
      time INTEGER NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      value REAL,
      url TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_events_pair_time ON events (pair, time);
  `);
  return db;
}
