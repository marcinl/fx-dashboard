import { Router } from "express";
import { parseIndicatorsParam } from "./candleRoutes.js";
import { UnknownPairError } from "../services/candleService.js";
import { ForecastUnavailableError } from "../services/forecastClient.js";
import type { ForecastService } from "../services/forecastService.js";
import { GRANULARITIES } from "../types.js";
import type { Granularity } from "../types.js";

export function forecastRoutes(forecastService: ForecastService): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const pair = String(req.query.pair ?? "");
    const granularity = String(req.query.granularity ?? "D") as Granularity;
    const horizon = Number(req.query.horizon ?? 30) || 30;

    if (!GRANULARITIES.includes(granularity)) {
      return res.status(400).json({ error: `Invalid granularity: ${granularity}` });
    }

    try {
      const indicators = parseIndicatorsParam(req.query.indicators as string | undefined);
      res.json(await forecastService.getForecast(pair, granularity, horizon, indicators));
    } catch (err) {
      if (err instanceof UnknownPairError) return res.status(404).json({ error: err.message });
      if (err instanceof ForecastUnavailableError) return res.status(503).json({ error: err.message });
      res.status(502).json({ error: (err as Error).message });
    }
  });

  return router;
}
