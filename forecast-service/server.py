"""Minimal HTTP sidecar around Timestral (stdlib only).

POST /forecast  {"context": [...], "covariates": {"name": [...]}, "horizon": N}
             -> {"model", "median", "lower", "upper" (p10/p90), "innerLower", "innerUpper" (p25/p75)}
GET  /health    -> {"ok": true, "model": "..."}

Configuration (environment variables):
  TIMESTRAL_MODEL      HF repo id or local directory (default mistralai/Timestral-28M)
  TIMESTRAL_SRC        optional path to a Timestral checkout if it is not installed
  TIMESTRAL_CACHE_DIR  where Hugging Face downloads weights
  TIMESTRAL_OFFLINE    "1" = never touch the network (model must be local/cached)
  TIMESTRAL_DEVICE     cpu | cuda | mps (default: cuda if available, else cpu; stock Timestral 1.0.0 fails on mps, see README)
  FORECAST_HOST/PORT   bind address (default 127.0.0.1:4174)
"""
from __future__ import annotations

import json
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from engine import Engine

MAX_BODY_BYTES = 32 * 1024 * 1024


def make_handler(engine: Engine):
    # One forward pass at a time: torch inference is not worth interleaving.
    lock = threading.Lock()

    class Handler(BaseHTTPRequestHandler):
        def _send(self, status: int, payload: dict) -> None:
            body = json.dumps(payload).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self) -> None:  # noqa: N802
            if self.path == "/health":
                self._send(200, {"ok": True, "model": engine.model_name})
            else:
                self._send(404, {"error": "not found"})

        def do_POST(self) -> None:  # noqa: N802
            if self.path != "/forecast":
                return self._send(404, {"error": "not found"})
            length = int(self.headers.get("Content-Length", 0))
            if length <= 0 or length > MAX_BODY_BYTES:
                return self._send(400, {"error": "invalid body size"})
            try:
                request = json.loads(self.rfile.read(length))
                with lock:
                    result = engine.forecast(
                        request["context"], request.get("covariates") or {}, int(request["horizon"])
                    )
            except (KeyError, ValueError, TypeError) as err:
                return self._send(400, {"error": str(err)})
            except Exception as err:  # model failures should not kill the server
                return self._send(500, {"error": f"forecast failed: {err}"})
            self._send(200, {
                "model": result.model,
                "median": result.median,
                "lower": result.lower,
                "upper": result.upper,
                "innerLower": result.inner_lower,
                "innerUpper": result.inner_upper,
            })

        def log_message(self, fmt: str, *args) -> None:  # keep stdout quiet
            pass

    return Handler


def main() -> None:
    host = os.environ.get("FORECAST_HOST", "127.0.0.1")
    port = int(os.environ.get("FORECAST_PORT", "4174"))
    print("Loading Timestral model (first run downloads weights)...", flush=True)
    engine = Engine.from_env()
    server = ThreadingHTTPServer((host, port), make_handler(engine))
    print(f"Forecast service ({engine.model_name}) listening on http://{host}:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
