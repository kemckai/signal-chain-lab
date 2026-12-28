"""Extract live audio features for the lens from a capture device or Ableton meters."""

from __future__ import annotations

import asyncio
import json
import logging
import math
import threading
import time
from collections import deque
from typing import Any

import numpy as np

log = logging.getLogger("scl_bridge.audio")

AUDIO_HZ = 30.0
NUM_PEAKS = 64
NUM_BANDS = 32
SLOT_HZ = 40.0  # 64 slots = 1.6 seconds
FFT_SIZE = 4096
METER_LEFT = "/live/track/get/output_meter_left"
METER_RIGHT = "/live/track/get/output_meter_right"
METER_LEVEL = "/live/track/get/output_meter_level"


def clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    if not math.isfinite(value):
        return 0.0
    return max(low, min(high, value))


def db_scale(amplitude: Any, floor_db: float = -60.0) -> Any:
    """Map linear amplitude to 0..1, from floor_db to 0 dBFS."""
    db = 20.0 * np.log10(np.maximum(np.asarray(amplitude, dtype=np.float64), 1e-9))
    return np.clip((db - floor_db) / -floor_db, 0.0, 1.0)


def _coef(dt: float, tau: float) -> float:
    return 1.0 - math.exp(-max(dt, 0.0) / tau)


class AudioAnalyzer:
    """Stateful feature extraction. Each call to a process method returns one frame."""

    def __init__(self, sample_rate: float = 48000.0) -> None:
        self.sample_rate = float(sample_rate)
        self._window = np.hanning(FFT_SIZE)
        self._window_gain = float(self._window.sum())
        self._ring = np.zeros(FFT_SIZE, dtype=np.float32)
        self._slot_size = max(1, int(round(self.sample_rate / SLOT_HZ)))
        self._slot_remainder = np.zeros(0, dtype=np.float32)
        self.peaks: deque[float] = deque([0.0] * NUM_PEAKS, maxlen=NUM_PEAKS)
        self.bands = np.zeros(NUM_BANDS, dtype=np.float64)
        self.level = 0.0
        self.peak = 0.0
        self._hold = 0.0
        self._meter_phase = 0.0
        self._meter_sign = 1.0
        self._time = 0.0

        high = min(12000.0, self.sample_rate / 2.0)
        low = min(60.0, high / 2.0)
        self.band_edges = np.geomspace(low, high, NUM_BANDS + 1)
        self.band_centers = np.sqrt(self.band_edges[:-1] * self.band_edges[1:])
        self._freqs = np.fft.rfftfreq(FFT_SIZE, 1.0 / self.sample_rate)
        # Precompute a mapping from FFT bins to bands. Low bands narrower than
        # one FFT bin use the nearest bin to their center.
        self._band_starts: list[int] = []
        self._band_stops: list[int] = []
        for i in range(NUM_BANDS):
            lo = int(np.searchsorted(self._freqs, self.band_edges[i], side="left"))
            hi = int(np.searchsorted(self._freqs, self.band_edges[i + 1], side="left"))
            if hi <= lo:
                lo = int(np.argmin(np.abs(self._freqs - self.band_centers[i])))
                hi = lo + 1
            self._band_starts.append(lo)
            self._band_stops.append(hi)
        self._band_ranges: list[tuple[int, int]] = list(zip(self._band_starts, self._band_stops))
        self._meter_x = np.linspace(0.0, 1.0, NUM_BANDS)
        self._meter_base_shape = 1.0 - 0.65 * self._meter_x

    def _update_dynamics(self, level: float, peak: float, bands: np.ndarray, dt: float) -> dict[str, Any]:
        self.level += (level - self.level) * _coef(dt, 0.025 if level > self.level else 0.18)
        if self.level < 1e-4:
            self.level = 0.0

        if peak >= self.peak:
            self.peak = peak
            self._hold = 0.4
        else:
            held = min(self._hold, dt)
            self._hold -= held
            self.peak = max(peak, self.peak - 0.8 * (dt - held), 0.0)

        attack = _coef(dt, 0.015)
        release = _coef(dt, 0.20)
        coeffs = np.where(bands > self.bands, attack, release)
        self.bands += (bands - self.bands) * coeffs
        self.bands[self.bands < 1e-4] = 0.0
        self.bands = np.clip(self.bands, 0.0, 1.0)
        return self.message()

    def message(self) -> dict[str, Any]:
        return {
            "type": "audio",
            "level": round(clamp(float(self.level)), 4),
            "peak": round(clamp(float(self.peak)), 4),
            "peaks": np.round(np.clip(np.fromiter(self.peaks, dtype=np.float64, count=NUM_PEAKS), -1.0, 1.0), 4).tolist(),
            "bands": np.round(self.bands, 4).tolist(),
        }

    def process(self, samples: Any, dt: float = 1.0 / AUDIO_HZ) -> dict[str, Any]:
        """Analyze mono (n,) or multichannel (n, channels) floating-point samples."""
        data = np.asarray(samples, dtype=np.float32)
        if data.ndim == 1:
            data = data[:, None]
        if data.ndim != 2 or data.shape[1] == 0:
            raise ValueError("samples must be a mono or multichannel array")
        data = np.nan_to_num(data, nan=0.0, posinf=1.0, neginf=-1.0)

        if data.shape[0] == 0:
            data = np.zeros((max(1, int(round(self.sample_rate * dt))), 1), dtype=np.float32)

        # Use the strongest channel instead of averaging: a guitar is often on
        # only one interface input, and opposite-phase stereo must not cancel.
        rms_channels = np.sqrt(np.mean(np.square(data, dtype=np.float64), axis=0))
        channel = int(np.argmax(rms_channels))
        mono = np.clip(data[:, channel], -1.0, 1.0)
        rms = min(1.0, float(rms_channels[channel]))
        peak = min(1.0, float(np.max(np.abs(data))))

        if len(mono) >= FFT_SIZE:
            self._ring[:] = mono[-FFT_SIZE:]
        else:
            self._ring[:-len(mono)] = self._ring[len(mono):]
            self._ring[-len(mono):] = mono

        wave = np.concatenate((self._slot_remainder, mono))
        count = len(wave) // self._slot_size
        if count:
            slots = wave[: count * self._slot_size].reshape(count, self._slot_size)
            idx = np.argmax(np.abs(slots), axis=1)
            signed = slots[np.arange(count), idx]
            self.peaks.extend(float(v) for v in signed[-NUM_PEAKS:])
        self._slot_remainder = wave[count * self._slot_size :].copy()

        spectrum = np.abs(np.fft.rfft(self._ring * self._window)) * (2.0 / self._window_gain)
        band_amp = np.fromiter(
            (float(spectrum[lo:hi].max()) for lo, hi in self._band_ranges),
            dtype=np.float64,
            count=NUM_BANDS,
        )

        return self._update_dynamics(
            float(db_scale(rms)),
            float(db_scale(peak)),
            np.asarray(db_scale(band_amp, -72.0), dtype=np.float64),
            dt,
        )

    def process_meter(self, meter: float, dt: float = 1.0 / AUDIO_HZ) -> dict[str, Any]:
        """Approximate visualization from Ableton's normalized output meter (0..1)."""
        value = clamp(float(meter))
        self._time += dt
        self._meter_phase += dt * SLOT_HZ
        while self._meter_phase >= 1.0 - 1e-9:
            self.peaks.append(value * self._meter_sign)
            self._meter_sign = -self._meter_sign
            self._meter_phase -= 1.0

        shape = self._meter_base_shape * (0.9 + 0.1 * np.sin(self._time * 9.0 + self._meter_x * 12.0))
        return self._update_dynamics(value, value, np.clip(value * shape, 0.0, 1.0), dt)


def encode_audio(message: dict[str, Any]) -> str:
    return json.dumps(message, separators=(",", ":"), allow_nan=False)


def load_sounddevice() -> Any:
    try:
        import sounddevice as sd
    except (ImportError, OSError) as exc:
        raise RuntimeError(
            "Audio capture is unavailable. Install bridge/requirements.txt; "
            "if PortAudio is missing, run 'brew install portaudio'."
        ) from exc
    return sd


def resolve_device(sd: Any, device: str | int) -> tuple[int, Any]:
    """Resolve an input device by index, exact name, or unique name substring."""
    devices = list(sd.query_devices())
    text = str(device).strip()
    if text.lower() == "default":
        index = int(sd.default.device[0])
        if index < 0:
            raise ValueError("No default audio input device")
    elif text.lstrip("-").isdigit():
        index = int(text)
    else:
        needle = text.lower()
        inputs = [
            (i, d) for i, d in enumerate(devices) if int(d["max_input_channels"]) > 0
        ]
        exact = [(i, d) for i, d in inputs if str(d["name"]).lower() == needle]
        matches = exact or [(i, d) for i, d in inputs if needle in str(d["name"]).lower()]
        if not matches:
            raise ValueError(f"No audio input device matches {text!r}. Use --list-audio-devices.")
        if len(matches) > 1:
            names = ", ".join(f"{i}: {d['name']}" for i, d in matches)
            raise ValueError(f"Audio device name {text!r} is ambiguous ({names}). Use an index or full name.")
        index = matches[0][0]

    if index < 0 or index >= len(devices):
        raise ValueError(f"Audio device index {index} does not exist. Use --list-audio-devices.")
    info = devices[index]
    if int(info["max_input_channels"]) <= 0:
        raise ValueError(f"Audio device {index} ({info['name']}) has no input channels.")
    return index, info


def list_audio_devices() -> str:
    sd = load_sounddevice()
    lines = []
    for i, d in enumerate(sd.query_devices()):
        channels = int(d["max_input_channels"])
        if channels > 0:
            lines.append(f"{i}: {d['name']} ({channels} input channels, {float(d['default_samplerate']):.0f} Hz)")
    return "\n".join(lines) if lines else "No audio input devices found."


class DeviceCapture:
    """Bounded, callback-driven capture. The audio callback never blocks the event loop."""

    def __init__(self, device: str | int, channel: int | None = None) -> None:
        self.device = device
        self.channel = channel  # 1-based; None captures the first two channels
        self.sample_rate = 48000.0
        self.name = str(device)
        self._stream: Any = None
        self._lock = threading.Lock()
        self._chunks: deque[np.ndarray] = deque()
        self._buffered = 0
        self._max_buffered = 24000
        self.last_data = 0.0

    @property
    def active(self) -> bool:
        try:
            return self._stream is not None and bool(self._stream.active)
        except Exception:
            return False

    def start(self) -> None:
        sd = load_sounddevice()
        index, info = resolve_device(sd, self.device)
        available = int(info["max_input_channels"])
        if self.channel is not None:
            if self.channel < 1 or self.channel > available:
                raise ValueError(
                    f"Audio channel {self.channel} is not available on {info['name']} ({available} inputs)."
                )
            channels = self.channel
        else:
            channels = min(2, available)
        self.sample_rate = float(info["default_samplerate"])
        self.name = str(info["name"])
        self._max_buffered = int(self.sample_rate * 0.5)
        with self._lock:
            self._chunks.clear()
            self._buffered = 0

        stream = sd.InputStream(
            device=index,
            channels=channels,
            samplerate=self.sample_rate,
            dtype="float32",
            blocksize=0,
            latency="low",
            callback=self._callback,
        )
        try:
            stream.start()
        except Exception:
            stream.close()
            raise
        self._stream = stream
        self.last_data = time.monotonic()
        log.info(
            "Capturing audio from %d: %s (%d channel(s), %.0f Hz)",
            index, self.name, channels, self.sample_rate,
        )

    def _callback(self, indata: Any, frames: int, time_info: Any, status: Any) -> None:
        if self.channel is not None:
            chunk = np.array(indata[:, self.channel - 1 : self.channel], dtype=np.float32, copy=True)
        else:
            chunk = np.array(indata, dtype=np.float32, copy=True)
        with self._lock:
            self._chunks.append(chunk)
            self._buffered += len(chunk)
            while self._buffered > self._max_buffered and self._chunks:
                self._buffered -= len(self._chunks.popleft())
            self.last_data = time.monotonic()

    def read(self) -> np.ndarray:
        with self._lock:
            chunks = list(self._chunks)
            self._chunks.clear()
            self._buffered = 0
        if not chunks:
            return np.zeros((0, 1), dtype=np.float32)
        return np.concatenate(chunks, axis=0)

    def stop(self) -> None:
        stream, self._stream = self._stream, None
        if stream is not None:
            try:
                stream.stop()
            finally:
                stream.close()
        with self._lock:
            self._chunks.clear()
            self._buffered = 0


class MeterPoller:
    """Nonblocking meter polling with at most one outstanding request group."""

    def __init__(self, osc: Any) -> None:
        self.osc = osc
        self.addresses: tuple[str, ...] = (METER_LEFT, METER_RIGHT)
        self.values: dict[str, float] = {}
        self.track: int | None = None
        self._waiting: set[str] = set()
        self._sent_at = 0.0
        self._last_reply = 0.0
        self._timeouts = 0
        self._logged = False

    def on_reply(self, address: str, args: tuple[Any, ...]) -> None:
        if len(args) < 2 or self.track is None:
            return
        try:
            track = int(args[0])
            value = float(args[1])
        except (TypeError, ValueError):
            return
        if track != self.track or address not in self.addresses:
            return
        self.values[address] = clamp(value)
        self._waiting.discard(address)
        self._last_reply = time.monotonic()
        self._timeouts = 0
        if not self._logged:
            self._logged = True
            log.info("Reading Ableton output meters on track %d via %s", track, ", ".join(self.addresses))

    def poll(self) -> float:
        now = time.monotonic()
        target = self.osc.discovered_target if self.osc is not None else None
        if self.osc is None or not self.osc.connected or target is None:
            self._waiting.clear()
            self.values.clear()
            return 0.0

        track = int(target[0])
        if track != self.track:
            self.track = track
            self._waiting.clear()
            self.values.clear()
            self._last_reply = 0.0
            self._timeouts = 0
            self._logged = False

        if self._waiting and now - self._sent_at >= 0.5:
            self._waiting.clear()
            self._timeouts += 1
            if self._timeouts >= 2:
                self._timeouts = 0
                if self.addresses != (METER_LEVEL,):
                    self.addresses = (METER_LEVEL,)
                else:
                    self.addresses = (METER_LEFT, METER_RIGHT)
                self.values.clear()
                self._logged = False
                log.warning("No Ableton meter reply; trying %s", ", ".join(self.addresses))

        # AbletonOSC processes incoming OSC on a ~100 ms tick. Never pile up
        # requests behind an unanswered one, so pedal controls stay responsive.
        if not self._waiting:
            self._waiting = set(self.addresses)
            self._sent_at = now
            try:
                for address in self.addresses:
                    self.osc.send_meter_query(address, track)
            except OSError as exc:
                log.debug("Could not send meter query: %s", exc)

        if not self.values or now - self._last_reply > 1.0:
            return 0.0
        return max(self.values.values())


class AudioStreamer:
    """Produce and broadcast audio frames at a fixed rate without blocking controls."""

    def __init__(
        self,
        *,
        osc: Any,
        has_clients: Any,
        broadcast: Any,
        device: str | int | None = None,
        channel: int | None = None,
    ) -> None:
        self.osc = osc
        self._has_clients = has_clients
        self._broadcast = broadcast
        self.capture = DeviceCapture(device, channel) if device is not None else None
        self.meter = MeterPoller(osc)
        self.analyzer = AudioAnalyzer()
        self._capture_analyzer: AudioAnalyzer | None = None
        self._task: asyncio.Task[None] | None = None
        self._retry_at = 0.0
        self._capture_error = ""
        self._last_capture_message: dict[str, Any] | None = None

    def start(self) -> None:
        if self._task is not None:
            return
        if self.osc is not None:
            self.osc.meter_listener = self.meter.on_reply
        self._task = asyncio.create_task(self._run(), name="scl-audio-stream")

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
        if self.osc is not None:
            self.osc.meter_listener = None
        await self._close_capture()

    @staticmethod
    async def _device_call(fn: Any) -> Any:
        # Finish device operations before propagating cancellation so a stream
        # cannot be opened after shutdown has already cleaned up.
        task = asyncio.create_task(asyncio.to_thread(fn))
        try:
            return await asyncio.shield(task)
        except asyncio.CancelledError:
            try:
                await task
            except Exception:
                pass
            raise

    async def _close_capture(self) -> None:
        if self.capture is not None:
            try:
                await self._device_call(self.capture.stop)
            except Exception as exc:
                log.warning("Error closing audio capture: %s", exc)

    def _reset(self) -> None:
        self.analyzer = AudioAnalyzer()
        self._capture_analyzer = None
        self._last_capture_message = None
        self.meter = MeterPoller(self.osc)
        if self.osc is not None:
            self.osc.meter_listener = self.meter.on_reply

    async def _ensure_capture(self) -> bool:
        capture = self.capture
        if capture is None:
            return False
        if capture.active:
            return True
        now = time.monotonic()
        if now < self._retry_at:
            return False
        await self._close_capture()
        try:
            await self._device_call(capture.start)
        except Exception as exc:
            error = str(exc)
            if error != self._capture_error:
                log.warning(
                    "Could not capture audio from %r: %s. Using Ableton meters while retrying.",
                    capture.device, error,
                )
            self._capture_error = error
            self._retry_at = time.monotonic() + 3.0
            return False
        self._capture_error = ""
        self._capture_analyzer = AudioAnalyzer(capture.sample_rate)
        self._last_capture_message = None
        return True

    async def _run(self) -> None:
        loop = asyncio.get_running_loop()
        interval = 1.0 / AUDIO_HZ
        deadline = loop.time()
        previous = deadline
        was_active = False
        while True:
            try:
                if not self._has_clients():
                    if was_active:
                        await self._close_capture()
                        self._reset()
                        was_active = False
                    await asyncio.sleep(interval)
                    deadline = previous = loop.time()
                    continue

                now = loop.time()
                if not was_active:
                    was_active = True
                    previous = now - interval
                    deadline = now
                dt = min(0.25, max(0.001, now - previous))
                previous = now

                message: dict[str, Any]
                if self.capture is not None and await self._ensure_capture():
                    assert self._capture_analyzer is not None
                    samples = self.capture.read()
                    if len(samples):
                        message = self._capture_analyzer.process(samples, dt)
                    elif time.monotonic() - self.capture.last_data > 0.5:
                        message = self._capture_analyzer.process(np.zeros(0, dtype=np.float32), dt)
                    else:
                        message = self._last_capture_message or self._capture_analyzer.message()
                    self._last_capture_message = message
                else:
                    message = self.analyzer.process_meter(self.meter.poll(), dt)

                self._broadcast(encode_audio(message))
            except asyncio.CancelledError:
                raise
            except Exception:
                log.exception("Audio visualization frame failed")
                await asyncio.sleep(0.25)

            deadline += interval
            now = loop.time()
            if deadline <= now:
                # Skip missed frames rather than sending a burst.
                deadline = now + interval
            await asyncio.sleep(deadline - now)
