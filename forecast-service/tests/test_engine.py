"""Engine/server tests using a tiny randomly initialised model: no download, no network."""
import json
import math
import sys
import threading
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from engine import Engine, nulls_to_nan  # noqa: E402
from server import make_handler  # noqa: E402
from timestral import TimestralConfig, TimestralForecaster, TimestralModel  # noqa: E402

KNOTS = (0.05, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 0.95)


def tiny_engine() -> Engine:
    config = TimestralConfig(
        patch_size=8, d_model=32, num_heads=4, mlp_hidden_dim=64,
        block_schedule=("time", "time_variate", "time", "time_variate"),
        quantile_knots=KNOTS, block_size=4, context_length=256,
    )
    torch.manual_seed(0)
    model = TimestralModel(config)
    for p in model.parameters():
        torch.nn.init.normal_(p, std=0.05)
    return Engine(TimestralForecaster(model.eval()), "tiny-test")


def prices(n: int) -> list[float]:
    return [100 + math.sin(i / 7) * 3 + i * 0.02 for i in range(n)]


def test_nulls_become_nan():
    out = nulls_to_nan([1.0, None, 3.0])
    assert math.isnan(out[1]) and out[2] == 3.0


def test_forecast_shapes_finite_and_ordered_with_covariates():
    n, h = 120, 12
    covariates = {"trend": [None] * 30 + [0.1 * i for i in range(n - 30)], "adx": prices(n)}
    result = tiny_engine().forecast(prices(n), covariates, h)
    assert len(result.median) == len(result.lower) == len(result.upper) == h
    assert all(math.isfinite(v) for v in result.median + result.lower + result.upper)
    assert all(lo <= m <= up for lo, m, up in zip(result.lower, result.median, result.upper))
    assert all(
        lo <= il <= m <= iu <= up
        for lo, il, m, iu, up in zip(result.lower, result.inner_lower, result.median, result.inner_upper, result.upper)
    )


def test_forecast_works_without_covariates():
    assert len(tiny_engine().forecast(prices(80), {}, 5).median) == 5


def test_misaligned_covariate_is_rejected():
    with pytest.raises(ValueError, match="length"):
        tiny_engine().forecast(prices(80), {"bad": [1.0] * 10}, 5)


def test_http_roundtrip_and_validation():
    engine = tiny_engine()
    server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(engine))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    try:
        body = json.dumps({"context": prices(80), "covariates": {"c": [None] + prices(79)}, "horizon": 4}).encode()
        req = urllib.request.Request(f"{base}/forecast", data=body, headers={"Content-Type": "application/json"})
        data = json.load(urllib.request.urlopen(req))
        assert data["model"] == "tiny-test" and len(data["median"]) == 4
        assert len(data["innerLower"]) == len(data["innerUpper"]) == 4

        bad = urllib.request.Request(f"{base}/forecast", data=b'{"context": [1,2,3]}')
        with pytest.raises(urllib.error.HTTPError) as err:
            urllib.request.urlopen(bad)
        assert err.value.code == 400
    finally:
        server.shutdown()
