import "dotenv/config";
import http from "node:http";
import { createApp } from "./app.js";
import { ConfigStore } from "./config/configStore.js";
import { SourceRegistry } from "./sources/registry.js";
import { openDatabase } from "./db/database.js";
import { CandleRepository } from "./db/candleRepository.js";
import { EventRepository } from "./db/eventRepository.js";
import { CandleService } from "./services/candleService.js";
import { EventService } from "./services/eventService.js";
import { ForecastService } from "./services/forecastService.js";
import { HttpForecastClient } from "./services/forecastClient.js";
import { EventRegistry } from "./events/eventRegistry.js";
import { LocalEventSource } from "./events/localEventSource.js";
import { ConnectionStatusTracker } from "./services/connectionStatus.js";
import { RefreshScheduler } from "./services/refreshScheduler.js";
import { WsHub } from "./ws/wsHub.js";

const configStore = new ConfigStore();
const sourceRegistry = new SourceRegistry(configStore);
const db = openDatabase();
const repository = new CandleRepository(db);
const status = new ConnectionStatusTracker();
const candleService = new CandleService(sourceRegistry, repository, status);

const eventRepository = new EventRepository(db);
const eventRegistry = new EventRegistry();
eventRegistry.register(new LocalEventSource(eventRepository));
const eventService = new EventService(eventRegistry, eventRepository);

const forecastService = new ForecastService(candleService, new HttpForecastClient());

let scheduler: RefreshScheduler | undefined;

const app = createApp({
  configStore,
  sourceRegistry,
  candleService,
  status,
  eventService,
  forecastService,
  getScheduler: () => scheduler,
  serveClient: true,
});

const server = http.createServer(app);
const wsHub = new WsHub(server);
scheduler = new RefreshScheduler(candleService, configStore, status, wsHub);
scheduler.start();

const port = Number(process.env.PORT ?? 4173);
server.listen(port, () => {
  console.log(`fx-dashboard listening on http://localhost:${port}`);
});

process.on("SIGINT", () => {
  scheduler?.stop();
  wsHub.close();
  server.close(() => process.exit(0));
});
