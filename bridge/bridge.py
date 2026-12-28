#!/usr/bin/env python3
"""CLI entry point for the Signal Chain Lab Ableton Bridge."""

from __future__ import annotations

import argparse
import asyncio
import logging
import os
import signal
import sys

from scl_bridge.auth import PUBLIC_URL, default_token_file, load_or_create_token
from scl_bridge.server import BridgeConfig, SCLBridgeServer


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="Signal Chain Lab — WebSocket to Ableton Live (OSC / Virtual MIDI) bridge",
    )
    p.add_argument("--host", default="127.0.0.1", help="WebSocket bind host (default: 127.0.0.1)")
    p.add_argument("--port", type=int, default=8765, help="WebSocket port (default: 8765)")
    p.add_argument(
        "--mode",
        choices=("osc", "midi", "both"),
        default="osc",
        help="Control backend: osc (AbletonOSC), midi (virtual CoreMIDI), or both (default: osc)",
    )
    p.add_argument("--osc-host", default="127.0.0.1", help="AbletonOSC host (default: 127.0.0.1)")
    p.add_argument("--osc-port", type=int, default=11000, help="AbletonOSC listen port (default: 11000)")
    p.add_argument("--osc-reply-port", type=int, default=11001, help="AbletonOSC reply port (default: 11001)")
    p.add_argument("--rack-name", default="K-rack", help="Ableton rack name to auto-discover")
    p.add_argument("--track-index", type=int, default=None, help="Optional manual Live track index (0-based)")
    p.add_argument("--device-index", type=int, default=None, help="Optional manual Live device index (0-based)")
    p.add_argument("--midi-port", default="SCL Bridge", help="Virtual CoreMIDI port name")
    p.add_argument("--midi-channel", type=int, default=0, help="MIDI channel 0..15 (default: 0 = Ch 1)")
    p.add_argument(
        "--smooth-ms",
        type=float,
        default=20.0,
        help="Continuous parameter smoothing time constant in ms (0 disables smoothing; default: 20)",
    )
    p.add_argument(
        "--audio",
        choices=("meter", "off"),
        default="meter",
        help="Sound visualizer: meter (default, Ableton track meters) or off",
    )
    p.add_argument(
        "--audio-device",
        default=None,
        metavar="NAME_OR_INDEX",
        help="Capture this audio input (loopback device or interface) instead of reading Ableton meters",
    )
    p.add_argument(
        "--audio-channel",
        type=int,
        default=None,
        metavar="N",
        help="Capture only input channel N (1-based); default uses the first two channels",
    )
    p.add_argument("--list-audio-devices", action="store_true", help="List audio input devices and exit")
    p.add_argument(
        "--token-file",
        default=None,
        help="File containing the pairing code (default: SCL_BRIDGE_TOKEN_FILE or the user's private config folder)",
    )
    p.add_argument(
        "--public-url",
        default=os.environ.get("SCL_BRIDGE_PUBLIC_URL", PUBLIC_URL),
        help="Secure public URL shown at startup",
    )
    p.add_argument("--show-pairing-code", action="store_true", help="Print the pairing code and exit")
    p.add_argument("--verbose", "-v", action="store_true", help="Log every state update and OSC/MIDI packet")
    return p


async def run_bridge(config: BridgeConfig) -> None:
    server = SCLBridgeServer(config)
    await server.start()

    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop_event.set)
        except NotImplementedError:
            pass

    await stop_event.wait()
    await server.stop()


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.show_pairing_code:
        from pathlib import Path
        print(load_or_create_token(Path(args.token_file).expanduser() if args.token_file else default_token_file()))
        return 0
    if args.list_audio_devices:
        from scl_bridge.audio_features import list_audio_devices
        try:
            print(list_audio_devices())
        except RuntimeError as exc:
            print(str(exc), file=sys.stderr)
            return 1
        return 0
    if args.audio == "off" and args.audio_device is not None:
        parser.error("--audio off cannot be combined with --audio-device")
    if args.audio_channel is not None:
        if args.audio_device is None:
            parser.error("--audio-channel requires --audio-device")
        if args.audio_channel < 1:
            parser.error("--audio-channel must be 1 or greater")
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        datefmt="%H:%M:%S",
    )
    config = BridgeConfig(
        host=args.host,
        port=args.port,
        mode=args.mode,
        osc_host=args.osc_host,
        osc_port=args.osc_port,
        osc_reply_port=args.osc_reply_port,
        rack_name=args.rack_name,
        track_index=args.track_index,
        device_index=args.device_index,
        midi_port=args.midi_port,
        midi_channel=args.midi_channel,
        smooth_ms=args.smooth_ms,
        verbose=args.verbose,
        audio=args.audio,
        audio_device=args.audio_device,
        audio_channel=args.audio_channel,
        token_file=args.token_file,
        public_url=args.public_url,
    )
    try:
        asyncio.run(run_bridge(config))
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
