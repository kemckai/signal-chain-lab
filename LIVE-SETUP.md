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

## 3. Build the `SCL Pedalboard` Rack in Ableton (One-Time, ~5 Minutes)

**Quick option:** Drag the ready-made [ableton/SCL Pedalboard.adg](ableton/SCL%20Pedalboard.adg) onto your guitar track and skip to section 4. The steps below build the same rack manually.

Because Ableton can't reorder audio devices mid-note, we use one **Audio Effect Rack** with 6 chains (one for each pedal order) and switch between them instantaneously with the **Chain Selector**.

### Step A — Create the Rack & Base Chain
1. Drop an **Audio Effect Rack** onto your guitar track and rename it **`SCL Pedalboard`** (`Cmd+R`).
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

Click **`Map`** again to exit Map Mode, then click the **Save** icon on the `SCL Pedalboard` rack title bar so you can drop it into any future Live Set in one click!

---

## 4. Start the Bridge

Double-click:
```
~/Documents/SignalChainLab/bridge/start-bridge.command
```

Terminal will open and print:
- **Local (Lens Studio):** `ws://127.0.0.1:8765`
- **LAN (Real Specs):** `ws://<MAC_LAN_IP>:8765` *(updates automatically if your Wi-Fi IP changes)*
- `Connected to Ableton rack 'SCL Pedalboard' (track=..., device=...): mapped 10/10 parameters`

Live's bottom status bar will also flash: `SCL Bridge linked to SCL Pedalboard (10/10 params)`.

---

## 5. Connect from Lens Studio Preview (or Real SPECS)

### In Lens Studio Preview (on your Mac)
1. Make sure **Device Type Override** is set to **Spectacles / SPECS** (WebSockets only run in Preview with Spectacles device override).
2. In Project Settings, make sure **Experimental APIs** is enabled (required by Snap for `ws://` local connections).
3. In the Signal Chain Lab lens, set `bridgeUrl` to `ws://127.0.0.1:8765` and toggle **Live Mode** on.
4. Play your guitar and stomp, sweep, or drag-reorder the AR pedals — Ableton follows in real time!

### On Real Snap SPECS Glasses
1. Connect the glasses to the **same Wi-Fi network** as your Mac.
2. Set the lens `bridgeUrl` to the **LAN URL** printed by `start-bridge.command` (currently `ws://<MAC_LAN_IP>:8765`).
3. **macOS Firewall:** If macOS Firewall is enabled, allow incoming connections for `python` (in `bridge/.venv/bin/python`).

---

## Known Limitations & Notes

- **`ws://` vs `wss://` on Snap SPECS:** Snap's `InternetModule.createWebSocket` allows `ws://` when **Experimental APIs** is enabled — great for studio use, Lens Studio Preview, and your hackathon demo video, **but lenses using `ws://` cannot be publicly published**. If you ever publish the lens, use a secure `wss://` tunnel with a trusted certificate (e.g., `cloudflared tunnel --url http://localhost:8765`, which gives a `wss://...trycloudflare.com` URL without self-signed certificate issues on SPECS OS, at the cost of ~20-40 ms extra control latency).
- **Delay tails when reordering:** Switching chain order via Chain Selector is instant and glitch-free, but if a long delay tail is ringing in one chain and you drag the pedals into a new order, the old chain's tail will mute when the new chain becomes active.
- **Audio tone vs analog hardware:** Ableton's `Auto Filter` + `Pedal` + `Delay` get very close to your Cry Baby, Fuzz War, and Quickstep with zero extra plugins, and you can swap any of the 3 devices inside the 6 chains for your favorite VST/AU amp/pedal plugins anytime — just re-map the same 10 macro names!
