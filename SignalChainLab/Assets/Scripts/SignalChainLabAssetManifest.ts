/**
 * SignalChainLabAssetManifest — stable paths, authored root names, AABB sizes, display labels,
 * pedal LED/cable colors, and pedal-specific control panel themes.
 * Owns requireAsset literals for meshes, SFX, music, and icons. Does not touch the scene graph.
 */

export const PEDALBOARD_PREFAB = requireAsset("../GeneratedMeshes/Pedalboard.glb") as ObjectPrefab;
export const WAH_PREFAB = requireAsset("../GeneratedMeshes/Wah.glb") as ObjectPrefab;
export const FUZZ_WAR_PREFAB = requireAsset("../GeneratedMeshes/FuzzWar.glb") as ObjectPrefab;
export const MOMENTARY_DELAY_PREFAB = requireAsset("../GeneratedMeshes/MomentaryDelay.glb") as ObjectPrefab;
export const GUITAR_INPUT_PREFAB = requireAsset("../GeneratedMeshes/GuitarInput.glb") as ObjectPrefab;
export const AMP_PREFAB = requireAsset("../GeneratedMeshes/Amp.glb") as ObjectPrefab;

export const GUITAR_RIFF_TRACK = requireAsset("../GeneratedSFX/GuitarRiff.wav") as AudioTrackAsset;
export const BUTTON_CLICK_TRACK = requireAsset("../GeneratedSFX/ButtonClick.wav") as AudioTrackAsset;
export const BYPASS_TOGGLE_TRACK = requireAsset("../GeneratedSFX/BypassToggle.wav") as AudioTrackAsset;
export const PEDAL_REORDER_TRACK = requireAsset("../GeneratedSFX/PedalReorder.wav") as AudioTrackAsset;
export const STOMP_CLICK_TRACK = requireAsset("../GeneratedSFX/StompClick.wav") as AudioTrackAsset;

export const ICON_PLAY_ARROW = requireAsset("../Icons/play_arrow.png") as Texture;
export const ICON_DONE = requireAsset("../Icons/done.png") as Texture;
export const ICON_POWER = requireAsset("../Icons/power_settings_new.png") as Texture;
export const ICON_TUNE = requireAsset("../Icons/tune.png") as Texture;
/** Bright unlit/additive ribbon material. Never clone dark pedal PBR for cables. */
export const CABLE_LINE_MATERIAL = requireAsset("../Materials/CableGlow.mat") as Material;
/** Package-catalog icons wired by bootstrap as Texture inputs on the UI module. */
export const ICON_PAUSE_REF = "pause.png";
export const ICON_CHEVRON_LEFT_REF = "chevron_left.png";
export const ICON_CHEVRON_RIGHT_REF = "chevron_right.png";

export const ROOT_SIGNAL_CHAIN_LAB = "SignalChainLabRoot";
export const ROOT_PEDALBOARD = "Pedalboard";
export const ROOT_GUITAR_INPUT = "GuitarInput";
export const ROOT_AMP = "Amp";
export const ROOT_SLOT_1 = "Slot1";
export const ROOT_SLOT_2 = "Slot2";
export const ROOT_SLOT_3 = "Slot3";
export const ROOT_WAH = "Wah";
export const ROOT_FUZZ_WAR = "FuzzWar";
export const ROOT_MOMENTARY_DELAY = "MomentaryDelay";
export const ROOT_CABLE = "CableRoot";
export const ROOT_CHAIN_READOUT = "chainReadout";
export const ROOT_PLAY_PAUSE = "playPauseButton";
export const ROOT_CONTROL_BAR = "pedalControlBar";
export const ROOT_MAIN = "SignalChainLabMain";
export const ROOT_AUDIO = "SignalChainLabAudio";
export const ROOT_INTERACTIONS = "SignalChainLabInteractions";
export const ROOT_CABLES = "SignalChainLabCableController";

/** Real aabb_cm from mesh generation (displayed size at default GLB scale). */
export const AABB_PEDALBOARD = new vec3(70.0, 4.0, 32.0);
export const AABB_WAH = new vec3(10.0, 7.0, 22.0);
export const AABB_FUZZ_WAR = new vec3(12.0, 6.0, 15.0);
export const AABB_MOMENTARY_DELAY = new vec3(11.0, 6.0, 14.0);
export const AABB_GUITAR_INPUT = new vec3(8.0, 6.0, 8.0);
export const AABB_AMP = new vec3(12.0, 10.0, 10.0);
export const AABB_SLOT = new vec3(14.0, 2.0, 24.0);

export const AABB_CENTER_Y_WAH = 3.5;
export const AABB_CENTER_Y_FUZZ_WAR = 3.0;
export const AABB_CENTER_Y_MOMENTARY_DELAY = 3.0;
export const AABB_CENTER_Y_GUITAR_INPUT = 3.0;
export const AABB_CENTER_Y_AMP = 5.0;
export const AABB_CENTER_Y_PEDALBOARD = 2.0;

export type PedalId = "Wah" | "FuzzWar" | "MomentaryDelay";

export const DEFAULT_SLOT_ORDER: PedalId[] = ["Wah", "FuzzWar", "MomentaryDelay"];

export const PEDAL_CHAIN_LABEL: { [id: string]: string } = {
    Wah: "Wah",
    FuzzWar: "Fuzz War",
    MomentaryDelay: "Delay",
};

export const PEDAL_CONTROL_LABEL: { [id: string]: string } = {
    Wah: "CRY BABY WAH",
    FuzzWar: "FUZZ WAR",
    MomentaryDelay: "Momentary Delay",
};

export const PEDAL_SLIDER_LABEL: { [id: string]: string } = {
    Wah: "Treadle Sweep",
    FuzzWar: "Fuzz Gain",
    MomentaryDelay: "Delay Intensity",
};

export const PEDAL_AABB: { [id: string]: vec3 } = {
    Wah: AABB_WAH,
    FuzzWar: AABB_FUZZ_WAR,
    MomentaryDelay: AABB_MOMENTARY_DELAY,
};

export const PEDAL_CENTER_Y: { [id: string]: number } = {
    Wah: AABB_CENTER_Y_WAH,
    FuzzWar: AABB_CENTER_Y_FUZZ_WAR,
    MomentaryDelay: AABB_CENTER_Y_MOMENTARY_DELAY,
};

/** Half-width (cm) to side 1/4" jack anchor so patch cables route cleanly outside enclosures. */
export const PEDAL_JACK_HALF_X: { [id: string]: number } = {
    Wah: 5.5,
    FuzzWar: 6.4,
    MomentaryDelay: 4.9,
};

export const PEDAL_GLOW: { [id: string]: vec4 } = {
    Wah: new vec4(0.15, 0.92, 1.0, 1.0),
    FuzzWar: new vec4(1.0, 0.18, 0.42, 1.0),
    MomentaryDelay: new vec4(0.22, 1.0, 0.52, 1.0),
};

export const PEDAL_LED_ON: { [id: string]: vec4 } = {
    Wah: new vec4(0.15, 0.95, 1.0, 1.0),
    FuzzWar: new vec4(1.0, 0.12, 0.18, 1.0),
    MomentaryDelay: new vec4(1.0, 0.25, 0.12, 1.0),
};

export const PEDAL_LED_OFF: { [id: string]: vec4 } = {
    Wah: new vec4(0.06, 0.12, 0.15, 1.0),
    FuzzWar: new vec4(0.16, 0.04, 0.05, 1.0),
    MomentaryDelay: new vec4(0.14, 0.06, 0.04, 1.0),
};

export const DRY_CABLE_COLOR = new vec4(0.75, 0.88, 1.0, 1.0);
export const BYPASS_CABLE_COLOR = new vec4(0.25, 0.28, 0.34, 1.0);
export const AMP_CABLE_COLOR = new vec4(1.0, 0.82, 0.32, 1.0);

export interface PedalPanelTheme {
    plateColor: vec4;
    headerColor: vec4;
    textColor: vec4;
    topBarColor: vec4;
    bottomBarColor: vec4;
    accentStripeColors: vec4[];
    sliderLabel: string;
}

export const PEDAL_PANEL_THEME: { [id: string]: PedalPanelTheme } = {
    Wah: {
        plateColor: new vec4(0.08, 0.09, 0.11, 0.95),
        headerColor: new vec4(1.0, 1.0, 1.0, 1.0),
        textColor: new vec4(0.95, 0.96, 0.98, 1.0),
        topBarColor: new vec4(0.82, 0.85, 0.90, 1.0),
        bottomBarColor: new vec4(0.85, 0.14, 0.18, 1.0),
        accentStripeColors: [new vec4(0.82, 0.85, 0.90, 1.0), new vec4(0.85, 0.14, 0.18, 1.0)],
        sliderLabel: "Treadle Sweep",
    },
    FuzzWar: {
        plateColor: new vec4(0.14, 0.13, 0.14, 0.96),
        headerColor: new vec4(1.0, 0.26, 0.36, 1.0),
        textColor: new vec4(0.96, 0.95, 0.93, 1.0),
        topBarColor: new vec4(0.92, 0.91, 0.88, 1.0),
        bottomBarColor: new vec4(0.90, 0.12, 0.22, 1.0),
        accentStripeColors: [new vec4(0.92, 0.91, 0.88, 1.0), new vec4(0.06, 0.06, 0.06, 1.0), new vec4(0.90, 0.12, 0.22, 1.0)],
        sliderLabel: "Fuzz Gain",
    },
    MomentaryDelay: {
        plateColor: new vec4(0.10, 0.11, 0.13, 0.95),
        headerColor: new vec4(1.0, 0.78, 0.22, 1.0),
        textColor: new vec4(0.96, 0.96, 0.94, 1.0),
        topBarColor: new vec4(0.95, 0.48, 0.12, 1.0),
        bottomBarColor: new vec4(0.32, 0.78, 0.30, 1.0),
        accentStripeColors: [
            new vec4(0.88, 0.22, 0.24, 1.0),
            new vec4(0.96, 0.51, 0.12, 1.0),
            new vec4(0.99, 0.74, 0.16, 1.0),
            new vec4(0.36, 0.76, 0.28, 1.0),
        ],
        sliderLabel: "Intensity",
    },
};

export function chainReadoutText(order: PedalId[]): string {
    const names: string[] = ["Guitar"];
    for (let i = 0; i < order.length; i++) {
        names.push(PEDAL_CHAIN_LABEL[order[i]]);
    }
    names.push("Amp");
    return names.join(" → ");
}
