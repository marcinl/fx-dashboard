import { Router } from "express";
import type { CandleService } from "../services/candleService.js";
import { UnknownPairError } from "../services/candleService.js";
import { GRANULARITIES } from "../types.js";
import type { Granularity, IndicatorId, IndicatorPlacement } from "../types.js";
import { computeIndicator } from "../indicators/index.js";

const INDICATOR_IDS: IndicatorId[] = ["ROC", "WILLIAMS_R", "RSI", "STDDEV"];

function parseIndicatorsParam(raw: string | undefined): Array<{ id: IndicatorId; placement: IndicatorPlacement }> {
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [idRaw, placementRaw] = entry.split(":");
      const id = idRaw as IndicatorId;
      const placement = (placementRaw as IndicatorPlacement) ?? "pane";
      return { id, placement };
    })
    .filter((e) => INDICATOR_IDS.includes(e.id));
}

export function candleRoutes(candleService: CandleService): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const pair = String(req.query.pair ?? "");
    const granularity = String(req.query.granularity ?? "M5") as Granularity;
    const count = Math.min(Number(req.query.count ?? 300) || 300, 5000);

    if (!GRANULARITIES.includes(granularity)) {
      return res.status(400).json({ error: `Invalid granularity: ${granularity}` });
    }

    try {
      const candles = await candleService.getCandles(pair, granularity, count);
      const requested = parseIndicatorsParam(req.query.indicators as string | undefined);
      const indicators = requested.map(({ id, placement }) => computeIndicator(id, candles, placement));
      res.json({ pair, granularity, candles, indicators });
    } catch (err) {
      if (err instanceof UnknownPairError) {
        return res.status(404).json({ error: err.message });
      }
      res.status(502).json({ error: (err as Error).message });
    }
  });

  return router;
}
