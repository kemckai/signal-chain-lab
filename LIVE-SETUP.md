# Signal Chain Lab — Live Guitar Setup Guide

Play your real guitar through your audio interface and Ableton Live with near-zero latency while your AR pedals in Lens Studio (or Snap SPECS) control the effects and signal order in real time.

---

## 1. Plug In & Set Low-Latency Audio in Ableton Live

1. Plug your guitar into your audio interface's **Hi-Z / Instrument** input.
2. Open **Ableton Live 12** -> **Settings** (`Cmd+,`) -> **Audio**:
   - **Audio Input / Output Device:** your audio interface.
   - **Sample Rate:** `48000 Hz` (or `44100 Hz`).
   - **Buffer Size:** **`64` or `128` samples** (keeps round-trip latency under ~6 ms).
3. Create (or pick) an **Audio Track** for your guitar:
   - **Audio From:** your guitar input channel (e.g., `Ext. In 1`).
   - **Monitor:** set to **`In`** (or `Auto` with the track record-armed).
   - Mute direct hardware monitoring on your interface so you only hear the effected Ableton signal.

---

## 2. Enable AbletonOSC (One-Time)

`AbletonOSC` is already installed in `~/Music/Ableton/User Library/Remote Scripts/AbletonOSC`.

1. In Ableton Live, open **Settings** (`Cmd+,`) -> **Link, Tempo & MIDI**.
2. In an empty **Control Surface** slot, choose **`AbletonOSC`** (leave Input/Output set to `None`).
3. Live's bottom status bar will flash: `AbletonOSC: Listening for OSC on port 11000`.

*(Fallback: if you ever prefer MIDI mapping instead of AbletonOSC, run the bridge with `--mode midi` and enable **Remote** on the virtual `SCL Bridge` MIDI input in Live's MIDI Settings.)*

---

## 3. Build the `K-rack` Rack in Ableton (One-Time, ~5 Minutes)

**Quick option:** Drag the ready-made [ableton/K-rack.adg](ableton/SCL%20Pedalboard.adg) onto your guitar track and skip to section 4. The steps below build the same rack manually.

Because Ableton can't reorder audio devices mid-note, we use one **Audio Effect Rack** with 6 chains (one for each pedal order) and switch between them instantaneously with the **Chain Selector**.

### Step A — Create the Rack & Base Chain
1. Drop an **Audio Effect Rack** onto your guitar track and rename it **`K-rack`** (`Cmd+R`).
2. Click the **Show/Hide Macro Controls** button (top-left of rack) and click **`+`** until you have **10 Macros**.
3. Open the **Chain List** and click **Chain** (so you can see the Chain Selector ruler `0-127`).
4. Inside **Chain 1**, build your three pedals in order **`Wah -> Fuzz -> Delay`** with these tones tuned to your real board:

   - **1) Dunlop Cry Baby Wah -> Ableton `Auto Filter`**
     - Filter Type: **Band-pass (12 dB)**, Circuit: **OSR** (adds warm analog grit).
     - Drive: **`4 dB`**, LFO Amount: **`0%`**, Envelope: **`0%`**.
     - Rename device to `Wah`.
   - **2) Death By Audio Fuzz War -> Ableton `Pedal`**
     - Mode: **`Fuzz`**, **`Sub`** switch **ON** (thick low-end wall).
     - Bass: **`60%`**, Mid: **`45%`**, Treble: **`65%`**, Dry/Wet: **`100%`**.
     - Output: **`-6 dB`** (so stomping fuzz hits hard without clipping your track).
     - Rename device to `Fuzz`.
   - **3) IdiotBox Quickstep Momentary Delay -> Ableton `Delay`**
     - Turn **`Sync`** OFF (time in **milliseconds**) and turn **`Link`** ON.
     - Mode: **`Repitch`** (analog BBD pitch bend when sweeping delay time).
     - Turn **Filter** ON (band-pass around **`1.2 kHz`**, width **`3.5`**) for warm, dark repeats.
     - Rename device to `Delay`.

### Step B — Duplicate into All 6 Signal Orders
1. Duplicate Chain 1 five times (`Cmd+D`) so you have **6 chains** total.
2. Reorder the 3 devices inside each chain, name the chains, and drag each chain's blue Chain Selector bar to its exact single-number zone:

   | Chain Zone | Chain Name | Device Order (Left -> Right) |
   | :---: | :--- | :--- |
   | **`0`** | `0: Wah-Fuzz-Delay` | `Wah` -> `Fuzz` -> `Delay` *(your real board)* |
   | **`1`** | `1: Wah-Delay-Fuzz` | `Wah` -> `Delay` -> `Fuzz` |
   | **`2`** | `2: Fuzz-Wah-Delay` | `Fuzz` -> `Wah` -> `Delay` |
   | **`3`** | `3: Fuzz-Delay-Wah` | `Fuzz` -> `Delay` -> `Wah` |
   | **`4`** | `4: Delay-Wah-Fuzz` | `Delay` -> `Wah` -> `Fuzz` |
   | **`5`** | `5: Delay-Fuzz-Wah` | `Delay` -> `Fuzz` -> `Wah` |

   *(Tip: shrink each blue bar to width 1, then drag them to zones 0, 1, 2, 3, 4, and 5.)*

### Step C — Map the 10 Macros (Exact Names!)
Click **`Map`** on the rack, rename Macros 1-10 to these **exact names** (case-insensitive), and map every matching parameter across **all 6 chains** with these musical ranges:

| Macro # | Exact Macro Name | Map To (in ALL 6 chains) | Min | Max |
| :---: | :--- | :--- | :---: | :---: |
| 1 | **`Chain Order`** | Rack **Chain Selector** ruler | `0` | `127` *(default)* |
| 2 | **`Wah On`** | `Wah` -> Device On/Off | `Off` | `On` |
| 3 | **`Wah Pos`** | `Wah` -> **Frequency** | **`350 Hz`** | **`2.20 kHz`** |
| 4 | **`Wah Intensity`** | `Wah` -> **Resonance** | **`35%`** | **`75%`** |
| 5 | **`Fuzz On`** | `Fuzz` -> Device On/Off | `Off` | `On` |
| 6 | **`Fuzz Intensity`** | `Fuzz` -> **Gain** | **`30%`** | **`100%`** |
| 7 | **`Delay On`** | `Delay` -> Device On/Off | `Off` | `On` |
| 8 | **`Delay Time`** | `Delay` -> **Time (ms)** | **`40 ms`** | **`420 ms`** |
| 9 | **`Delay Feedback`** | `Delay` -> **Feedback** | **`15%`** | **`82%`** |
| 10 | **`Delay Mix`** | `Delay` -> **Dry/Wet** | **`0%`** | **`60%`** |

Click **`Map`** again to exit Map Mode, then click the **Save** icon on the `K-rack` rack title bar so you can drop it into any future Live Set in one click!

---

## 4. Start the Bridge

Double-click:
```
~/Documents/SignalChainLab/bridge/start-bridge.command
```

Terminal will open and print:
- **Secure (SPECS):** wss://apps.eugenekite.com/signal-chain-bridge/ws
- **Local listener:** 127.0.0.1:8765
- `Connected to Ableton rack 'K-rack' (track=..., device=...): mapped 10/10 parameters`

Live's bottom status bar will also flash: `SCL Bridge linked to K-rack (10/10 params)`.

---

## 5. Connect from Lens Studio Preview (or Real SPECS)

Both Lens Studio Preview and SPECS glasses connect to wss://apps.eugenekite.com/signal-chain-bridge/ws. The VPS terminates HTTPS with a Let's Encrypt certificate and forwards the connection through a reverse SSH tunnel that the Mac opens to the VPS. No incoming ports or shared Wi-Fi network are needed.

1. Start the bridge. The tunnel starts automatically when you log in to the MacBook.
2. Show the pairing code in Terminal:

   ~~~sh
   cd ~/Documents/SignalChainLab/bridge
   .venv/bin/python bridge.py --show-pairing-code
   ~~~

3. In Lens Studio Preview, set **Device Type Override** to **Spectacles / SPECS**. Leave **Experimental APIs** off.
4. Switch the lens to **Live**, enter the pairing code, and press Return. The lens saves the code on the device after the bridge accepts it. Demo mode does not connect.
5. Play your guitar and stomp, sweep, or drag-reorder the AR pedals. Ableton follows in real time.

To use another bridge, enter the other wss URL, a space, and its pairing code in the same prompt. The SignalChainLabBridgeClient component also has **Bridge Url** and **Bridge Token** inputs. Leave **Bridge Token** empty in committed and published builds.

The pairing code is stored outside the repository in ~/Library/Application Support/SignalChainLab/pairing-code. Override the file with bridge.py --token-file <path> or SCL_BRIDGE_TOKEN_FILE.

Tunnel commands:

~~~sh
# Stop until the next login
launchctl bootout gui/$(id -u)/com.kemckai.signalchainlab-tunnel
# Start again
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.kemckai.signalchainlab-tunnel.plist
~~~

---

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

---

## Known Limitations & Notes

- **Secure connection:** Live mode requires a secure WebSocket and an internet connection to the VPS. Control and visualization data travel through the VPS; guitar audio stays on the computer.
- **Delay tails when reordering:** Switching chain order via Chain Selector is instant and glitch-free, but if a long delay tail is ringing in one chain and you drag the pedals into a new order, the old chain's tail will mute when the new chain becomes active.
- **Audio tone vs analog hardware:** Ableton's `Auto Filter` + `Pedal` + `Delay` get very close to your Cry Baby, Fuzz War, and Quickstep with zero extra plugins, and you can swap any of the 3 devices inside the 6 chains for your favorite VST/AU amp/pedal plugins anytime — just re-map the same 10 macro names!
