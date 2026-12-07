"""Timestral forecasting engine: pure functions + a small wrapper, no HTTP.

Kept separate from server.py so it can be tested with a tiny random model and
reused if the transport changes.
"""
from __future__ import annotations

import math
import os
import sys
from dataclasses import dataclass
from typing import Any, Mapping, Sequence

import numpy as np

DEFAULT_MODEL = "mistralai/Timestral-28M"
# Quantile levels the released checkpoints expose; the band edges we return.
LOWER_LEVEL = 0.1
UPPER_LEVEL = 0.9
INNER_LOWER_LEVEL = 0.25
INNER_UPPER_LEVEL = 0.75


def _with_optional_src() -> None:
    """Allow pointing at a Timestral checkout instead of an installed package."""
    src = os.environ.get("TIMESTRAL_SRC")
    if src and src not in sys.path:
        sys.path.insert(0, src)


def nearest_quantile(result: Any, level: float) -> np.ndarray:
    """Quantile at the model level closest to `level` (exact match is not guaranteed across checkpoints)."""
    nearest = min(result.quantile_levels, key=lambda q: abs(q - level))
    return np.asarray(result.quantile(nearest))


def nulls_to_nan(values: Sequence[float | None]) -> np.ndarray:
    return np.array([math.nan if v is None else v for v in values], dtype=np.float32)


@dataclass
class ForecastResult:
    model: str
    median: list[float]
    lower: list[float]
    upper: list[float]
    inner_lower: list[float]
    inner_upper: list[float]


class Engine:
    def __init__(self, forecaster: Any, model_name: str, max_context: int | None = None):
        self.forecaster = forecaster
        self.model_name = model_name
        self.max_context = max_context

    @classmethod
    def from_env(cls) -> "Engine":
        _with_optional_src()
        from timestral import TimestralForecaster  # imported late so TIMESTRAL_SRC applies

        model = os.environ.get("TIMESTRAL_MODEL", DEFAULT_MODEL)
        offline = os.environ.get("TIMESTRAL_OFFLINE") == "1"
        if offline:
            os.environ["HF_HUB_OFFLINE"] = "1"
        device = os.environ.get("TIMESTRAL_DEVICE") or _default_device()
        forecaster = TimestralForecaster.from_pretrained(
            model,
            device=device,
            cache_dir=os.environ.get("TIMESTRAL_CACHE_DIR") or None,
            local_files_only=offline,
        )
        return cls(forecaster, model)

    def forecast(
        self,
        context: Sequence[float | None],
        covariates: Mapping[str, Sequence[float | None]],
        horizon: int,
    ) -> ForecastResult:
        if horizon < 1:
            raise ValueError("horizon must be >= 1")
        target = nulls_to_nan(context)
        if target.size == 0 or np.isnan(target).all():
            raise ValueError("context is empty")

        past = None
        if covariates:
            rows = []
            for name, values in covariates.items():
                row = nulls_to_nan(values)
                if row.size != target.size:
                    raise ValueError(f"covariate '{name}' has length {row.size}, expected {target.size}")
                rows.append(row)
            past = np.stack(rows)[None, :, :]  # (1, C, T)

        result = self.forecaster.forecast(
            target[None, None, :],  # (1, 1, T)
            prediction_length=horizon,
            past_covariates=past,
            symmetric_averaging=False,  # halves latency; fine for an interactive overlay
        )
        return ForecastResult(
            model=self.model_name,
            median=np.asarray(result.median)[0, 0].astype(float).tolist(),
            lower=nearest_quantile(result, LOWER_LEVEL)[0, 0].astype(float).tolist(),
            upper=nearest_quantile(result, UPPER_LEVEL)[0, 0].astype(float).tolist(),
            inner_lower=nearest_quantile(result, INNER_LOWER_LEVEL)[0, 0].astype(float).tolist(),
            inner_upper=nearest_quantile(result, INNER_UPPER_LEVEL)[0, 0].astype(float).tolist(),
        )


def _default_device() -> str:
    """CUDA if present, else CPU.

    MPS is deliberately never auto-selected: stock Timestral 1.0.0 converts inputs
    to float64 (scaler.py), which Apple's MPS backend does not support. It works
    with a locally patched Timestral but is no faster than CPU for small models.
    """
    import torch

    return "cuda" if torch.cuda.is_available() else "cpu"
