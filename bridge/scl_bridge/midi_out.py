"""CoreMIDI virtual output fallback backend (MIDI CC control for Ableton Live)."""

from __future__ import annotations

import logging

import mido

from .protocol import PARAM_MIDI_CC, ParamKey

log = logging.getLogger("scl_bridge.midi")


class MidiBackend:
    """Creates a virtual macOS CoreMIDI output port ('SCL Bridge') and sends CCs."""

    def __init__(
        self,
        *,
        port_name: str = "SCL Bridge",
        channel: int = 0,
        verbose: bool = False,
    ) -> None:
        if not (0 <= channel <= 15):
            raise ValueError("MIDI channel must be in 0..15")
        self._port_name = port_name
        self._channel = channel
        self._verbose = verbose
        self._port: mido.ports.BaseOutput | None = None
        self._last_sent: dict[ParamKey, int] = {}
        self._sent_count = 0

    @property
    def sent_count(self) -> int:
        return self._sent_count

    def start(self) -> None:
        if self._port is not None:
            return
        self._port = mido.open_output(self._port_name, virtual=True)
        log.info(
            "Virtual MIDI output '%s' opened (channel %d)",
            self._port_name,
            self._channel + 1,
        )

    def stop(self) -> None:
        if self._port is not None:
            self._port.close()
            self._port = None
            log.info("Virtual MIDI output '%s' closed", self._port_name)

    def emit(self, key: ParamKey, value: float) -> bool:
        if self._port is None:
            return False

        cc = PARAM_MIDI_CC[key]
        if key == "chain_order":
            cc_val = max(0, min(127, int(round(value))))
        else:
            cc_val = max(0, min(127, int(round(value * 127.0))))

        if self._last_sent.get(key) == cc_val:
            return False

        msg = mido.Message("control_change", channel=self._channel, control=cc, value=cc_val)
        self._port.send(msg)
        self._last_sent[key] = cc_val
        self._sent_count += 1
        if self._verbose:
            log.info(
                "MIDI -> ch=%d CC %d (%s) = %d",
                self._channel + 1,
                cc,
                key,
                cc_val,
            )
        return True
