import { Router } from "express";
import { PAIR_DEFINITIONS } from "../config/defaults.js";

export function pairsRoutes(): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    res.json(
      PAIR_DEFINITIONS.map((p) => ({
        symbol: p.symbol,
        base: p.base,
        quote: p.quote,
        assetClass: p.assetClass,
        sourceId: p.sourceId,
      })),
    );
  });

  return router;
}
