import type { SourceConnectionStatus } from "../types.js";

export type StatusListener = (status: SourceConnectionStatus) => void;

/** In-memory tracker of the last known health of each configured data source. */
export class ConnectionStatusTracker {
  private statuses = new Map<string, SourceConnectionStatus>();
  private listeners = new Set<StatusListener>();

  report(sourceId: string, ok: boolean, message?: string): void {
    const status: SourceConnectionStatus = { sourceId, ok, message, lastCheckedAt: Date.now() };
    this.statuses.set(sourceId, status);
    for (const listener of this.listeners) listener(status);
  }

  get(sourceId: string): SourceConnectionStatus | undefined {
    return this.statuses.get(sourceId);
  }

  all(): SourceConnectionStatus[] {
    return Array.from(this.statuses.values());
  }

  onChange(listener: StatusListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
