import { Router } from "express";
import type { EventService } from "../services/eventService.js";
import type { EventInput } from "../types.js";

function parseEventInput(body: unknown): EventInput | { error: string } {
  if (typeof body !== "object" || body === null) return { error: "Request body must be a JSON object" };
  const b = body as Record<string, unknown>;

  if (typeof b.pair !== "string" || b.pair.trim() === "") return { error: "'pair' is required" };
  if (typeof b.time !== "number" || !Number.isFinite(b.time)) return { error: "'time' must be a unix-seconds number" };
  if (typeof b.type !== "string" || b.type.trim() === "") return { error: "'type' is required" };
  if (typeof b.title !== "string" || b.title.trim() === "") return { error: "'title' is required" };
  if (b.description !== undefined && typeof b.description !== "string") return { error: "'description' must be a string" };
  if (b.value !== undefined && typeof b.value !== "number") return { error: "'value' must be a number" };
  if (b.url !== undefined && typeof b.url !== "string") return { error: "'url' must be a string" };
  if (b.id !== undefined && typeof b.id !== "string") return { error: "'id' must be a string" };

  return {
    id: b.id as string | undefined,
    pair: b.pair,
    time: b.time,
    type: b.type,
    title: b.title,
    description: b.description as string | undefined,
    value: b.value as number | undefined,
    url: b.url as string | undefined,
  };
}

export function eventRoutes(eventService: EventService): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const pair = String(req.query.pair ?? "");
    if (!pair) return res.status(400).json({ error: "'pair' query parameter is required" });
    const from = req.query.from !== undefined ? Number(req.query.from) : undefined;
    const to = req.query.to !== undefined ? Number(req.query.to) : undefined;

    try {
      const events = await eventService.getEvents(pair, from, to);
      res.json(events);
    } catch (err) {
      res.status(502).json({ error: (err as Error).message });
    }
  });

  router.post("/", (req, res) => {
    const parsed = parseEventInput(req.body);
    if ("error" in parsed) return res.status(400).json({ error: parsed.error });
    const event = eventService.createEvent(parsed);
    res.status(201).json(event);
  });

  router.delete("/:id", (req, res) => {
    const deleted = eventService.deleteEvent(req.params.id);
    if (!deleted) return res.status(404).json({ error: `No event with id ${req.params.id}` });
    res.status(204).send();
  });

  return router;
}
