<img src="SignalChainLab-icon.png" alt="Signal Chain Lab icon" width="96" />

# Signal Chain Lab

**Signal Chain Lab** is an augmented-reality guitar pedalboard for **Snap SPECS**. It places a life-size pedalboard in your own room, where you can rearrange pedals, switch effects on and off, and adjust their controls with your hands. It was built for the Devpost **Learn AR with SPECS** contest.

The board includes three pedals:

- **Dunlop Cry Baby** wah
- **Death By Audio Fuzz War**
- **IdiotBox Quickstep** momentary delay

## Demo

[Watch or download the demo video](media/signal-chain-lab-demo.mp4) (1:30, 1080p) · [Captions (SRT)](media/signal-chain-lab-demo.srt)

YouTube: [Watch the demo](https://youtu.be/jZp1N6XfKIk)

The video shows Demo mode running in the Lens Studio preview:

- Tapping a pedal opens its controls.
- Reordering the signal chain: the wah moves past the fuzz, and the delay can go anywhere in the chain.
- Footswitch toggles switch effects on and off.
- Parameters are tweaked live.
- The audio is made of recordings of a guitar riff played through the real pedals.

Built in Lens Studio 5.25.

## Using the pedalboard

- **Reorder:** Pinch and drag a pedal to another slot. The pedal snaps into place, and the patch cables reroute from the guitar input through all three pedals to the amp. All six pedal orders are supported.
- **Stomp:** Switch each pedal on or off. A footswitch click, a press animation, and the pedal's LED show the change.
- **Adjust:** Select a pedal to open a control panel styled after that pedal. Turn its knobs or move the wah treadle, then pinch **Done** or select the same pedal again to close the panel.
- **See the sound:** A sound ribbon above the board changes with the active effects, showing the wah sweep, the jagged clipping of fuzz, and the echoes of the delay.

### Demo mode

Demo mode works without any extra software. Press **Play** to hear synchronized recordings of a guitar riff played through the real pedals. Changing the pedals crossfades between the recordings.

### Live mode

Live mode turns the AR pedalboard into a controller for a real guitar rig. Your guitar connects to an audio interface and runs through Ableton Live, so the audio stays on your computer. The lens sends pedal order, on/off states, and knob changes over WebSocket to a local Python bridge, which forwards them to the **K-rack** Audio Effect Rack through **AbletonOSC**. Use the **Demo / Live** switch on the transport bar to change modes.

## Open in Lens Studio

1. Install [Git LFS](https://git-lfs.com/) and clone the repository. Audio, models, and packages are stored with Git LFS, so clone rather than downloading a ZIP.

   ```sh
   git lfs install
   git clone https://github.com/kemckai/signal-chain-lab.git
   ```

2. Open **Lens Studio 5.25** (the project was built with 5.25.2) and open `SignalChainLab/SignalChainLab.esproj`.
3. Set the Preview device to **Spectacles / SPECS** and switch to **Interactive Preview**. Click to pinch, and use WASD / Q / E to move around.
4. Live mode uses a secure WebSocket connection. Leave **Experimental APIs** disabled in Project Settings.

To use the lens on SPECS glasses, send it to your device from Lens Studio. The lens shows only the pedalboard, so it appears in your own surroundings.

## Ableton rack

Download [ableton/K-rack.adg](ableton/K-rack.adg) and drag it onto an audio track in Ableton Live 12. Set the track's **Audio From** to your guitar input and set **Monitor** to **In**. The rack contains all six pedal orders, using Ableton's Auto Filter for the wah, Pedal for the fuzz, and Delay for the delay.

| # | Macro | Controls |
| --- | --- | --- |
| 1 | **Chain Order** | Selects one of the six pedal orders |
| 2 | **Wah On** | Turns the Cry Baby wah on or off |
| 3 | **Wah Pos** | Sets the wah filter frequency |
| 4 | **Wah Intensity** | Sets the wah resonance |
| 5 | **Fuzz On** | Turns the Fuzz War on or off |
| 6 | **Fuzz Intensity** | Sets the fuzz gain |
| 7 | **Delay On** | Turns the Quickstep delay on or off |
| 8 | **Delay Time** | Sets the time between echoes |
| 9 | **Delay Feedback** | Sets how many echoes repeat |
| 10 | **Delay Mix** | Sets the balance between dry and delayed sound |

Keep the rack and macro names unchanged so the bridge can find them. See [LIVE-SETUP.md](LIVE-SETUP.md) for the full audio and AbletonOSC setup. On macOS, [ableton/build_scl_rack.py](ableton/build_scl_rack.py) can regenerate the rack from Ableton's factory presets and save it to your User Library.

## Run the Ableton bridge

Requires Python 3.11 or later, Ableton Live 12, and [AbletonOSC](https://github.com/ideoforms/AbletonOSC). The bridge was built and tested on macOS.

```sh
cd bridge
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python bridge.py --verbose
```

On macOS, after installing the dependencies, you can also double-click `bridge/start-bridge.command`.

Follow **[LIVE-SETUP.md](LIVE-SETUP.md)** to configure your audio interface, AbletonOSC, and the **K-rack** rack. Both Lens Studio Preview and SPECS glasses use wss://apps.eugenekite.com/signal-chain-bridge/ws. Switch to Live mode and enter the pairing code.

See the [bridge README](bridge/README.md) for the message protocol and the virtual MIDI fallback. Run the bridge tests with:

```sh
cd bridge
.venv/bin/pytest -v
```

## How it was built

The lens was built with **CLAD** together with the **Lens Studio MCP**, starting from the design brief in [devpost/design-brief.md](devpost/design-brief.md). Interaction tests use Snap's LEAF framework and are in `SignalChainLab/Assets/Scripts/Leaf/`.

## Folder layout

```text
signal-chain-lab/
├── SignalChainLab/          Lens Studio project
│   ├── SignalChainLab.esproj  Open this file in Lens Studio
│   ├── Assets/              Scene, TypeScript scripts, 3D models, audio, and LEAF tests
│   ├── Packages/            Spectacles Interaction Kit, UI Kit, and other dependencies
│   └── Plugins/             LEAF testing plugin
├── media/                   Demo video and captions
├── bridge/                  Python WebSocket-to-Ableton bridge and its tests
├── ableton/                 Ready-to-use K-rack rack and its generator script
├── devpost/                 Contest design brief
├── .agents/, .claude/       Planning skill used for the project
├── LIVE-SETUP.md            Step-by-step Ableton Live setup
├── demo-shot-list.md        Shot list for the demo video
└── SignalChainLab-icon.png  Project icon
```

## Notes

Live mode uses a secure, authenticated WebSocket connection through a reverse SSH tunnel to the VPS; see [LIVE-SETUP.md](LIVE-SETUP.md). Demo mode does not connect to the bridge.

## License

Original code and content by Keith McKay are released under the [MIT License](LICENSE). Third-party packages and template assets from Snap and others remain under their respective licenses. Pedal names and trademarks belong to their respective owners.
