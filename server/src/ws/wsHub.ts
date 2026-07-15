import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "node:http";

export type WsMessage =
  | { type: "tick"; pair: string; price: number; bid: number; ask: number; time: number }
  | { type: "status"; sourceId: string; ok: boolean; message?: string; lastCheckedAt: number };

/** Thin broadcast hub: every connected client receives every message (fine at this scale). */
export class WsHub {
  private wss: WebSocketServer;

  constructor(server: Server, path = "/ws") {
    this.wss = new WebSocketServer({ server, path });
  }

  broadcast(message: WsMessage): void {
    const payload = JSON.stringify(message);
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  close(): void {
    this.wss.close();
  }
}
