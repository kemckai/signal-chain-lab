"""Exponential parameter smoother to eliminate zipper noise on continuous params."""

from __future__ import annotations

import asyncio
import math
import time
from collections.abc import Callable

from .protocol import DISCRETE_PARAMS, ParamKey

EmitCallback = Callable[[ParamKey, float], None]


class ParameterSmoother:
    """Smooths continuous pedal parameters at a steady high-rate tick while passing
    discrete controls (stomps and chain order) through immediately with zero lag.
    """

    def __init__(
        self,
        emit: EmitCallback,
        *,
        smooth_ms: float = 20.0,
        tick_hz: float = 100.0,
        snap_epsilon: float = 0.001,
    ) -> None:
        if smooth_ms < 0.0:
            raise ValueError("smooth_ms must be >= 0")
        if tick_hz <= 0.0:
            raise ValueError("tick_hz must be > 0")
        self._emit = emit
        self._tau_s = smooth_ms / 1000.0
        self._tick_interval_s = 1.0 / tick_hz
        self._snap_epsilon = snap_epsilon

        self._current: dict[ParamKey, float] = {}
        self._target: dict[ParamKey, float] = {}
        self._task: asyncio.Task[None] | None = None
        self._running = False

    @property
    def current_values(self) -> dict[ParamKey, float]:
        return dict(self._current)

    @property
    def target_values(self) -> dict[ParamKey, float]:
        return dict(self._target)

    def start(self) -> None:
        if self._running:
            return
        self._running = True
        if self._tau_s > 0.0:
            self._task = asyncio.create_task(self._loop(), name="scl-smoother")

    async def stop(self) -> None:
        self._running = False
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None

    def set_target(self, key: ParamKey, value: float) -> None:
        """Apply a new target value.

        - Discrete parameters (stomps, chain order) emit immediately.
        - First value seen for a continuous parameter emits immediately (instant initial sync).
        - Subsequent continuous changes glide smoothly toward target via step()/loop.
        """
        if key in DISCRETE_PARAMS or self._tau_s == 0.0 or key not in self._current:
            prev = self._current.get(key)
            self._current[key] = value
            self._target[key] = value
            if prev is None or abs(prev - value) > 1e-6:
                self._emit(key, value)
            return

        self._target[key] = value

    def apply_updates(self, updates: dict[ParamKey, float]) -> None:
        for key, value in updates.items():
            self.set_target(key, value)

    def flush_all(self) -> None:
        """Re-emit all current parameter values (e.g. right after Ableton reconnects)."""
        for key, value in self._current.items():
            self._emit(key, value)

    def step(self, dt_s: float) -> int:
        """Advance all active continuous ramps by dt_s seconds. Returns count emitted."""
        if self._tau_s <= 0.0 or dt_s <= 0.0:
            return 0

        alpha = 1.0 - math.exp(-dt_s / self._tau_s)
        emitted = 0

        for key, target in list(self._target.items()):
            if key in DISCRETE_PARAMS:
                continue
            current = self._current.get(key, target)
            diff = target - current
            if abs(diff) <= self._snap_epsilon:
                if current != target:
                    self._current[key] = target
                    self._emit(key, target)
                    emitted += 1
                continue

            next_val = current + diff * alpha
            if abs(target - next_val) <= self._snap_epsilon:
                next_val = target
            self._current[key] = next_val
            self._emit(key, next_val)
            emitted += 1

        return emitted

    async def _loop(self) -> None:
        last = time.monotonic()
        while self._running:
            await asyncio.sleep(self._tick_interval_s)
            now = time.monotonic()
            dt = now - last
            last = now
            self.step(dt)
