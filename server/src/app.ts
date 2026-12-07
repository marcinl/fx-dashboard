import express, { type Express } from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ConfigStore } from "./config/configStore.js";
import type { SourceRegistry } from "./sources/registry.js";
import type { CandleService } from "./services/candleService.js";
import type { ConnectionStatusTracker } from "./services/connectionStatus.js";
import type { RefreshScheduler } from "./services/refreshScheduler.js";
import type { EventService } from "./services/eventService.js";
import type { ForecastService } from "./services/forecastService.js";
import { pairsRoutes } from "./routes/pairsRoutes.js";
import { candleRoutes } from "./routes/candleRoutes.js";
import { settingsRoutes } from "./routes/settingsRoutes.js";
import { statusRoutes, refreshRoutes } from "./routes/statusRoutes.js";
import { eventRoutes } from "./routes/eventRoutes.js";
import { forecastRoutes } from "./routes/forecastRoutes.js";

export interface AppDependencies {
  configStore: ConfigStore;
  sourceRegistry: SourceRegistry;
  candleService: CandleService;
  status: ConnectionStatusTracker;
  eventService: EventService;
  forecastService: ForecastService;
  /** Lazy accessor so the app can be created before the scheduler exists (it needs the HTTP server, which needs the app). */
  getScheduler: () => RefreshScheduler | undefined;
  /** Serve the built client SPA (skipped in tests / dev, where Vite serves it). */
  serveClient?: boolean;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp(deps: AppDependencies): Express {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.use("/api/pairs", pairsRoutes());
  app.use("/api/candles", candleRoutes(deps.candleService));
  app.use("/api/settings", settingsRoutes(deps.configStore, deps.sourceRegistry, deps.getScheduler));
  app.use("/api/status", statusRoutes(deps.status));
  app.use("/api/refresh", refreshRoutes(deps.candleService, deps.configStore));
  app.use("/api/events", eventRoutes(deps.eventService));
  app.use("/api/forecast", forecastRoutes(deps.forecastService));

  if (deps.serveClient) {
    const clientDir = path.resolve(__dirname, "../client");
    app.use(express.static(clientDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(clientDir, "index.html"));
    });
  }

  return app;
}
