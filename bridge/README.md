# Signal Chain Lab — Ableton Live Bridge

Low-latency WebSocket -> Ableton Live bridge for Keith McKay's **Signal Chain Lab** Snap SPECS AR lens.

Your guitar runs straight into your audio interface and Ableton Live (near-zero audio latency). The AR pedalboard in Lens Studio / SPECS sends stomp, reorder, and knob state over WebSocket (`0.0.0.0:8765`), and this bridge drives the **SCL Pedalboard** Audio Effect Rack in real time.

## Quick Start

Double-click **`start-bridge.command`** in Finder, or run from Terminal:

```zsh
cd ~/Documents/SignalChainLab/bridge
.venv/bin/python bridge.py --verbose
```

On startup, the bridge prints both URLs:
- **Lens Studio Preview (same Mac):** `ws://127.0.0.1:8765`
- **Real SPECS (same Wi-Fi):** `ws://<MAC_LAN_IP>:8765`

## Backends

| Mode | Flag | How it talks to Ableton Live |
| :--- | :--- | :--- |
| **AbletonOSC (recommended)** | `--mode osc` (default) | Sends OSC to UDP `127.0.0.1:11000`, listens for replies on `11001`. Auto-discovers the `SCL Pedalboard` rack on any track and maps macros by name. Reconnects automatically when Live restarts or the rack is loaded. |
| **Virtual CoreMIDI (fallback)** | `--mode midi` | Opens a virtual macOS MIDI output named `SCL Bridge` and sends MIDI CCs 20-29 on Channel 1 for manual MIDI mapping. |
| **Both simultaneously** | `--mode both` | Emits OSC and Virtual MIDI together. |

## Protocol

- **Server:** `ws://0.0.0.0:8765`
- **On connect:** Server sends `{"type":"hello","server":"scl-bridge"}`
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

## Running Tests

```zsh
cd ~/Documents/SignalChainLab/bridge
.venv/bin/pytest -v
```
