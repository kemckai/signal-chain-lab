# Signal Chain Lab — Demo Video Shot List (< 2:00 YouTube)

**Target Runtime:** 1:50 (hard cap: under 2:00 for Learn AR with SPECS Devpost submission)
**Audience:** Devpost judges (Joe Holmes, Darlyze Calixte) & musicians/AR builders
**Judging Priorities:** Design (complete, coherent product experience), Innovation/Idea (real guitar rig + AR spatial signal chain), Presentation (clear end-to-end demo, who it's for, why it matters)

---

## How to Screen-Record the Lens Studio Preview (macOS)

1. Open `SignalChainLab/BaseTemplate.esproj` in **Lens Studio 5.25.2**.
2. Make sure **Preview 1** is set to **SPECS 27** and **Interactive Preview** mode (and enlarge the Preview 1 panel so it fills most of your screen for crisp 1080p capture).
3. If recording the Live Mode section with Ableton:
   - Double-click `~/Documents/SignalChainLab/bridge/start-bridge.command` (verify the **Bridge** dot in the lens turns green and says **Live**).
   - Arm your guitar track in Ableton Live 12 with the `SCL Pedalboard` rack loaded.
4. Press **`Cmd + Shift + 5`** on macOS.
5. Choose **Record Selected Portion** and drag the frame tightly around the **Preview 1** viewport (exclude Lens Studio chrome/toolbars).
6. Click **Options** → set **Microphone** to your studio interface/mic (or record clean audio directly in Ableton and sync in your editor for pro sound).
7. Click **Record**. Use **WASD / Q / E** to walk around the floating pedalboard, hold **Shift + drag** to look around, and **click** to pinch pedals, knobs, and buttons.
8. Press **`Cmd + Ctrl + Esc`** (or the menu-bar Stop icon) when finished.

---

## Shot-by-Shot Script & Timings (Total: 1:50)

### 0:00 – 0:15 | Shot 1 — Cold Open on Real Studio Rig (Hook)
- **Visual:** Camera on Keith in his studio plugging his guitar into his real pedalboard: **Dunlop Cry Baby Wah → Death By Audio Fuzz War → IdiotBox Quickstep Momentary Delay**. Play a punchy 2-bar riff.
- **Voiceover:** *"Every guitarist knows pedal order completely changes your tone—wah before fuzz sounds totally different from fuzz before wah. Normally testing a new order means unplugging patch cables on the floor."*

### 0:15 – 0:25 | Shot 2 — Match-Cut to AR Signal Chain Lab
- **Visual:** Tight match-cut from the physical pedalboard straight into the **Lens Studio Interactive Preview** showing the exact same 3 pedals floating in the room, with glowing patch cables and the live sound ribbon. Slowly orbit/walk slightly with WASD so judges see it's true spatial AR.
- **Voiceover:** *"This is Signal Chain Lab for Snap SPECS—my real pedals, modeled and recorded in AR, so you can rewire your signal chain in mid-air."*

### 0:25 – 0:45 | Shot 3 — Demo Mode: Play Riff, Stomp & Pedal-Styled Controls
- **Visual:** Click **Play** to start the synchronized real-pedal riff loop. Watch the glowing sound ribbon come alive. Tap **Momentary Delay** to open its Quickstep-styled control panel (dark gunmetal + retro rainbow stripes). Drag the **Intensity** slider and show the 4 3D knobs visibly rotating and the echo trail ribbon responding. Tap **Active / Bypass** to stomp it off—show the press-down animation, mechanical footswitch click, and LED dimming—then stomp back on. Dismiss via **Done** (or tap the pedal again).
- **Voiceover:** *"In Demo mode, it crossfades between 8 synchronized recordings of my actual board. Tap any pedal for a control panel styled after the real enclosure—turn the knobs, stomp it on or off, and hear and see the change immediately."*

### 0:45 – 1:08 | Shot 4 — Drag-to-Reorder & The Sound Ribbon (Hero Moment)
- **Visual:** Pinch-drag **Fuzz War** to the right slot (ahead of the Cry Baby Wah). Highlight the glowing target slot pad, the bounce snap into place, the patch cables smoothly re-routing, and the top HUD updating to `Guitar → Fuzz War → Wah → Delay → Amp`. Pause 3 seconds so judges *hear* the dramatic Fuzz-before-Wah tonal shift and *see* the jagged fuzz spikes hit the ribbon before the wah sweep. Also tap Cry Baby to flash its black/chrome/red treadle panel and rock the treadle sweep.
- **Voiceover:** *"Grab a pedal and drop it into a new slot—patch cables re-route smoothly, the board snaps with a bounce, and the sound ribbon shows you what's happening to your tone: jagged spikes for Fuzz War, sweeping waves for Cry Baby, and trailing echo ribbons for Quickstep."*

### 1:08 – 1:35 | Shot 5 — Live Mode with Real Guitar + Ableton Bridge
- **Visual:** Picture-in-picture or split-screen: Keith playing his real guitar live in the studio on one side, Lens Studio Preview + Ableton Live 12 (`SCL Pedalboard`) on the other. Tap **Demo → Live** in the lens transport bar (recorded loops mute, green **Live** bridge badge glowing). While strumming live, stomp Fuzz War on/off and sweep the Cry Baby slider in AR—show Ableton's macros responding in real time with zero-lag studio guitar tone.
- **Voiceover:** *"And because glasses can't take a quarter-inch guitar cable, Live mode turns the AR board into a real-time wireless controller for Ableton Live over WebSockets—zero-lag studio sound, controlled right in your room."*

### 1:35 – 1:50 | Shot 6 — Design Process & Closing
- **Visual:** Quick 3-second flash of the `devpost/` design brief / Lens Studio scene + final clean hero shot of the floating pedalboard with glowing cables and ribbon.
- **Voiceover:** *"Planned with the Devpost Learn skill pack and built with CLAD and LEAF automated tests in Lens Studio, Signal Chain Lab is built for guitarists and sound designers who want to experiment with tone spatially. Thanks for watching!"*

---

## Pre-Upload Checklist
- [ ] Under 2:00 total runtime (aim for 1:45–1:50)
- [ ] Uploaded as **Public** on YouTube
- [ ] Audio levels balanced (voiceover clear over guitar, no clipping)
- [ ] GitHub repo includes Lens Studio project files + root `devpost/` planning folder
- [ ] Submitted on Devpost before **Jan 25, 2027, 4:00 PM CST**
