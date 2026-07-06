import { Router } from "express";
import type { ConfigStore } from "../config/configStore.js";
import type { SourceRegistry } from "../sources/registry.js";
import type { RefreshScheduler } from "../services/refreshScheduler.js";
import type { AppSettings } from "../types.js";

export function settingsRoutes(
  configStore: ConfigStore,
  sourceRegistry: SourceRegistry,
  getScheduler: () => RefreshScheduler | undefined,
): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    res.json(configStore.getSettings());
  });

  router.put("/", (req, res) => {
    const patch = req.body as Partial<AppSettings>;
    const updated = configStore.updateSettings(patch);
    sourceRegistry.reconfigure();
    getScheduler()?.restart();
    res.json(updated);
  });

  return router;
}
