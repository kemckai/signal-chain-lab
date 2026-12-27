"""Tests for live audio feature extraction and streaming."""

from __future__ import annotations

import asyncio
import json
import math
import time

import numpy as np
import pytest
import websockets

import bridge
from scl_bridge.audio_features import (
    METER_LEFT,
    METER_LEVEL,
    METER_RIGHT,
    AudioAnalyzer,
    DeviceCapture,
    encode_audio,
    resolve_device,
)
from scl_bridge.server import BridgeConfig, SCLBridgeServer
from test_bridge import MockAbletonOSC


def sine(freq: float, start: int = 0, n: int = 1600, sr: int = 48000, amp: float = 0.5):
    t = (np.arange(n) + start) / sr
    return (amp * np.sin(2 * np.pi * freq * t)).astype(np.float32)


def assert_valid(msg):
    assert set(msg) == {"type", "level", "peak", "peaks", "bands"}
    assert msg["type"] == "audio"
    assert isinstance(msg["level"], float) and 0.0 <= msg["level"] <= 1.0
    assert isinstance(msg["peak"], float) and 0.0 <= msg["peak"] <= 1.0
    assert len(msg["peaks"]) == 64
    assert len(msg["bands"]) == 32
    assert all(isinstance(v, float) and math.isfinite(v) and -1 <= v <= 1 for v in msg["peaks"])
    assert all(isinstance(v, float) and math.isfinite(v) and 0 <= v <= 1 for v in msg["bands"])


@pytest.mark.parametrize("freq,sr", [(110, 48000), (440, 48000), (1000, 44100), (5000, 48000), (10000, 48000)])
def test_sine_peaks_in_matching_band(freq, sr):
    analyzer = AudioAnalyzer(sr)
    n = sr // 30
    for i in range(12):
        msg = analyzer.process(sine(freq, i * n, n, sr))
    assert_valid(msg)
    expected = int(np.searchsorted(analyzer.band_edges, freq, side="right") - 1)
    actual = int(np.argmax(msg["bands"]))
    assert abs(actual - expected) <= 1
    assert msg["bands"][actual] > 0.7
    rms_db = 20 * math.log10(0.5 / math.sqrt(2))
    assert msg["level"] == pytest.approx((rms_db + 60) / 60, abs=0.02)
    assert msg["peak"] >= msg["level"]


def test_silence_and_release():
    analyzer = AudioAnalyzer()
    silent = analyzer.process(np.zeros(1600, dtype=np.float32))
    assert_valid(silent)
    assert silent["level"] == pytest.approx(0.0, abs=1e-4)
    assert silent["peak"] == 0.0
    assert not any(silent["peaks"])
    assert not any(silent["bands"])

    for i in range(10):
        loud = analyzer.process(sine(440, i * 1600))
    first = analyzer.process(np.zeros(1600, dtype=np.float32))
    assert first["peak"] == pytest.approx(loud["peak"])
    for _ in range(150):
        last = analyzer.process(np.zeros(1600, dtype=np.float32))
    assert last["level"] < 0.01
    assert last["peak"] < 0.01
    assert max(last["bands"]) < 0.01


def test_stereo_single_channel_and_extreme_values():
    analyzer = AudioAnalyzer()
    for i in range(5):
        left = np.zeros(1600, dtype=np.float32)
        msg = analyzer.process(np.column_stack((left, sine(1000, i * 1600))))
    assert msg["level"] > 0.7
    assert any(v > 0 for v in msg["peaks"])

    data = np.full(4800, 4.0, dtype=np.float32)
    data[0] = np.nan
    data[1] = np.inf
    msg = analyzer.process(data)
    assert_valid(msg)
    json.loads(encode_audio(msg))


def test_waveform_rolls_oldest_first():
    analyzer = AudioAnalyzer()
    analyzer.process(np.full(1200, 0.25, dtype=np.float32))
    msg = analyzer.process(np.full(1200, -0.5, dtype=np.float32))
    assert msg["peaks"][-2:] == [0.25, -0.5]
    assert not any(msg["peaks"][:-2])


def test_meter_approximation_and_message_format():
    analyzer = AudioAnalyzer()
    for _ in range(30):
        msg = analyzer.process_meter(0.6)
    assert_valid(msg)
    assert json.loads(encode_audio(msg)) == msg
    assert msg["level"] == pytest.approx(0.6, abs=0.01)
    assert msg["peaks"][-1] * msg["peaks"][-2] < 0
    assert max(msg["bands"]) > 0
    assert_valid(analyzer.process_meter(5.0))
    assert_valid(analyzer.process_meter(float("nan")))


class FakeSD:
    class default:
        device = [1, 0]

    devices = [
        {"name": "Speakers", "max_input_channels": 0},
        {"name": "Scarlett Solo USB", "max_input_channels": 2},
        {"name": "Soundflower (2ch)", "max_input_channels": 2},
        {"name": "Soundflower (64ch)", "max_input_channels": 64},
    ]

    def query_devices(self):
        return self.devices


def test_resolve_audio_device():
    sd = FakeSD()
    assert resolve_device(sd, "1")[0] == 1
    assert resolve_device(sd, "scarlett")[0] == 1
    assert resolve_device(sd, "default")[0] == 1
    assert resolve_device(sd, "Soundflower (2ch)")[0] == 2
    for bad in ("0", "99", "missing", "Soundflower"):
        with pytest.raises(ValueError):
            resolve_device(sd, bad)


def test_capture_buffer_is_bounded_and_selects_channel():
    capture = DeviceCapture("1", channel=2)
    capture._max_buffered = 100
    data = np.column_stack((np.zeros(60), np.ones(60))).astype(np.float32)
    for _ in range(3):
        capture._callback(data, 60, None, None)
    out = capture.read()
    assert out.shape == (60, 1)
    assert np.all(out == 1)
    assert len(capture.read()) == 0


def test_cli_audio_options(monkeypatch):
    captured = []

    async def fake_run(config):
        captured.append(config)

    monkeypatch.setattr(bridge, "run_bridge", fake_run)
    assert bridge.main([]) == 0
    assert captured[-1].audio == "meter" and captured[-1].audio_device is None
    bridge.main(["--audio-device", "Scarlett Solo USB", "--audio-channel", "2"])
    assert captured[-1].audio_device == "Scarlett Solo USB"
    assert captured[-1].audio_channel == 2
    bridge.main(["--audio", "off"])
    assert captured[-1].audio == "off"
    with pytest.raises(SystemExit):
        bridge.main(["--audio", "off", "--audio-device", "1"])


class MeterMock(MockAbletonOSC):
    def __init__(self, *args, combined_only=False, **kwargs):
        super().__init__(*args, **kwargs)
        self.combined_only = combined_only
        self.meter_queries = []

    async def start(self):
        await super().start()
        for meter in (METER_LEFT, METER_RIGHT, METER_LEVEL):
            self.dispatcher.map(meter, self._on_meter)

    def _on_meter(self, address, track):
        self.meter_queries.append((address, track))
        if self.combined_only and address != METER_LEVEL:
            return
        self.reply_client.send_message(address, [track, 0.5])


async def receive_audio(ws, timeout=3.0):
    deadline = time.monotonic() + timeout
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError("No audio message")
        msg = json.loads(await asyncio.wait_for(ws.recv(), timeout=remaining))
        if msg.get("type") == "audio":
            return msg


def config(**kwargs):
    return BridgeConfig(
        host="127.0.0.1",
        port=0,
        osc_port=19200,
        osc_reply_port=19201,
        retry_interval_s=0.2,
        **kwargs,
    )


@pytest.mark.parametrize("combined_only", [False, True])
def test_meter_stream_broadcasts_to_all_clients(combined_only):
    async def scenario():
        mock = MeterMock(19200, 19201, combined_only=combined_only)
        await mock.start()
        server = SCLBridgeServer(config())
        await server.start()
        try:
            await asyncio.sleep(0.15)
            assert not mock.meter_queries  # No clients: no polling or streaming.
            url = f"ws://127.0.0.1:{server.bound_port}"
            async with websockets.connect(url, max_queue=None) as a, websockets.connect(url, max_queue=None) as b:
                assert json.loads(await a.recv())["type"] == "hello"
                assert json.loads(await b.recv())["type"] == "hello"
                deadline = time.monotonic() + 4
                while True:
                    msg = await receive_audio(a)
                    assert_valid(msg)
                    if msg["level"] > 0.3:
                        break
                    assert time.monotonic() < deadline
                other = await receive_audio(b)
                assert_valid(other)
                assert all(track == 1 for _, track in mock.meter_queries)
                if combined_only:
                    assert any(addr == METER_LEVEL for addr, _ in mock.meter_queries)
                else:
                    assert {addr for addr, _ in mock.meter_queries} == {METER_LEFT, METER_RIGHT}
        finally:
            await server.stop()
            mock.stop()

    asyncio.run(scenario())


def test_audio_off_and_slow_client_drops():
    async def scenario():
        server = SCLBridgeServer(config(audio="off"))
        await server.start()
        try:
            async with websockets.connect(f"ws://127.0.0.1:{server.bound_port}") as ws:
                await ws.recv()
                with pytest.raises(asyncio.TimeoutError):
                    await asyncio.wait_for(ws.recv(), timeout=0.15)
                await ws.send(json.dumps({"type": "ping"}))
                assert json.loads(await ws.recv()) == {"type": "pong"}
        finally:
            await server.stop()

        server = SCLBridgeServer(config())

        class SlowClient:
            def __init__(self):
                self.sent = []
                self.release = asyncio.Event()

            async def send(self, payload):
                self.sent.append(payload)
                await self.release.wait()

        class FastClient:
            def __init__(self):
                self.sent = []

            async def send(self, payload):
                self.sent.append(payload)

        slow, fast = SlowClient(), FastClient()
        server._audio_clients.update((slow, fast))
        for i in range(4):
            server._broadcast_audio(str(i))
            await asyncio.sleep(0)
            await asyncio.sleep(0)
        assert slow.sent == ["0"]
        assert fast.sent == ["0", "1", "2", "3"]
        assert server.audio_dropped == 3
        slow.release.set()
        await asyncio.sleep(0)
        await server.stop()

    asyncio.run(scenario())


def test_device_capture_stream(monkeypatch):
    class FakeCapture(DeviceCapture):
        def start(self):
            self.sample_rate = 48000
            self._running = True
            self.last_data = time.monotonic()
            self.position = 0

        @property
        def active(self):
            return getattr(self, "_running", False)

        def read(self):
            data = sine(1000, self.position)[:, None]
            self.position += 1600
            self.last_data = time.monotonic()
            return data

        def stop(self):
            self._running = False

    monkeypatch.setattr("scl_bridge.audio_features.DeviceCapture", FakeCapture)

    async def scenario():
        mock = MeterMock(19200, 19201)
        await mock.start()
        server = SCLBridgeServer(config(audio_device="fake"))
        await server.start()
        try:
            async with websockets.connect(f"ws://127.0.0.1:{server.bound_port}") as ws:
                await ws.recv()
                for _ in range(8):
                    msg = await receive_audio(ws)
                assert_valid(msg)
                assert msg["level"] > 0.7
                assert not mock.meter_queries
        finally:
            await server.stop()
            mock.stop()
        assert not server.audio_streamer.capture.active

    asyncio.run(scenario())
