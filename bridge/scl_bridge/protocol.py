"""Protocol parser and validator for Signal Chain Lab WebSocket messages."""

from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from typing import Any, Literal

HELLO_PAYLOAD: dict[str, str] = {"type": "hello", "server": "scl-bridge"}
HELLO_JSON: str = json.dumps(HELLO_PAYLOAD)

PEDALS: tuple[str, str, str] = ("wah", "fuzz", "delay")
PEDAL_SET: frozenset[str] = frozenset(PEDALS)

# Fixed 6-chain permutation order for the "SCL Pedalboard" Audio Effect Rack.
# Index 0 matches Keith's real pedalboard: Wah -> Fuzz -> Delay.
CHAIN_PERMUTATIONS: tuple[tuple[str, str, str], ...] = (
    ("wah", "fuzz", "delay"),  # 0
    ("wah", "delay", "fuzz"),  # 1
    ("fuzz", "wah", "delay"),  # 2
    ("fuzz", "delay", "wah"),  # 3
    ("delay", "wah", "fuzz"),  # 4
    ("delay", "fuzz", "wah"),  # 5
)

CHAIN_TO_INDEX: dict[tuple[str, str, str], int] = {
    order: idx for idx, order in enumerate(CHAIN_PERMUTATIONS)
}

ParamKey = Literal[
    "chain_order",
    "wah_on",
    "wah_pos",
    "wah_intensity",
    "fuzz_on",
    "fuzz_intensity",
    "delay_on",
    "delay_time",
    "delay_feedback",
    "delay_mix",
]

DISCRETE_PARAMS: frozenset[ParamKey] = frozenset(
    {"chain_order", "wah_on", "fuzz_on", "delay_on"}
)

CONTINUOUS_PARAMS: frozenset[ParamKey] = frozenset(
    {
        "wah_pos",
        "wah_intensity",
        "fuzz_intensity",
        "delay_time",
        "delay_feedback",
        "delay_mix",
    }
)

# Ableton Rack Macro names (matched case-insensitively) and optional aliases.
PARAM_MACRO_NAMES: dict[ParamKey, tuple[str, ...]] = {
    "chain_order": ("Chain Order", "Chain Selector"),
    "wah_on": ("Wah On",),
    "wah_pos": ("Wah Pos",),
    "wah_intensity": ("Wah Intensity",),
    "fuzz_on": ("Fuzz On",),
    "fuzz_intensity": ("Fuzz Intensity",),
    "delay_on": ("Delay On",),
    "delay_time": ("Delay Time",),
    "delay_feedback": ("Delay Feedback",),
    "delay_mix": ("Delay Mix",),
}

# Fixed MIDI CC numbers (Channel 1 / index 0) for --mode midi or --mode both.
PARAM_MIDI_CC: dict[ParamKey, int] = {
    "chain_order": 20,
    "wah_on": 21,
    "wah_pos": 22,
    "wah_intensity": 23,
    "fuzz_on": 24,
    "fuzz_intensity": 25,
    "delay_on": 26,
    "delay_time": 27,
    "delay_feedback": 28,
    "delay_mix": 29,
}


class ProtocolError(ValueError):
    """Raised when an incoming WebSocket message violates the SCL protocol."""


@dataclass(frozen=True)
class StateUpdate:
    """Validated, normalized parameter updates extracted from a state message."""

    updates: dict[ParamKey, float] = field(default_factory=dict)
    chain: tuple[str, str, str] | None = None


@dataclass(frozen=True)
class ControlMessage:
    """Optional non-state control messages (e.g. rediscover, ping)."""

    command: Literal["rediscover", "ping"]


def _clamp_unit(value: Any, field_name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ProtocolError(f"Field '{field_name}' must be a number, got {type(value).__name__}")
    f = float(value)
    if math.isnan(f) or math.isinf(f):
        raise ProtocolError(f"Field '{field_name}' must be finite, got {value!r}")
    if f < 0.0:
        return 0.0
    if f > 1.0:
        return 1.0
    return f


def _parse_bool(value: Any, field_name: str) -> float:
    if not isinstance(value, bool):
        raise ProtocolError(f"Field '{field_name}' must be a boolean, got {type(value).__name__}")
    return 1.0 if value else 0.0


def parse_chain(raw_chain: Any) -> tuple[tuple[str, str, str], int]:
    if not isinstance(raw_chain, list) or len(raw_chain) != 3:
        raise ProtocolError("Field 'chain' must be a 3-element list of pedal names")
    normalized: list[str] = []
    for item in raw_chain:
        if not isinstance(item, str):
            raise ProtocolError("Each element of 'chain' must be a string")
        normalized.append(item.strip().lower())
    if frozenset(normalized) != PEDAL_SET:
        raise ProtocolError(
            f"Field 'chain' must be a permutation of {list(PEDALS)}, got {normalized}"
        )
    order = (normalized[0], normalized[1], normalized[2])
    return order, CHAIN_TO_INDEX[order]


def parse_client_message(raw_text: str) -> StateUpdate | ControlMessage:
    """Parse and strictly validate a JSON text frame from the AR lens."""
    if not isinstance(raw_text, str):
        raise ProtocolError("WebSocket message must be a UTF-8 text frame")

    try:
        data = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        raise ProtocolError(f"Invalid JSON: {exc.msg}") from exc

    if not isinstance(data, dict):
        raise ProtocolError("Message payload must be a JSON object")

    msg_type = data.get("type")
    if msg_type == "rediscover":
        return ControlMessage(command="rediscover")
    if msg_type == "ping":
        return ControlMessage(command="ping")
    if msg_type != "state":
        raise ProtocolError(f"Unsupported message type: {msg_type!r}")

    updates: dict[ParamKey, float] = {}
    parsed_chain: tuple[str, str, str] | None = None

    if "chain" in data and data["chain"] is not None:
        parsed_chain, chain_idx = parse_chain(data["chain"])
        updates["chain_order"] = float(chain_idx)

    if "active" in data and data["active"] is not None:
        active = data["active"]
        if not isinstance(active, dict):
            raise ProtocolError("Field 'active' must be an object")
        for pedal, key in (("wah", "wah_on"), ("fuzz", "fuzz_on"), ("delay", "delay_on")):
            if pedal in active and active[pedal] is not None:
                updates[key] = _parse_bool(active[pedal], f"active.{pedal}")

    if "params" in data and data["params"] is not None:
        params = data["params"]
        if not isinstance(params, dict):
            raise ProtocolError("Field 'params' must be an object")

        if "wah" in params and params["wah"] is not None:
            wah = params["wah"]
            if not isinstance(wah, dict):
                raise ProtocolError("Field 'params.wah' must be an object")
            if "pos" in wah and wah["pos"] is not None:
                updates["wah_pos"] = _clamp_unit(wah["pos"], "params.wah.pos")
            if "intensity" in wah and wah["intensity"] is not None:
                updates["wah_intensity"] = _clamp_unit(wah["intensity"], "params.wah.intensity")

        if "fuzz" in params and params["fuzz"] is not None:
            fuzz = params["fuzz"]
            if not isinstance(fuzz, dict):
                raise ProtocolError("Field 'params.fuzz' must be an object")
            if "intensity" in fuzz and fuzz["intensity"] is not None:
                updates["fuzz_intensity"] = _clamp_unit(fuzz["intensity"], "params.fuzz.intensity")

        if "delay" in params and params["delay"] is not None:
            delay = params["delay"]
            if not isinstance(delay, dict):
                raise ProtocolError("Field 'params.delay' must be an object")
            if "time" in delay and delay["time"] is not None:
                updates["delay_time"] = _clamp_unit(delay["time"], "params.delay.time")
            if "feedback" in delay and delay["feedback"] is not None:
                updates["delay_feedback"] = _clamp_unit(delay["feedback"], "params.delay.feedback")
            # Prefer explicit delay.mix; fall back to delay.intensity if mix is omitted.
            if "mix" in delay and delay["mix"] is not None:
                updates["delay_mix"] = _clamp_unit(delay["mix"], "params.delay.mix")
            elif "intensity" in delay and delay["intensity"] is not None:
                updates["delay_mix"] = _clamp_unit(delay["intensity"], "params.delay.intensity")

    return StateUpdate(updates=updates, chain=parsed_chain)
