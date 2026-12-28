# Signal Chain Lab — Ableton Live Bridge

Low-latency WebSocket -> Ableton Live bridge for Keith McKay's **Signal Chain Lab** Snap SPECS AR lens.

Your guitar runs straight into your audio interface and Ableton Live (near-zero audio latency). The AR pedalboard in Lens Studio / SPECS sends stomp, reorder, and knob state over WebSocket (`127.0.0.1:8765`), and this bridge drives the **K-rack** Audio Effect Rack in real time.

## Quick Start

Double-click **`start-bridge.command`** in Finder, or run from Terminal:

```zsh
cd ~/Documents/SignalChainLab/bridge
.venv/bin/python bridge.py --verbose
```

On startup, the bridge prints both URLs:
- **Lens Studio Preview and SPECS:** wss://apps.eugenekite.com/signal-chain-bridge/ws
- **Local listener:** 127.0.0.1:8765

## Backends

| Mode | Flag | How it talks to Ableton Live |
| :--- | :--- | :--- |
| **AbletonOSC (recommended)** | `--mode osc` (default) | Sends OSC to UDP `127.0.0.1:11000`, listens for replies on `11001`. Auto-discovers the `K-rack` rack on any track and maps macros by name. Reconnects automatically when Live restarts or the rack is loaded. |
| **Virtual CoreMIDI (fallback)** | `--mode midi` | Opens a virtual macOS MIDI output named `SCL Bridge` and sends MIDI CCs 20-29 on Channel 1 for manual MIDI mapping. |
| **Both simultaneously** | `--mode both` | Emits OSC and Virtual MIDI together. |

## Protocol

- **Server:** local listener 127.0.0.1:8765, exposed as wss://apps.eugenekite.com/signal-chain-bridge/ws
- **First client message:** {"type":"auth","token":"<pairing code>"}. Unauthenticated clients are closed without receiving data.
- **After authentication:** Server sends {"type":"hello","server":"scl-bridge"}
- **Client sends (up to ~30 Hz):**

```json
{
  "type": "state",
  "chain": ["wah", "fuzz", "delay"],
  "active": {"wah": true, "fuzz": false, "delay": true},
  "params": {
    "wah": {"pos": 0.5, "intensity": 0.8},
    "fuzz": {"intensity": 0.7},
    "delay": {"intensity": 0.5, "time": 0.3, "feedback": 0.4, "mix": 0.5}
  }
}
```

`params` and `active` may be partial. Continuous parameters are smoothed with a 20 ms exponential filter at 100 Hz (configurable via `--smooth-ms`) to prevent zipper noise during fast wah sweeps, while stomps (`*_on`) and chain order fire immediately.

## Rack Macro & MIDI CC Mapping

| Macro Name (OSC) | MIDI CC (Ch 1) | Range | Driven By |
| :--- | :---: | :---: | :--- |
| `Chain Order` (or `Chain Selector`) | CC 20 | 0-5 | `chain` permutation index |
| `Wah On` | CC 21 | 0 / 127 | `active.wah` |
| `Wah Pos` | CC 22 | 0-127 | `params.wah.pos` |
| `Wah Intensity` | CC 23 | 0-127 | `params.wah.intensity` |
| `Fuzz On` | CC 24 | 0 / 127 | `active.fuzz` |
| `Fuzz Intensity` | CC 25 | 0-127 | `params.fuzz.intensity` |
| `Delay On` | CC 26 | 0 / 127 | `active.delay` |
| `Delay Time` | CC 27 | 0-127 | `params.delay.time` |
| `Delay Feedback` | CC 28 | 0-127 | `params.delay.feedback` |
| `Delay Mix` | CC 29 | 0-127 | `params.delay.mix` (falls back to `delay.intensity`) |

### Chain Order Indices

| Index | Signal Flow (Left -> Right) |
| :---: | :--- |
| `0` | `wah -> fuzz -> delay` *(your real board)* |
| `1` | `wah -> delay -> fuzz` |
| `2` | `fuzz -> wah -> delay` |
| `3` | `fuzz -> delay -> wah` |
| `4` | `delay -> wah -> fuzz` |
| `5` | `delay -> fuzz -> wah` |

## Sound visualizer

The bridge sends sound features to every connected lens about 30 times per second. Only the features are sent; audio is not recorded or saved. Use `--audio off` to disable the stream.

```json
{"type":"audio","level":0.42,"peak":0.61,"peaks":[64 values],"bands":[32 values]}
```

`level` and `peak` range from 0 to 1. `peaks` contains 64 signed values from -1 to 1, covering the last 1.6 seconds, oldest first. `bands` contains 32 values from 0 to 1, low to high. Slow clients skip frames instead of delaying pedal controls.

**1. Ableton meters (default, no extra software)**

```zsh
cd ~/Documents/SignalChainLab/bridge
.venv/bin/python bridge.py
```

This reads the post-effects output meter of the track holding **K-rack** (normally **SCL Guitar**) through AbletonOSC: `/live/track/get/output_meter_left` and `/live/track/get/output_meter_right`, with `/live/track/get/output_meter_level` as a fallback. The level follows the real output, but the waveform and frequency bands are **approximate**: the waveform is a mirrored level history, and the bands are estimated from that same level. AbletonOSC updates about every 100 ms, so the meter changes about 10 times per second while the bridge continues sending to the lens at 30 Hz. The bridge waits for each meter reply before asking again to avoid adding work for Live.

**2. Audio device capture (actual waveform and spectrum)**

Existing installations need the capture dependencies once:

```zsh
cd ~/Documents/SignalChainLab/bridge
.venv/bin/pip install -r requirements.txt
.venv/bin/python bridge.py --list-audio-devices
```

Choose a device by its index or name. The bands are then a real FFT in 32 logarithmically spaced bands from 60 Hz to 12 kHz.

```zsh
# Dry guitar, straight from the audio interface (before Ableton's effects)
.venv/bin/python bridge.py --audio-device "Scarlett Solo USB"

# Only input channel 2 (channels are numbered from 1)
.venv/bin/python bridge.py --audio-device 1 --audio-channel 2

# Post-effects sound through a loopback device
.venv/bin/python bridge.py --audio-device "BlackHole 2ch"
```

By default the bridge listens to the first two input channels and uses the stronger one. `--audio-device default` uses the Mac's default input. If macOS asks for microphone access, allow it for the app that starts the bridge. Capture starts when a lens connects and stops when the last one disconnects. If the selected device cannot be opened, the bridge logs a warning, uses Ableton meters, and retries the device. If `sounddevice` reports that PortAudio is missing, run `brew install portaudio`.

**Optional: true post-effects waveform with BlackHole 2ch**

1. Install [BlackHole 2ch](https://existential.audio/blackhole/) if it is not already installed. Its installer needs administrator approval and may require a restart. Soundflower also works if you already have it.
2. Open **Audio MIDI Setup** on the Mac, click **+**, and choose **Create Aggregate Device**. Include your audio interface and **BlackHole 2ch**, and use the same sample rate for both.
3. In Ableton **Settings > Audio**, select that aggregate device for input and output. Check that **SCL Guitar** still receives your guitar input and still outputs to the interface channels you listen through.
4. Create a separate audio track named **SCL Visualizer**. Set its **Audio From** to **SCL Guitar** and choose **Post FX** (or **Post Mixer**), set **Monitor** to **In**, and set **Audio To** to **Ext. Out** on the aggregate device's BlackHole output channels. Enable those output channels in Live's **Output Config** if they are not listed.
5. Restart the bridge with `.venv/bin/python bridge.py --audio-device "BlackHole 2ch"`. You keep hearing the guitar through your interface, while the lens sees the sound after the K-rack effects.

If Soundflower is already installed, the same routing works with **Soundflower (2ch)** in place of BlackHole.

## Running Tests

```zsh
cd ~/Documents/SignalChainLab/bridge
.venv/bin/pytest -v
```
