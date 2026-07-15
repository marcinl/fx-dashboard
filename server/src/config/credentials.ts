import fs from "node:fs";
import path from "node:path";
import type { DataSourceCredentials } from "../types.js";

const CREDENTIALS_PATH =
  process.env.FX_DASHBOARD_CREDENTIALS_PATH ?? path.resolve(process.cwd(), "credentials", "credentials.json");

/**
 * Seed API keys/credentials read from a gitignored `credentials/credentials.json`
 * at the project root (see `examples/credentials/credentials.example.json` for
 * the shape). This is the only place secrets are allowed to enter the app -
 * nothing in source is ever hardcoded, so the repo is safe to publish. If the
 * file is missing (e.g. a fresh clone before it's been created), every source
 * just starts unconfigured and can be filled in later from the Settings tab.
 */
export function loadSeedCredentials(): Record<string, DataSourceCredentials> {
  try {
    const raw = fs.readFileSync(CREDENTIALS_PATH, "utf-8");
    return JSON.parse(raw) as Record<string, DataSourceCredentials>;
  } catch {
    return {};
  }
}
