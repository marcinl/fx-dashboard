import type { PriceTick, SourceConnectionStatus } from "../types";

type TickHandler = (tick: PriceTick) => void;
type StatusHandler = (status: SourceConnectionStatus) => void;

/** Auto-reconnecting WebSocket client broadcasting price ticks and source status. */
export class DashboardSocket {
  private ws: WebSocket | undefined;
  private tickHandlers = new Set<TickHandler>();
  private statusHandlers = new Set<StatusHandler>();
  private reconnectDelay = 1000;

  connect(): void {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    this.ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

    this.ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data as string);
        if (message.type === "tick") {
          this.tickHandlers.forEach((h) => h(message));
        } else if (message.type === "status") {
          this.statusHandlers.forEach((h) => h(message));
        }
      } catch {
        // ignore malformed messages
      }
    };

    this.ws.onclose = () => {
      setTimeout(() => this.connect(), this.reconnectDelay);
      this.reconnectDelay = Math.min(this.reconnectDelay * 1.5, 15000);
    };

    this.ws.onopen = () => {
      this.reconnectDelay = 1000;
    };
  }

  onTick(handler: TickHandler): () => void {
    this.tickHandlers.add(handler);
    return () => this.tickHandlers.delete(handler);
  }

  onStatus(handler: StatusHandler): () => void {
    this.statusHandlers.add(handler);
    return () => this.statusHandlers.delete(handler);
  }

  close(): void {
    this.ws?.close();
  }
}
