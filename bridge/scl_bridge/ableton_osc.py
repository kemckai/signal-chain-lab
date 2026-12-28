"""AbletonOSC backend with automatic rack discovery and reconnect handling."""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass
from typing import Any

from pythonosc.dispatcher import Dispatcher
from pythonosc.osc_server import AsyncIOOSCUDPServer
from pythonosc.udp_client import SimpleUDPClient

from .protocol import PARAM_MACRO_NAMES, ParamKey

log = logging.getLogger("scl_bridge.osc")


LEGACY_RACK_NAMES = ["scl pedalboard", "krack"]


@dataclass(frozen=True)
class OscParamMapping:
    index: int
    name: str
    min_val: float
    max_val: float


class AbletonOSCBackend:
    """Drives the 'K-rack' Audio Effect Rack in Ableton Live via AbletonOSC."""

    def __init__(
        self,
        *,
        osc_host: str = "127.0.0.1",
        osc_port: int = 11000,
        reply_host: str = "127.0.0.1",
        reply_port: int = 11001,
        rack_name: str = "K-rack",
        track_index: int | None = None,
        device_index: int | None = None,
        retry_interval_s: float = 4.0,
        query_timeout_s: float = 1.5,
        on_connected: Any | None = None,
        verbose: bool = False,
    ) -> None:
        self._osc_host = osc_host
        self._osc_port = osc_port
        self._reply_host = reply_host
        self._reply_port = reply_port
        self._rack_name = rack_name
        self._manual_track_index = track_index
        self._manual_device_index = device_index
        self._retry_interval_s = retry_interval_s
        self._query_timeout_s = query_timeout_s
        self._on_connected = on_connected
        self._verbose = verbose

        self._client = SimpleUDPClient(osc_host, osc_port)
        self._transport: asyncio.DatagramTransport | None = None
        self._pending: dict[str, asyncio.Future[tuple[Any, ...]]] = {}
        self.meter_listener: Any | None = None

        self._connected = False
        self._track_id: int | None = None
        self._device_id: int | None = None
        self._device_actual_name: str | None = None
        self._param_map: dict[ParamKey, OscParamMapping] = {}
        self._last_sent: dict[ParamKey, float] = {}
        self._sent_count = 0

        self._discovery_task: asyncio.Task[None] | None = None
        self._rediscover_event = asyncio.Event()
        self._discover_lock = asyncio.Lock()
        self._running = False
        self._logged_waiting = False

    @property
    def connected(self) -> bool:
        return self._connected

    @property
    def sent_count(self) -> int:
        return self._sent_count

    @property
    def discovered_target(self) -> tuple[int, int, str] | None:
        if self._track_id is None or self._device_id is None:
            return None
        return (self._track_id, self._device_id, self._device_actual_name or self._rack_name)

    @property
    def mapped_params(self) -> dict[ParamKey, OscParamMapping]:
        return dict(self._param_map)

    async def start(self) -> None:
        if self._running:
            return
        self._running = True

        dispatcher = Dispatcher()
        dispatcher.map("/live/startup", self._handle_live_startup)
        dispatcher.set_default_handler(self._handle_reply)

        loop = asyncio.get_running_loop()
        server = AsyncIOOSCUDPServer((self._reply_host, self._reply_port), dispatcher, loop)
        self._transport, _ = await server.create_serve_endpoint()
        log.info(
            "AbletonOSC backend ready (send -> %s:%d, listen <- %s:%d)",
            self._osc_host,
            self._osc_port,
            self._reply_host,
            self._reply_port,
        )

        self._discovery_task = asyncio.create_task(
            self._discovery_loop(), name="scl-osc-discovery"
        )

    async def stop(self) -> None:
        self._running = False
        self._rediscover_event.set()
        if self._discovery_task is not None:
            self._discovery_task.cancel()
            try:
                await self._discovery_task
            except asyncio.CancelledError:
                pass
            self._discovery_task = None
        for fut in self._pending.values():
            if not fut.done():
                fut.cancel()
        self._pending.clear()
        if self._transport is not None:
            self._transport.close()
            self._transport = None

    def trigger_rediscover(self) -> None:
        """Force immediate re-discovery (e.g. after Keith loads or moves the rack)."""
        self._connected = False
        self._logged_waiting = False
        self._rediscover_event.set()

    def _handle_live_startup(self, address: str, *args: Any) -> None:
        log.info("Received /live/startup from AbletonOSC — triggering rack re-discovery")
        self.trigger_rediscover()

    def _handle_reply(self, address: str, *args: Any) -> None:
        if self.meter_listener is not None and address in (
            "/live/track/get/output_meter_left",
            "/live/track/get/output_meter_right",
            "/live/track/get/output_meter_level",
        ):
            self.meter_listener(address, args)
            return
        fut = self._pending.get(address)
        if fut is not None and not fut.done():
            fut.set_result(args)

    def send_meter_query(self, address: str, track_id: int) -> None:
        """Send a read-only meter query without waiting for its reply."""
        self._client.send_message(address, [track_id])

    async def _query(self, address: str, *args: Any) -> tuple[Any, ...]:
        loop = asyncio.get_running_loop()
        fut: asyncio.Future[tuple[Any, ...]] = loop.create_future()
        self._pending[address] = fut
        try:
            self._client.send_message(address, list(args))
            return await asyncio.wait_for(fut, timeout=self._query_timeout_s)
        finally:
            if self._pending.get(address) is fut:
                del self._pending[address]

    async def discover_once(self) -> bool:
        """Probe AbletonOSC, locate the target rack, and map its macro parameters."""
        async with self._discover_lock:
            return await self._discover_once_locked()

    async def _discover_once_locked(self) -> bool:
        try:
            await self._query("/live/test")
        except asyncio.TimeoutError:
            if not self._logged_waiting:
                log.warning(
                    "Waiting for AbletonOSC on %s:%d (enable AbletonOSC in Live Preferences > Link, Tempo & MIDI)",
                    self._osc_host,
                    self._osc_port,
                )
                self._logged_waiting = True
            self._connected = False
            return False

        track_id = self._manual_track_index
        device_id = self._manual_device_index
        actual_name = self._rack_name

        if track_id is None or device_id is None:
            found = await self._find_rack()
            if found is None:
                if not self._logged_waiting:
                    log.warning(
                        "AbletonOSC is alive, but no device matching '%s' was found yet. "
                        "Add the '%s' Audio Effect Rack to your guitar track — auto-retrying every %.0fs.",
                        self._rack_name,
                        self._rack_name,
                        self._retry_interval_s,
                    )
                    self._logged_waiting = True
                self._connected = False
                return False
            track_id, device_id, actual_name = found

        try:
            names_resp = await self._query("/live/device/get/parameters/name", track_id, device_id)
            mins_resp = await self._query("/live/device/get/parameters/min", track_id, device_id)
            maxs_resp = await self._query("/live/device/get/parameters/max", track_id, device_id)
        except asyncio.TimeoutError:
            log.warning("Timed out reading parameters for track=%d device=%d", track_id, device_id)
            self._connected = False
            return False

        # AbletonOSC returns (track_id, device_id, val0, val1, ...)
        names = list(names_resp[2:])
        mins = [float(x) for x in mins_resp[2:]]
        maxs = [float(x) for x in maxs_resp[2:]]

        name_lookup: dict[str, tuple[int, str, float, float]] = {}
        for idx, pname in enumerate(names):
            pstr = str(pname).strip()
            pmin = mins[idx] if idx < len(mins) else 0.0
            pmax = maxs[idx] if idx < len(maxs) else 127.0
            name_lookup[pstr.lower()] = (idx, pstr, pmin, pmax)

        mapped: dict[ParamKey, OscParamMapping] = {}
        missing: list[str] = []
        for param_key, candidate_names in PARAM_MACRO_NAMES.items():
            matched: OscParamMapping | None = None
            for cand in candidate_names:
                hit = name_lookup.get(cand.lower())
                if hit is not None:
                    matched = OscParamMapping(
                        index=hit[0], name=hit[1], min_val=hit[2], max_val=hit[3]
                    )
                    break
            if matched is not None:
                mapped[param_key] = matched
            else:
                missing.append(candidate_names[0])

        self._track_id = track_id
        self._device_id = device_id
        self._device_actual_name = actual_name
        self._param_map = mapped
        self._last_sent.clear()
        self._connected = True
        self._logged_waiting = False

        log.info(
            "Connected to Ableton rack '%s' (track=%d, device=%d): mapped %d/%d parameters",
            actual_name,
            track_id,
            device_id,
            len(mapped),
            len(PARAM_MACRO_NAMES),
        )
        if missing:
            log.warning("Unmapped macros on '%s': %s", actual_name, ", ".join(missing))

        # Show a subtle confirmation toast in Live's status bar.
        self._client.send_message(
            "/live/api/show_message",
            [f"SCL Bridge linked to {actual_name} ({len(mapped)}/{len(PARAM_MACRO_NAMES)} params)"],
        )

        if self._on_connected is not None:
            self._on_connected()
        return True

    async def _find_rack(self) -> tuple[int, int, str] | None:
        try:
            resp = await self._query("/live/song/get/num_tracks")
        except asyncio.TimeoutError:
            return None
        if not resp:
            return None
        num_tracks = int(resp[0])
        needles = [self._rack_name.strip().lower()]
        # Also find racks saved under the old name.
        for legacy in LEGACY_RACK_NAMES:
            if legacy not in needles:
                needles.append(legacy)

        track_devices = []
        for t_idx in range(num_tracks):
            try:
                dev_resp = await self._query("/live/track/get/devices/name", t_idx)
            except asyncio.TimeoutError:
                continue
            track_devices.append((t_idx, [str(n) for n in dev_resp[1:]]))
        for needle in needles:
            # Exact match first, then substring match.
            for t_idx, dev_names in track_devices:
                for d_idx, d_name in enumerate(dev_names):
                    if d_name.strip().lower() == needle:
                        return (t_idx, d_idx, d_name)
            for t_idx, dev_names in track_devices:
                for d_idx, d_name in enumerate(dev_names):
                    if needle in d_name.strip().lower():
                        return (t_idx, d_idx, d_name)
        return None

    async def _discovery_loop(self) -> None:
        while self._running:
            self._rediscover_event.clear()
            if not self._connected:
                await self.discover_once()
            if self._rediscover_event.is_set():
                continue
            try:
                await asyncio.wait_for(
                    self._rediscover_event.wait(),
                    timeout=self._retry_interval_s if not self._connected else 30.0,
                )
            except asyncio.TimeoutError:
                pass

    def emit(self, key: ParamKey, value: float) -> bool:
        """Send a single parameter update to AbletonOSC. Returns True if transmitted."""
        if not self._connected or self._track_id is None or self._device_id is None:
            return False

        mapping = self._param_map.get(key)
        if mapping is None:
            return False

        if key == "chain_order":
            # Chain Selector zones are 0..5. Send integer index directly as float.
            scaled = max(mapping.min_val, min(mapping.max_val, float(round(value))))
        else:
            scaled = mapping.min_val + value * (mapping.max_val - mapping.min_val)

        prev = self._last_sent.get(key)
        if prev is not None and abs(prev - scaled) < 1e-4:
            return False

        self._client.send_message(
            "/live/device/set/parameter/value",
            [self._track_id, self._device_id, mapping.index, float(scaled)],
        )
        self._last_sent[key] = scaled
        self._sent_count += 1
        if self._verbose:
            log.info(
                "OSC -> /live/device/set/parameter/value [%d, %d, %d (%s), %.2f]",
                self._track_id,
                self._device_id,
                mapping.index,
                mapping.name,
                scaled,
            )
        return True
