import { Router } from "express";
import type { ConfigStore } from "../config/configStore.js";
import { CredentialsFileError } from "../config/credentials.js";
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
    let updated: AppSettings;
    try {
      updated = configStore.updateSettings(patch);
    } catch (err) {
      const known = err instanceof CredentialsFileError;
      if (!known) console.error("Saving settings failed:", (err as NodeJS.ErrnoException).code ?? (err as Error).name);
      res.status(known ? 409 : 500).json({ error: known ? err.message : "Saving settings failed" });
      return;
    }
    sourceRegistry.reconfigure();
    getScheduler()?.restart();
    res.json(updated);
  });

  return router;
}
