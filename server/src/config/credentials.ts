import fs from "node:fs";
import path from "node:path";
import type { DataSourceCredentials } from "../types.js";

export type CredentialsMap = Record<string, DataSourceCredentials>;

export class CredentialsFileError extends Error {}

const DEFAULT_PATH = () =>
  process.env.FX_DASHBOARD_CREDENTIALS_PATH ?? path.resolve(process.cwd(), "credentials", "credentials.json");

/** Local time, safe in file names: 2026-12-12_23-15-00. */
function stamp(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}` +
    `_${p(date.getHours())}-${p(date.getMinutes())}-${p(date.getSeconds())}`
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The only place API keys live: a gitignored `credentials/credentials.json`
 * (see `examples/credentials/credentials.example.json` for the shape). The
 * file is re-read whenever it changes on disk, and every write made by the app
 * is preceded by a timestamped backup next to it.
 */
export class CredentialStore {
  private cache: CredentialsMap = {};
  private signature = "";
  private error: string | undefined;
  private changes = 0;

  constructor(
    private filePath: string = DEFAULT_PATH(),
    private now: () => Date = () => new Date(),
  ) {}

  /**
   * Current file contents. A missing or unreadable file keeps the last good values, so a
   * half-saved edit does not disconnect every source.
   */
  read(): CredentialsMap {
    let signature: string;
    try {
      const s = fs.statSync(this.filePath);
      signature = `${s.mtimeMs}:${s.size}:${s.ino}`;
    } catch {
      return this.cache;
    }
    if (signature === this.signature) return this.cache;
    this.signature = signature;

    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(this.filePath, "utf-8"));
      if (!isRecord(parsed)) throw new Error("expected a JSON object");
      this.cache = parsed as CredentialsMap;
      this.error = undefined;
      this.changes++;
    } catch {
      // The parser's message can quote file content, so it is deliberately not included.
      this.error = `${this.filePath} is not valid JSON. It has not been changed; fix it to apply new credentials.`;
      console.warn(this.error);
    }
    return this.cache;
  }

  /** Increases each time new contents are picked up. */
  version(): number {
    this.read();
    return this.changes;
  }

  getError(): string | undefined {
    this.read();
    return this.error;
  }

  /** Merges the given fields into the file. Returns false, writing nothing, if no value differs. */
  update(patch: CredentialsMap): boolean {
    const current = this.read();
    if (this.error) throw new CredentialsFileError(this.error);

    const next: CredentialsMap = structuredClone(current);
    let changed = false;
    for (const [sourceId, fields] of Object.entries(patch)) {
      for (const [field, value] of Object.entries(fields) as Array<[keyof DataSourceCredentials, string]>) {
        if (next[sourceId]?.[field] === value) continue;
        next[sourceId] = { ...next[sourceId], [field]: value };
        changed = true;
      }
    }
    if (!changed) return false;

    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(this.filePath)) this.saveCopy(this.filePath, "credentials-backup.json");

    const temp = `${this.filePath}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, { encoding: "utf-8", mode: 0o600 });
    fs.renameSync(temp, this.filePath);
    this.read();
    return true;
  }

  /** Copies any file into the credentials folder under a timestamped name, readable only by the owner. */
  saveCopy(source: string, name: string): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const base = path.join(dir, `${name}.${stamp(this.now())}`);
    let target = base;
    // Two writes within one second must not overwrite the older backup.
    for (let n = 1; fs.existsSync(target); n++) target = `${base}-${n}`;
    fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(target, 0o600);
  }
}
