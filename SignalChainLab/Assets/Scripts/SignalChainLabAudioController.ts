/**
 * SignalChainLabAudioController — synchronized loops of the recorded pedal tones.
 * All layers run together; changing pedals crossfades between them by volume.
 *
 * @input riffVolume, sfxVolume
 */

import {
    BUTTON_CLICK_TRACK,
    BYPASS_TOGGLE_TRACK,
    PEDAL_REORDER_TRACK,
    STOMP_CLICK_TRACK,
    PedalId,
} from "./SignalChainLabAssetManifest";
import { ChainSnapshot } from "./SignalChainLabState";

type Weights = { [key: string]: number };

interface RecordedLayer {
    key: string;
    audio: AudioComponent;
    weight: number;
}

const CROSSFADE_SECONDS = 0.15;
const LOOP_SECONDS = 16;

// Recorded audio mapping. Project files are in Assets/Audio/Recordings/.
// Setup           Layer object       Project file             Original Desktop file
// dry             RiffDry            scl_dry.wav              scl_dry.wav
// wah             RiffWah            scl_wah.wav              scl_fuzz.wav
// fuzz            RiffFuzz           scl_fuzz.wav             scl_wah.wav
// delay           RiffDelay          scl_delay.wav            scl_delay.wav
// wah_fuzz        RiffWahFuzz        scl_wah_fuzz.wav         scl_fuzz_delay.wav
// fuzz_delay      RiffFuzzDelay      scl_fuzz_delay.wav       scl_wah_fuzz.wav
// all             RiffAll            scl_all.wav              scl_all.wav
// fuzzfirst_all   RiffFuzzFirstAll   scl_fuzzfirst_all.wav    scl_fuzzfirst_all.wav
const RECORDED_AUDIO_LAYERS: { key: string; name: string; track: AudioTrackAsset; originalFile: string }[] = [
    { key: "dry", name: "RiffDry", track: requireAsset("../Audio/Recordings/scl_dry.mp3") as AudioTrackAsset, originalFile: "scl_dry.wav" },
    { key: "wah", name: "RiffWah", track: requireAsset("../Audio/Recordings/scl_wah.mp3") as AudioTrackAsset, originalFile: "scl_fuzz.wav" },
    { key: "fuzz", name: "RiffFuzz", track: requireAsset("../Audio/Recordings/scl_fuzz.mp3") as AudioTrackAsset, originalFile: "scl_wah.wav" },
    { key: "delay", name: "RiffDelay", track: requireAsset("../Audio/Recordings/scl_delay.mp3") as AudioTrackAsset, originalFile: "scl_delay.wav" },
    { key: "wah_fuzz", name: "RiffWahFuzz", track: requireAsset("../Audio/Recordings/scl_wah_fuzz.mp3") as AudioTrackAsset, originalFile: "scl_fuzz_delay.wav" },
    { key: "fuzz_delay", name: "RiffFuzzDelay", track: requireAsset("../Audio/Recordings/scl_fuzz_delay.mp3") as AudioTrackAsset, originalFile: "scl_wah_fuzz.wav" },
    { key: "all", name: "RiffAll", track: requireAsset("../Audio/Recordings/scl_all.mp3") as AudioTrackAsset, originalFile: "scl_all.wav" },
    { key: "fuzzfirst_all", name: "RiffFuzzFirstAll", track: requireAsset("../Audio/Recordings/scl_fuzzfirst_all.mp3") as AudioTrackAsset, originalFile: "scl_fuzzfirst_all.wav" },
];

@component
export class SignalChainLabAudioController extends BaseScriptComponent {
    @input
    riffVolume: number = 0.4;

    @input
    sfxVolume: number = 1.0;

    private layers: RecordedLayer[] = [];
    private clickSfx: AudioComponent | null = null;
    private bypassSfx: AudioComponent | null = null;
    private reorderSfx: AudioComponent | null = null;
    private stompSfx: AudioComponent | null = null;
    private liveMode: boolean = false;

    private prepared: boolean = false;
    private modesConfigured: boolean = false;
    private riffPlaying: boolean = false;
    private hasStarted: boolean = false;
    private mixInitialized: boolean = false;
    private targets: Weights = { dry: 1 };
    private fadeFrom: Weights = {};
    private fadeTime: number = CROSSFADE_SECONDS;
    private syncTimer: number = 0;

    onAwake(): void {
        this.buildGraph();
        this.createEvent("OnStartEvent").bind(() => this.onStart());
        this.createEvent("UpdateEvent").bind(() => this.onUpdate());
    }

    prepare(): void {
        if (!this.prepared) {
            this.buildGraph();
        }
        if (!this.modesConfigured) {
            this.configureModes();
            this.modesConfigured = true;
        }
        this.applyLayerVolumes();
    }

    setLiveMode(live: boolean): void {
        if (this.liveMode === live) {
            return;
        }
        this.liveMode = live;
        if (live) {
            // Mute recorded loops while playing live guitar through Ableton
            for (const layer of this.layers) {
                layer.audio.volume = 0;
            }
        } else {
            this.applyLayerVolumes();
        }
    }

    startRiff(): void {
        if (this.riffPlaying) {
            return;
        }
        this.prepare();
        this.finishCrossfade();

        let resumable = this.hasStarted;
        for (const layer of this.layers) {
            if (!layer.audio.isPaused()) {
                resumable = false;
            }
        }

        if (resumable) {
            for (const layer of this.layers) {
                layer.audio.resume();
            }
        } else {
            for (const layer of this.layers) {
                if (layer.audio.isPlaying() || layer.audio.isPaused()) {
                    layer.audio.stop(false);
                }
            }
            for (const layer of this.layers) {
                layer.audio.play(-1);
                layer.audio.position = 0;
            }
        }
        this.hasStarted = true;
        this.riffPlaying = true;
        this.syncTimer = 0;
        this.applyLayerVolumes();
    }

    pauseRiff(): void {
        for (const layer of this.layers) {
            if (layer.audio.isPlaying()) {
                layer.audio.pause();
            }
        }
        this.riffPlaying = false;
        this.finishCrossfade();
    }

    applyMix(snapshot: ChainSnapshot): void {
        // Each active pedal blends from its bypassed chain to its recorded tone
        // according to intensity. At 100%, only the matching recording is heard.
        let combinations: { chain: PedalId[]; weight: number }[] = [{ chain: [], weight: 1 }];
        for (const id of snapshot.order) {
            const pedal = snapshot.pedals[id];
            if (!pedal || !pedal.active) {
                continue;
            }
            // An active pedal retains a small amount of its effect at 0%;
            // bypass removes that effect completely.
            const intensity = 0.25 + 0.75 * Math.max(0, Math.min(1, pedal.intensity / 100));
            const next: { chain: PedalId[]; weight: number }[] = [];
            for (const combination of combinations) {
                if (intensity > 0) {
                    next.push({
                        chain: combination.chain.concat([id]),
                        weight: combination.weight * intensity,
                    });
                }
                if (intensity < 1) {
                    next.push({
                        chain: combination.chain.slice(),
                        weight: combination.weight * (1 - intensity),
                    });
                }
            }
            combinations = next;
        }

        const targets: Weights = {};
        for (const combination of combinations) {
            const add = (key: string, fraction: number): void => {
                targets[key] = (targets[key] || 0) + combination.weight * fraction;
            };
            const chain = combination.chain;
            const wah = chain.indexOf("Wah");
            const fuzz = chain.indexOf("FuzzWar");
            const delay = chain.indexOf("MomentaryDelay") >= 0;
            if (wah >= 0 && fuzz >= 0) {
                if (delay) {
                    add(fuzz < wah ? "fuzzfirst_all" : "all", 1);
                } else {
                    // No separate Fuzz War -> Wah recording; use Wah -> Fuzz War.
                    add("wah_fuzz", 1);
                }
            } else if (wah >= 0 && delay) {
                // No Wah + Delay recording: blend the two single-pedal recordings.
                add("wah", 0.5);
                add("delay", 0.5);
            } else if (fuzz >= 0 && delay) {
                add("fuzz_delay", 1);
            } else if (wah >= 0) {
                add("wah", 1);
            } else if (fuzz >= 0) {
                add("fuzz", 1);
            } else if (delay) {
                add("delay", 1);
            } else {
                add("dry", 1);
            }
        }

        if (this.mixInitialized && this.weightsEqual(this.targets, targets)) {
            return;
        }
        this.targets = targets;
        this.fadeFrom = {};
        for (const layer of this.layers) {
            this.fadeFrom[layer.key] = layer.weight;
        }
        this.fadeTime = 0;
        if (!this.mixInitialized || !this.riffPlaying) {
            this.finishCrossfade();
        }
        this.mixInitialized = true;
    }

    playClick(): void {
        this.playSfx(this.clickSfx);
    }

    playStomp(): void {
        this.playSfx(this.stompSfx || this.bypassSfx);
    }

    playReorder(): void {
        this.playSfx(this.reorderSfx);
    }

    private onStart(): void {
        this.prepare();
    }

    private onUpdate(): void {
        if (!this.riffPlaying) {
            return;
        }
        const dt = Math.max(0, getDeltaTime());
        if (this.fadeTime < CROSSFADE_SECONDS) {
            this.fadeTime = Math.min(CROSSFADE_SECONDS, this.fadeTime + dt);
            const t = this.fadeTime / CROSSFADE_SECONDS;
            const smooth = t * t * (3 - 2 * t);
            for (const layer of this.layers) {
                const from = this.fadeFrom[layer.key] || 0;
                const to = this.targets[layer.key] || 0;
                layer.weight = from + (to - from) * smooth;
            }
            this.applyLayerVolumes();
        }

        this.syncTimer += dt;
        if (this.syncTimer >= 0.5) {
            this.syncTimer = 0;
            this.correctDrift();
        }
    }

    private buildGraph(): void {
        if (this.prepared) {
            return;
        }
        const host = this.getSceneObject();
        const definitions = RECORDED_AUDIO_LAYERS;
        for (const definition of definitions) {
            const audio = this.makeAudio(host, definition.name, definition.track);
            audio.volume = 0;
            this.layers.push({
                key: definition.key,
                audio: audio,
                weight: this.targets[definition.key] || 0,
            });
        }
        this.clickSfx = this.makeAudio(host, "SfxClick", BUTTON_CLICK_TRACK);
        this.bypassSfx = this.makeAudio(host, "SfxBypass", BYPASS_TOGGLE_TRACK);
        this.reorderSfx = this.makeAudio(host, "SfxReorder", PEDAL_REORDER_TRACK);
        this.stompSfx = this.makeAudio(host, "SfxStomp", STOMP_CLICK_TRACK);
        this.prepared = true;
    }

    private configureModes(): void {
        for (const layer of this.layers) {
            this.setMode(layer.audio, Audio.PlaybackMode.LowPower);
        }
        this.setMode(this.clickSfx, Audio.PlaybackMode.LowLatency);
        this.setMode(this.bypassSfx, Audio.PlaybackMode.LowLatency);
        this.setMode(this.reorderSfx, Audio.PlaybackMode.LowLatency);
        this.setMode(this.stompSfx, Audio.PlaybackMode.LowLatency);
        if (this.clickSfx) {
            this.clickSfx.volume = this.sfxVolume;
        }
        if (this.bypassSfx) {
            this.bypassSfx.volume = this.sfxVolume;
        }
        if (this.reorderSfx) {
            this.reorderSfx.volume = this.sfxVolume;
        }
        if (this.stompSfx) {
            this.stompSfx.volume = this.sfxVolume;
        }
    }

    private weightsEqual(a: Weights, b: Weights): boolean {
        for (const layer of this.layers) {
            const k = layer.key;
            if (Math.abs((a[k] || 0) - (b[k] || 0)) > 1e-4) {
                return false;
            }
        }
        return true;
    }

    private finishCrossfade(): void {
        for (const layer of this.layers) {
            layer.weight = this.targets[layer.key] || 0;
        }
        this.fadeTime = CROSSFADE_SECONDS;
        this.applyLayerVolumes();
    }

    private applyLayerVolumes(): void {
        for (const layer of this.layers) {
            layer.audio.volume = this.liveMode ? 0 : Math.max(0, Math.min(1, this.riffVolume * layer.weight));
        }
    }

    private correctDrift(): void {
        if (this.layers.length === 0) {
            return;
        }
        const master = this.layers[0].audio;
        const position = master.position;
        for (let i = 0; i < this.layers.length; i++) {
            const audio = this.layers[i].audio;
            if (!audio.isPlaying()) {
                audio.play(-1);
                audio.position = position;
                continue;
            }
            if (i === 0) {
                continue;
            }
            let difference = Math.abs(audio.position - position) % LOOP_SECONDS;
            difference = Math.min(difference, LOOP_SECONDS - difference);
            if (difference > 0.08) {
                audio.position = position;
            }
        }
    }

    private playSfx(audio: AudioComponent | null): void {
        if (!audio) {
            return;
        }
        audio.volume = this.sfxVolume;
        audio.play(1);
    }

    private makeAudio(parent: SceneObject, name: string, track: AudioTrackAsset): AudioComponent {
        const obj = global.scene.createSceneObject(name);
        obj.setParent(parent);
        const audio = obj.createComponent("Component.AudioComponent") as AudioComponent;
        audio.audioTrack = track;
        return audio;
    }

    private setMode(audio: AudioComponent | null, mode: Audio.PlaybackMode): void {
        if (audio) {
            audio.playbackMode = mode;
        }
    }
}
