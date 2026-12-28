"""WebSocket server coordinating the AR lens, parameter smoother, and Ableton backends."""

from __future__ import annotations

import asyncio
import json
import logging
import socket
from dataclasses import dataclass
from typing import Literal

import websockets
from websockets.asyncio.server import Server, ServerConnection
from websockets.protocol import State

from .ableton_osc import AbletonOSCBackend
from .audio_features import AudioStreamer
from .midi_out import MidiBackend
from .protocol import (
    HELLO_JSON,
    ControlMessage,
    ParamKey,
    ProtocolError,
    StateUpdate,
    parse_client_message,
)
from .smoother import ParameterSmoother

log = logging.getLogger("scl_bridge.server")

BridgeMode = Literal["osc", "midi", "both"]


def detect_lan_ip() -> str:
    """Return this Mac's primary LAN IPv4 address without sending network traffic."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("192.0.2.1", 80))
        ip = sock.getsockname()[0]
        if ip and not ip.startswith("127."):
            return ip
    except OSError:
        pass
    finally:
        sock.close()
    return "127.0.0.1"


@dataclass(frozen=True)
class BridgeConfig:
    host: str = "0.0.0.0"
    port: int = 8765
    mode: BridgeMode = "osc"
    osc_host: str = "127.0.0.1"
    osc_port: int = 11000
    osc_reply_port: int = 11001
    rack_name: str = "K-rack"
    track_index: int | None = None
    device_index: int | None = None
    midi_port: str = "SCL Bridge"
    midi_channel: int = 0
    smooth_ms: float = 20.0
    tick_hz: float = 100.0
    retry_interval_s: float = 4.0
    verbose: bool = False
    audio: Literal["meter", "off"] = "meter"
    audio_device: str | None = None
    audio_channel: int | None = None


class SCLBridgeServer:
    """Runs the Signal Chain Lab WebSocket -> Ableton Live bridge."""

    def __init__(self, config: BridgeConfig) -> None:
        self.config = config
        self._clients: set[ServerConnection] = set()
        self._audio_clients: set[ServerConnection] = set()
        self._audio_sends: dict[ServerConnection, asyncio.Task[None]] = {}
        self.audio_dropped = 0
        self._ws_server: Server | None = None
        self._messages_received = 0
        self._errors_count = 0

        self.smoother = ParameterSmoother(
            self._dispatch_param,
            smooth_ms=config.smooth_ms,
            tick_hz=config.tick_hz,
        )

        self.osc_backend: AbletonOSCBackend | None = None
        if config.mode in ("osc", "both"):
            self.osc_backend = AbletonOSCBackend(
                osc_host=config.osc_host,
                osc_port=config.osc_port,
                reply_port=config.osc_reply_port,
                rack_name=config.rack_name,
                track_index=config.track_index,
                device_index=config.device_index,
                retry_interval_s=config.retry_interval_s,
                on_connected=self.smoother.flush_all,
                verbose=config.verbose,
            )

        self.midi_backend: MidiBackend | None = None
        if config.mode in ("midi", "both"):
            self.midi_backend = MidiBackend(
                port_name=config.midi_port,
                channel=config.midi_channel,
                verbose=config.verbose,
            )

        self.audio_streamer: AudioStreamer | None = None
        self._audio_osc: AbletonOSCBackend | None = None
        if config.audio != "off":
            audio_osc = self.osc_backend
            if audio_osc is None and config.audio_device is None:
                # MIDI-only control without a capture device can still use AbletonOSC for meters.
                self._audio_osc = AbletonOSCBackend(
                    osc_host=config.osc_host,
                    osc_port=config.osc_port,
                    reply_port=config.osc_reply_port,
                    rack_name=config.rack_name,
                    track_index=config.track_index,
                    device_index=config.device_index,
                    retry_interval_s=config.retry_interval_s,
                )
                audio_osc = self._audio_osc
            self.audio_streamer = AudioStreamer(
                osc=audio_osc,
                has_clients=lambda: bool(self._audio_clients),
                broadcast=self._broadcast_audio,
                device=config.audio_device,
                channel=config.audio_channel,
            )

    @property
    def bound_port(self) -> int:
        if self._ws_server is None or not self._ws_server.sockets:
            return self.config.port
        return int(self._ws_server.sockets[0].getsockname()[1])

    @property
    def messages_received(self) -> int:
        return self._messages_received

    @property
    def errors_count(self) -> int:
        return self._errors_count

    def _dispatch_param(self, key: ParamKey, value: float) -> None:
        if self.osc_backend is not None:
            self.osc_backend.emit(key, value)
        if self.midi_backend is not None:
            self.midi_backend.emit(key, value)

    async def start(self) -> None:
        try:
            if self.midi_backend is not None:
                self.midi_backend.start()
            if self.osc_backend is not None:
                await self.osc_backend.start()
            if self._audio_osc is not None:
                try:
                    await self._audio_osc.start()
                except OSError as exc:
                    log.warning("Audio meter connection unavailable: %s", exc)
            self.smoother.start()

            self._ws_server = await websockets.serve(
                self._handle_client,
                self.config.host,
                self.config.port,
                ping_interval=20,
                ping_timeout=20,
                max_size=65536,
            )

            if self.audio_streamer is not None:
                self.audio_streamer.start()
        except Exception:
            await self.stop()
            raise

        lan_ip = detect_lan_ip()
        port = self.bound_port
        log.info("========================================================")
        log.info("  Signal Chain Lab Bridge v1.0.0  [mode=%s]", self.config.mode)
        log.info("  Local (Lens Studio):  ws://127.0.0.1:%d", port)
        log.info("  LAN   (Real Specs):   ws://%s:%d", lan_ip, port)
        log.info("  Smoothing: %.0f ms @ %.0f Hz", self.config.smooth_ms, self.config.tick_hz)
        log.info("========================================================")

    async def stop(self) -> None:
        if self.audio_streamer is not None:
            await self.audio_streamer.stop()
        sends = list(self._audio_sends.values())
        for task in sends:
            task.cancel()
        if sends:
            await asyncio.gather(*sends, return_exceptions=True)
        self._audio_sends.clear()
        self._audio_clients.clear()
        if self._ws_server is not None:
            self._ws_server.close()
            await self._ws_server.wait_closed()
            self._ws_server = None
        await self.smoother.stop()
        if self.osc_backend is not None:
            await self.osc_backend.stop()
        if self._audio_osc is not None:
            await self._audio_osc.stop()
        if self.midi_backend is not None:
            self.midi_backend.stop()
        log.info(
            "Bridge stopped (messages=%d, errors=%d, osc_sent=%d, midi_sent=%d)",
            self._messages_received,
            self._errors_count,
            self.osc_backend.sent_count if self.osc_backend else 0,
            self.midi_backend.sent_count if self.midi_backend else 0,
        )

    def _broadcast_audio(self, payload: str) -> None:
        """Send the latest frame to each ready client, dropping frames for slow ones."""
        for ws in tuple(self._audio_clients):
            pending = self._audio_sends.get(ws)
            if pending is not None and not pending.done():
                self.audio_dropped += 1
                continue
            transport = getattr(ws, "transport", None)
            if getattr(ws, "state", State.OPEN) != State.OPEN:
                continue
            if (
                getattr(ws, "paused", False)
                or getattr(ws, "send_in_progress", None) is not None
                or (transport is not None and (
                    transport.is_closing() or transport.get_write_buffer_size() > 16384
                ))
            ):
                self.audio_dropped += 1
                continue
            task = asyncio.create_task(self._send_audio(ws, payload))
            self._audio_sends[ws] = task

            def finished(done: asyncio.Task[None], client: ServerConnection = ws) -> None:
                if self._audio_sends.get(client) is done:
                    self._audio_sends.pop(client, None)

            task.add_done_callback(finished)

    @staticmethod
    async def _send_audio(ws: ServerConnection, payload: str) -> None:
        try:
            await ws.send(payload)
        except websockets.exceptions.ConnectionClosed:
            pass
        except Exception as exc:
            log.debug("Audio frame send failed: %s", exc)

    async def _handle_client(self, ws: ServerConnection) -> None:
        peer = ws.remote_address
        self._clients.add(ws)
        log.info("Lens client connected from %s (total=%d)", peer, len(self._clients))
        try:
            await ws.send(HELLO_JSON)
            self._audio_clients.add(ws)
            async for raw in ws:
                if isinstance(raw, bytes):
                    try:
                        text = raw.decode("utf-8")
                    except UnicodeDecodeError:
                        self._errors_count += 1
                        log.warning("Dropped non-UTF8 binary frame from %s", peer)
                        continue
                else:
                    text = raw

                try:
                    parsed = parse_client_message(text)
                except ProtocolError as exc:
                    self._errors_count += 1
                    log.warning("Invalid message from %s: %s", peer, exc)
                    continue

                self._messages_received += 1
                if isinstance(parsed, ControlMessage):
                    if parsed.command == "rediscover" and self.osc_backend is not None:
                        log.info("Client requested Ableton rack re-discovery")
                        self.osc_backend.trigger_rediscover()
                    elif parsed.command == "ping":
                        await ws.send(json.dumps({"type": "pong"}))
                elif isinstance(parsed, StateUpdate):
                    if self.config.verbose:
                        log.info(
                            "STATE <- chain=%s updates=%s",
                            "->".join(parsed.chain) if parsed.chain else "-",
                            {k: round(v, 3) for k, v in parsed.updates.items()},
                        )
                    self.smoother.apply_updates(parsed.updates)
        except websockets.exceptions.ConnectionClosed:
            pass
        finally:
            self._clients.discard(ws)
            self._audio_clients.discard(ws)
            pending = self._audio_sends.pop(ws, None)
            if pending is not None and not pending.done():
                pending.cancel()
            log.info("Lens client disconnected from %s (total=%d)", peer, len(self._clients))
