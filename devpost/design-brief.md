---
status: approved
---

# Design brief: Signal Chain Lab

<!-- Filled in by plan-lens from the learner's interview. Use the learner's words. Mark any value they didn't choose as (default). -->

## The one spatial moment
You look down at your studio desk or floor and see a life-size 3D guitar pedalboard with your three pedals (Wah, Fuzz War, and Momentary Delay) wired together by glowing animated patch cables from guitar input to amp. Instead of unplugging real patch cables to hear how pedal order changes your tone, you pinch a pedal to swap its slot in the chain, watch the glowing audio waveform warp and re-route through the cables in real time, and pinch a pedal's floating controls to twist its intensity or bypass it while hearing the tone shift immediately.

## Why it belongs on glasses
- Uses: draws in the world, leaves your body free, shares your view
- Why it's better than the phone or laptop version: Real-scale pedals sit right in your space where a pedalboard belongs—you can look down at the full signal path, reach out to reorder pedals without unplugging cables, and see how each effect transforms the glowing waveform flowing from guitar (right) to amp (left) without hunching over a flat DAW menu.

## Product or overlay
- Type: product (a standalone spatial pedalboard and signal-chain lab you can place on your desk or studio floor)
- What the real version would sense: Your physical desk or floor surface, live guitar audio input, and hand gestures over real hardware pedals.
- Stand-in for the preview: A real-scale 3D pedalboard anchored in front of the user with three distinct, brightly lit 3D pedals (**Wah**, **Fuzz War**, and **Momentary Delay**), glowing animated patch cables connecting Guitar Input (right) → Slot 1 → Slot 2 → Slot 3 → Amp (left), and a built-in looping guitar riff whose audio audibly changes with both pedal order (e.g., Wah → Fuzz → Delay vs. Fuzz → Wah → Delay) and each pedal's active/bypass and intensity settings (default).

## Where things live
- Where the user is looking during the main task: Sitting or standing at the studio desk, looking slightly down at the pedalboard about 65–85 cm away (default).
- Pedalboard deck: Anchored ~75 cm in front of the user at comfortable tabletop height (~75 cm off the floor for easy viewing and reach in preview), ~70 cm wide × 32 cm deep, angled ~15° toward the user (default).
- Three pedal slots (standard right-to-left guitar chain):
  - Slot 1 (Right, near Guitar Input): **Wah** (~10 cm × 22 cm × 7 cm, bright cyan accent) (default).
  - Slot 2 (Center): **Fuzz War** (~12 cm × 15 cm × 6 cm, bright orange/magenta accent) (default).
  - Slot 3 (Left, near Amp Output): **Momentary Delay** (~11 cm × 14 cm × 6 cm, bright electric green accent) (default).
- Glowing signal cables & waveform ribbon: Bright animated light pulses and waveform segments flowing right-to-left from Guitar Input → Slot 1 → Slot 2 → Slot 3 → Amp, visibly changing color and shape after each active pedal (Wah adds a smooth sweeping wave, Fuzz War adds jagged high-energy harmonics, Momentary Delay adds trailing echo pulses) (default).
- Compact chain order readout: A single clean, light-colored text line along the back edge of the board (e.g., `Guitar → Wah → Fuzz War → Delay → Amp`) that pulses briefly whenever the order changes (default).
- Floating pedal control bar (only above the selected pedal): Floats ~14 cm above the selected pedal, ~24 cm × 15 cm, angled toward the user, with a big **Active / Bypass** toggle, a big **Intensity** slider (0–100%), **Move Left** and **Move Right** reorder buttons (alongside direct drag-to-slot), and a **Done** button (default).
- Play / Pause Riff button: Clear transport button at the front-right corner near the Guitar Input jack to start or stop the looping guitar riff (default).

## Hands and input
- Start / stop guitar riff: Pinch the **Play / Pause** button at the Guitar Input jack (default).
- Select a pedal & open controls: Pinch directly on **Wah**, **Fuzz War**, or **Momentary Delay** to highlight it and open its floating control bar (default).
- Reorder the signal chain: Pinch-and-drag a pedal onto another slot (slots highlight when hovered), or pinch **Move Left** / **Move Right** in its control bar to swap positions cleanly; the cables, waveform, chain readout, and audio tone update immediately (default).
- Tweak a pedal's effect: Pinch **Active / Bypass** or drag the **Intensity** slider (0–100%) to hear and see the waveform change in real time (default).
- Dismiss controls: Pinch **Done** to collapse the control bar back down so only the board and glowing waveform remain (default).
- Targets are big and highlight when aimed at.
- Voice (if any) and the button that does the same job: None required; all actions are standard SIK pinch buttons, drag targets, and sliders (default).

## When things show
- Pedalboard, 3 pedals, glowing signal cables, chain readout, and Play/Pause button: Always visible while using the Lens (default).
- Floating pedal control bar: Shows only above the currently selected pedal, and hides when you pinch **Done** or select another pedal (default).
- If something needs attention out of view: Not needed—the entire pedalboard and every control sit inside the user's forward field of view during the main task (default).

## Done criteria
Each one can be checked in Lens Studio's preview.
1. Looking at the pedalboard, all three pedals (Wah on right, Fuzz War in center, Momentary Delay on left) sit at real scale with glowing right-to-left signal cables and a readable chain readout, and no floating control bar cluttering the view.
2. Pinching **Play** starts the looping guitar riff and animates glowing waveform pulses flowing right-to-left from Guitar Input through all three pedals to the Amp.
3. Reordering **Fuzz War** before **Wah** (by dragging or pinching **Move Right**) swaps their slots, updates the chain readout to `Guitar → Fuzz War → Wah → Delay → Amp`, visibly changes the waveform shape along the cables, and audibly changes the guitar tone.
4. Pinching **Momentary Delay** opens its floating control bar above the pedal; dragging its **Intensity** slider or toggling **Bypass** audibly changes the delay echoes and updates the trailing pulse animation on the cable to the Amp.
5. Pinching **Done** hides the floating control bar so the view returns cleanly to the pedalboard and glowing signal path.

## Out of scope
- Live audio input from a physical electric guitar or external audio interface.
- Real-world camera recognition of physical pedals on the floor.
- Cloud preset saving or DAW plugin export.

## Risks and open questions
- Feel unproven until tested on real SPECS hardware: pinch-dragging pedals comfortably at floor vs. tabletop height, neck comfort when looking down for several minutes, and additive waveguide brightness of glowing waveforms in a sunlit room.

## Build notes for CLAD
- Build for SPECS so it runs and can be demonstrated in Lens Studio's preview. No SPECS device is available.
- Use Spectacles Interaction Kit (SIK) and UI Kit for all interactions, so they work with the mouse in Interactive Preview and with LEAF.
- Build any stand-in exactly as described above, and keep it obvious in the scene.
- Use real-world scale in centimeters. Keep content inside the user's view during the main task.
- The display is additive: black renders as transparent. Don't rely on black or very dark content to be seen; keep text light and readable from where the user stands.
- Get the basic flow working first, then add detail.
- Write LEAF scenarios for each done criterion, run them in preview, and report which pass. Say which criteria have no test.
- Don't record, identify, or follow people.

## After the build: judge it
This part is for you, after CLAD finishes.

1. **Does it work?** Ask your agent which LEAF tests passed and which done criteria have no test.
2. **Walk around it.** Open the preview in Interactive Preview. Use WASD to move, Q and E to go down and up, and right-drag (or hold Shift) to look around. Clicking acts as a pinch. Stand where a user would and look at the task.
3. **Ask the three questions.**
   - Does it use what I'm looking at?
   - Does it put something in my space, where it belongs?
   - Does it free my hands or let me keep my eyes up?
   - Would it be just as good on a phone? If so, what would make it need the glasses?
4. **Check comfort.**
   - Everything I need is in view while I do the task. Nothing sits at the edges, behind me, or stuck to my face.
   - Every control is within reach of someone standing there.
   - Text reads easily from where I stand. No dark UI disappearing.
   - Things show when needed and get out of the way.
5. **Label what you know.** Write "logic proven" next to anything the tests and preview show working, and "feel unproven" next to anything only real glasses could tell you (comfort over time, real hand tracking, real recognition).
6. **Fix with design notes, not code.** Tell your agent what to change in design terms, for example: "Move the step card 15 cm lower and next to the pan. Make the Next button twice as big. Re-run the tests." If a fix takes under a minute, like nudging a panel, do it yourself in the scene.
7. **Submit.** Record a video under 3 minutes of your Lens in the preview, public on YouTube. Make your repo public with your Lens Studio project and this `devpost/` folder. Details are on the hackathon site: https://learn-specs.devpost.com/resources
