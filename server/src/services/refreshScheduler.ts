import type { CandleService } from "./candleService.js";
import type { ConfigStore } from "../config/configStore.js";
import type { ConnectionStatusTracker } from "./connectionStatus.js";
import type { WsHub } from "../ws/wsHub.js";

/**
 * Polls the latest price of every enabled pair on a configurable interval
 * (default 10s) and broadcasts ticks + source status over WebSocket. The
 * interval restarts automatically whenever refreshIntervalSeconds changes in
 * settings.
 */
export class RefreshScheduler {
  private timer: NodeJS.Timeout | undefined;
  private statusUnsubscribe: (() => void) | undefined;

  constructor(
    private candleService: CandleService,
    private configStore: ConfigStore,
    private status: ConnectionStatusTracker,
    private wsHub: WsHub,
  ) {}

  start(): void {
    this.statusUnsubscribe = this.status.onChange((s) =>
      this.wsHub.broadcast({
        type: "status",
        sourceId: s.sourceId,
        ok: s.ok,
        message: s.message,
        lastCheckedAt: s.lastCheckedAt,
      }),
    );
    this.scheduleNext();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.statusUnsubscribe?.();
  }

  /** Call after settings change so the new interval/pair list takes effect immediately. */
  restart(): void {
    this.stop();
    this.start();
  }

  private scheduleNext(): void {
    const seconds = this.configStore.getSettings().refreshIntervalSeconds;
    this.timer = setTimeout(async () => {
      await this.tick();
      this.scheduleNext();
    }, Math.max(1, seconds) * 1000);
  }

  private async tick(): Promise<void> {
    const { enabledPairs } = this.configStore.getSettings();
    await Promise.allSettled(
      enabledPairs.map(async (symbol) => {
        const result = await this.candleService.refreshPair(symbol);
        this.wsHub.broadcast({
          type: "tick",
          pair: result.symbol,
          price: result.price,
          bid: result.bid,
          ask: result.ask,
          time: result.time,
        });
      }),
    );
  }
}
