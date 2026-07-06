import { Router } from "express";
import type { ConnectionStatusTracker } from "../services/connectionStatus.js";
import type { CandleService } from "../services/candleService.js";
import { UnknownPairError } from "../services/candleService.js";
import type { ConfigStore } from "../config/configStore.js";

export function statusRoutes(status: ConnectionStatusTracker): Router {
  const router = Router();
  router.get("/", (_req, res) => {
    res.json(status.all());
  });
  return router;
}

export function refreshRoutes(candleService: CandleService, configStore: ConfigStore): Router {
  const router = Router();

  router.post("/", async (req, res) => {
    const pair = req.query.pair ? String(req.query.pair) : undefined;
    const targets = pair ? [pair] : configStore.getSettings().enabledPairs;

    const results = await Promise.allSettled(targets.map((symbol) => candleService.refreshPair(symbol)));

    const ticks = results
      .filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof candleService.refreshPair>>> => r.status === "fulfilled")
      .map((r) => r.value);
    const errors = results
      .map((r, i) => (r.status === "rejected" ? { pair: targets[i], error: (r.reason as Error).message } : undefined))
      .filter(Boolean);

    if (pair && results[0]?.status === "rejected") {
      const reason = (results[0] as PromiseRejectedResult).reason;
      const statusCode = reason instanceof UnknownPairError ? 404 : 502;
      return res.status(statusCode).json({ error: reason.message });
    }

    res.json({ ticks, errors });
  });

  return router;
}
