"""Unit and end-to-end integration tests for the Signal Chain Lab Ableton Bridge."""

from __future__ import annotations

import asyncio
import json

import pytest
import websockets
from pythonosc.dispatcher import Dispatcher
from pythonosc.osc_server import AsyncIOOSCUDPServer
from pythonosc.udp_client import SimpleUDPClient

from scl_bridge.protocol import (
    CHAIN_PERMUTATIONS,
    HELLO_PAYLOAD,
    ProtocolError,
    StateUpdate,
    parse_client_message,
)
from scl_bridge.server import BridgeConfig, SCLBridgeServer
from scl_bridge.smoother import ParameterSmoother


# ---------------------------------------------------------------------------
# Protocol parsing & validation tests
# ---------------------------------------------------------------------------


def test_parse_full_state_and_all_permutations() -> None:
    for idx, order in enumerate(CHAIN_PERMUTATIONS):
        payload = {
            "type": "state",
            "chain": list(order),
            "active": {"wah": True, "fuzz": False, "delay": True},
            "params": {
                "wah": {"pos": 0.42, "intensity": 0.8},
                "fuzz": {"intensity": 0.9},
                "delay": {"intensity": 0.3, "time": 0.25, "feedback": 0.5, "mix": 0.6},
            },
        }
        parsed = parse_client_message(json.dumps(payload))
        assert isinstance(parsed, StateUpdate)
        assert parsed.chain == order
        assert parsed.updates["chain_order"] == float(idx)
        assert parsed.updates["wah_on"] == 1.0
        assert parsed.updates["fuzz_on"] == 0.0
        assert parsed.updates["delay_on"] == 1.0
        assert parsed.updates["wah_pos"] == pytest.approx(0.42)
        assert parsed.updates["wah_intensity"] == pytest.approx(0.8)
        assert parsed.updates["fuzz_intensity"] == pytest.approx(0.9)
        assert parsed.updates["delay_time"] == pytest.approx(0.25)
        assert parsed.updates["delay_feedback"] == pytest.approx(0.5)
        # Explicit delay.mix takes precedence over delay.intensity
        assert parsed.updates["delay_mix"] == pytest.approx(0.6)


def test_parse_partial_params_and_delay_intensity_fallback() -> None:
    payload = {
        "type": "state",
        "params": {
            "wah": {"pos": 1.4},
            "delay": {"intensity": -0.2},
        },
    }
    parsed = parse_client_message(json.dumps(payload))
    assert isinstance(parsed, StateUpdate)
    assert parsed.chain is None
    assert parsed.updates == {"wah_pos": 1.0, "delay_mix": 0.0}


@pytest.mark.parametrize(
    "bad_raw",
    [
        "{not json",
        "[]",
        json.dumps({"type": "unknown"}),
        json.dumps({"type": "state", "chain": ["wah", "fuzz"]}),
        json.dumps({"type": "state", "chain": ["wah", "wah", "delay"]}),
        json.dumps({"type": "state", "active": {"wah": "yes"}}),
        json.dumps({"type": "state", "params": {"wah": {"pos": True}}}),
        json.dumps({"type": "state", "params": {"fuzz": {"intensity": "loud"}}}),
    ],
)
def test_parse_rejects_invalid_messages(bad_raw: str) -> None:
    with pytest.raises(ProtocolError):
        parse_client_message(bad_raw)


# ---------------------------------------------------------------------------
# Parameter smoothing tests (zipper-noise elimination + zero-lag stomps)
# ---------------------------------------------------------------------------


def test_smoother_discrete_instant_and_continuous_glides() -> None:
    emitted: list[tuple[str, float]] = []
    smoother = ParameterSmoother(
        lambda k, v: emitted.append((k, v)),
        smooth_ms=20.0,
        tick_hz=100.0,
        snap_epsilon=0.002,
    )

    smoother.set_target("wah_pos", 0.0)
    assert emitted == [("wah_pos", 0.0)]

    smoother.set_target("fuzz_on", 1.0)
    assert emitted[-1] == ("fuzz_on", 1.0)

    emitted.clear()
    smoother.set_target("wah_pos", 1.0)
    assert emitted == []

    for _ in range(25):
        smoother.step(0.01)

    wah_vals = [v for k, v in emitted if k == "wah_pos"]
    assert len(wah_vals) >= 5
    assert 0.0 < wah_vals[0] < 0.6
    assert wah_vals == sorted(wah_vals)
    assert wah_vals[-1] == pytest.approx(1.0)

    assert smoother.step(0.01) == 0


# ---------------------------------------------------------------------------
# End-to-end integration test: WebSocket -> Bridge -> Mock AbletonOSC + MIDI
# ---------------------------------------------------------------------------


class MockAbletonOSC:
    """In-process mock of AbletonOSC on custom local UDP ports."""

    PARAM_NAMES = [
        "Device On",
        "Chain Order",
        "Wah On",
        "Wah Pos",
        "Wah Intensity",
        "Fuzz On",
        "Fuzz Intensity",
        "Delay On",
        "Delay Time",
        "Delay Feedback",
        "Delay Mix",
    ]

    def __init__(self, listen_port: int, reply_port: int) -> None:
        self.listen_port = listen_port
        self.reply_port = reply_port
        self.reply_client = SimpleUDPClient("127.0.0.1", reply_port)
        self.transport: asyncio.DatagramTransport | None = None
        self.received_sets: list[tuple[int, int, int, float]] = []
        self.status_messages: list[str] = []

    async def start(self) -> None:
        d = Dispatcher()
        d.map("/live/test", lambda addr: self.reply_client.send_message("/live/test", ["ok"]))
        d.map(
            "/live/song/get/num_tracks",
            lambda addr: self.reply_client.send_message("/live/song/get/num_tracks", [2]),
        )
        d.map("/live/track/get/devices/name", self._on_devices_name)
        d.map("/live/device/get/parameters/name", self._on_param_names)
        d.map("/live/device/get/parameters/min", self._on_param_mins)
        d.map("/live/device/get/parameters/max", self._on_param_maxs)
        d.map("/live/device/set/parameter/value", self._on_set_param)
        d.map("/live/api/show_message", lambda addr, msg: self.status_messages.append(str(msg)))

        self.dispatcher = d
        loop = asyncio.get_running_loop()
        server = AsyncIOOSCUDPServer(("127.0.0.1", self.listen_port), d, loop)
        self.transport, _ = await server.create_serve_endpoint()

    def stop(self) -> None:
        if self.transport is not None:
            self.transport.close()
            self.transport = None

    def _on_devices_name(self, addr: str, track_id: int) -> None:
        if track_id == 0:
            self.reply_client.send_message(addr, [0, "EQ Eight"])
        else:
            self.reply_client.send_message(addr, [1, "Utility", "K-rack"])

    def _on_param_names(self, addr: str, track_id: int, device_id: int) -> None:
        self.reply_client.send_message(addr, [track_id, device_id, *self.PARAM_NAMES])

    def _on_param_mins(self, addr: str, track_id: int, device_id: int) -> None:
        self.reply_client.send_message(addr, [track_id, device_id, *([0.0] * len(self.PARAM_NAMES))])

    def _on_param_maxs(self, addr: str, track_id: int, device_id: int) -> None:
        maxs = [1.0] + [127.0] * (len(self.PARAM_NAMES) - 1)
        self.reply_client.send_message(addr, [track_id, device_id, *maxs])

    def _on_set_param(
        self, addr: str, track_id: int, device_id: int, param_id: int, value: float
    ) -> None:
        self.received_sets.append((int(track_id), int(device_id), int(param_id), float(value)))


def test_end_to_end_websocket_to_osc_and_midi() -> None:
    async def scenario() -> None:
        mock_osc = MockAbletonOSC(listen_port=19100, reply_port=19101)
        await mock_osc.start()

        cfg = BridgeConfig(
            host="127.0.0.1",
            port=0,
            mode="both",
            osc_host="127.0.0.1",
            osc_port=19100,
            osc_reply_port=19101,
            rack_name="K-rack",
            midi_port="SCL Bridge Test Port",
            smooth_ms=15.0,
            tick_hz=100.0,
            retry_interval_s=0.2,
            verbose=False,
        )
        server = SCLBridgeServer(cfg)
        await server.start()

        try:
            for _ in range(30):
                if server.osc_backend and server.osc_backend.connected:
                    break
                await asyncio.sleep(0.05)

            assert server.osc_backend is not None
            assert server.osc_backend.connected is True
            assert server.osc_backend.discovered_target == (1, 1, "K-rack")
            assert len(server.osc_backend.mapped_params) == 10
            assert mock_osc.status_messages

            ws_url = f"ws://127.0.0.1:{server.bound_port}"
            async with websockets.connect(ws_url) as ws:
                hello = json.loads(await asyncio.wait_for(ws.recv(), timeout=2.0))
                assert hello == HELLO_PAYLOAD

                await ws.send(
                    json.dumps(
                        {
                            "type": "state",
                            "chain": ["fuzz", "wah", "delay"],
                            "active": {"wah": True, "fuzz": True, "delay": False},
                            "params": {
                                "wah": {"pos": 0.2, "intensity": 0.5},
                                "fuzz": {"intensity": 0.75},
                                "delay": {"time": 0.3, "feedback": 0.4, "mix": 0.25},
                            },
                        }
                    )
                )
                await asyncio.sleep(0.05)

                mock_osc.received_sets.clear()
                await ws.send(
                    json.dumps(
                        {
                            "type": "state",
                            "chain": ["wah", "fuzz", "delay"],
                            "params": {"wah": {"pos": 0.8}},
                        }
                    )
                )
                await asyncio.sleep(0.18)

                await ws.send("{bad json")
                await ws.send(json.dumps({"type": "ping"}))
                while True:
                    pong = json.loads(await asyncio.wait_for(ws.recv(), timeout=2.0))
                    if pong.get("type") != "audio":
                        break
                assert pong == {"type": "pong"}

            chain_sets = [v for t, d, p, v in mock_osc.received_sets if (t, d, p) == (1, 1, 1)]
            wah_sets = [v for t, d, p, v in mock_osc.received_sets if (t, d, p) == (1, 1, 3)]
            assert chain_sets == [0.0]
            assert len(wah_sets) >= 3
            assert wah_sets == sorted(wah_sets)
            assert wah_sets[-1] == pytest.approx(0.8 * 127.0, abs=0.5)

            assert server.midi_backend is not None
            assert server.midi_backend.sent_count > 0
            assert server.errors_count == 1
        finally:
            await server.stop()
            mock_osc.stop()

    asyncio.run(scenario())


def test_concurrent_discover_once_is_serialized() -> None:
    import socket
    from scl_bridge.ableton_osc import AbletonOSCBackend

    async def scenario() -> None:
        def free_udp_port() -> int:
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
                s.bind(("127.0.0.1", 0))
                return int(s.getsockname()[1])

        osc_port = free_udp_port()
        reply_port = free_udp_port()
        fake = MockAbletonOSC(osc_port, reply_port)
        await fake.start()

        backend = AbletonOSCBackend(
            osc_port=osc_port,
            reply_port=reply_port,
            retry_interval_s=60.0,
            query_timeout_s=1.0,
        )
        await backend.start()
        try:
            results = await asyncio.gather(
                backend.discover_once(),
                backend.discover_once(),
                backend.discover_once(),
            )
            assert results == [True, True, True]
            assert backend.connected
            assert backend.discovered_target == (1, 1, "K-rack")
        finally:
            await backend.stop()
            fake.stop()

    asyncio.run(scenario())


def test_midi_mode_with_audio_device_skips_audio_osc() -> None:
    server = SCLBridgeServer(
        BridgeConfig(mode="midi", audio="meter", audio_device="Scarlett Solo")
    )
    assert server.osc_backend is None
    assert server._audio_osc is None
    assert server.audio_streamer is not None
    assert server.audio_streamer.capture is not None
