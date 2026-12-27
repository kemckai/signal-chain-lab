/**
 * SignalChainLabCableController — Smoothly re-routing BezierLine patch cables plus a dual-layer
 * MeshBuilder sound ribbon (primary signal wave + ghostly trailing delay echo ribbon).
 *
 * Patch cables run Guitar Input -> Pedal 0 -> Pedal 1 -> Pedal 2 -> Amp using side-jack anchors
 * so cables arc cleanly between enclosures without clipping through pedal bodies.
 *
 * Sound ribbon physics:
 *   - Dry: smooth traveling sine pulse
 *   - Wah: sweeping resonant formant envelope
 *   - Fuzz War: sharp jagged harmonic clipping spikes
 *   - Momentary Delay: pulsing ripples + secondary phase-lagged echo trail ribbon
 */

import { BezierLine } from "BezierLine.lspkg/Scripts/BezierLine";
import {
    AMP_CABLE_COLOR,
    BYPASS_CABLE_COLOR,
    CABLE_LINE_MATERIAL,
    DRY_CABLE_COLOR,
    PEDAL_GLOW,
    PEDAL_JACK_HALF_X,
    PedalId,
} from "./SignalChainLabAssetManifest";
import { ChainSnapshot } from "./SignalChainLabState";
import { SignalChainLabBridgeClient } from "./SignalChainLabBridgeClient";

const CABLE_COUNT = 4;
const WAVE_SAMPLES = 44;
const WAVE_LIFT_CM = 2.6;
const WAVE_HALF_WIDTH_CM = 0.65;
const ECHO_LIFT_CM = 4.1;
const ECHO_HALF_WIDTH_CM = 0.42;
const CABLE_RENDER_ORDER = 20;
const REROUTE_SMOOTH_SPEED = 14.0;

@component
export class SignalChainLabCableController extends BaseScriptComponent {
    @input
    cableRoot!: SceneObject;

    @input
    guitarInput!: SceneObject;

    @input
    amp!: SceneObject;

    @input
    wahPedal!: SceneObject;

    @input
    fuzzWarPedal!: SceneObject;

    @input
    momentaryDelayPedal!: SceneObject;

    @input
    camera!: Camera;

    @input
    @allowUndefined
    lineMaterial!: Material;

    @input
    cableThicknessCm: number = 1.4;

    @input
    pulseSpeed: number = 0.55;

    private lines: BezierLine[] = [];
    private lineMats: Material[] = [];
    private startAnchors: SceneObject[] = [];
    private endAnchors: SceneObject[] = [];
    private startTargets: vec3[] = [];
    private endTargets: vec3[] = [];
    private anchorsInitialized: boolean = false;

    private waveObj: SceneObject | null = null;
    private waveBuilder: MeshBuilder | null = null;
    private waveMat: Material | null = null;

    private echoObj: SceneObject | null = null;
    private echoBuilder: MeshBuilder | null = null;
    private echoMat: Material | null = null;

    private waveReady: boolean = false;
    private playing: boolean = false;
    private liveMode: boolean = false;
    private snapshot: ChainSnapshot | null = null;
    static instance: SignalChainLabCableController | null = null;
    private liveMix: number = 0;
    private liveLevel: number = 0;
    private livePeaks: number[] = new Array(64).fill(0);
    private lastTravel: number = 0;
    private lastActive: boolean = false;
    private built: boolean = false;

    onAwake(): void {
        SignalChainLabCableController.instance = this;
        if (
            !this.cableRoot ||
            !this.guitarInput ||
            !this.amp ||
            !this.wahPedal ||
            !this.fuzzWarPedal ||
            !this.momentaryDelayPedal ||
            !this.camera
        ) {
            print("SignalChainLabCableController: required @input not wired.");
            return;
        }
        this.createEvent("OnStartEvent").bind(() => this.onStart());
        this.createEvent("UpdateEvent").bind(() => this.onUpdate());
    }

    applyChain(snapshot: ChainSnapshot): void {
        this.snapshot = snapshot;
        this.liveMode = snapshot.liveMode === true;
        if (!this.built) {
            this.buildCables();
        }
        this.updateTargetEndpoints(snapshot, !this.anchorsInitialized);
        this.applySegmentTints(snapshot);
        this.rebuildWaveforms();
    }

    setPlaying(playing: boolean): void {
        this.playing = playing;
        this.rebuildWaveforms();
    }

    setLiveMode(live: boolean): void {
        this.liveMode = live;
        this.rebuildWaveforms();
    }

    private onStart(): void {
        this.buildCables();
        if (this.snapshot) {
            this.updateTargetEndpoints(this.snapshot, true);
            this.applySegmentTints(this.snapshot);
            this.rebuildWaveforms();
        }
    }

    private onUpdate(): void {
        if (!this.built) {
            return;
        }
        const dt = Math.min(0.05, Math.max(0.001, getDeltaTime()));
        if (this.snapshot) {
            this.updateTargetEndpoints(this.snapshot, false);
        }
        const moved = this.stepSmoothAnchors(dt);
        const audio = this.liveMode ? SignalChainLabBridgeClient.getFreshAudio() : null;
        const previousMix = this.liveMix;
        this.liveMix += ((audio ? 1 : 0) - this.liveMix) * (1 - Math.exp(-dt * 12));
        if (!audio && this.liveMix < 0.002) {
            this.liveMix = 0;
        }
        if (audio) {
            const alpha = 1 - Math.exp(-dt * 22);
            this.liveLevel += (audio.level - this.liveLevel) * alpha;
            for (let i = 0; i < 64; i++) {
                this.livePeaks[i] += (audio.peaks[i] - this.livePeaks[i]) * alpha;
            }
        }
        if (moved || this.playing || this.liveMode || previousMix > 0) {
            this.rebuildWaveforms();
        }
    }

    private buildCables(): void {
        if (this.built) {
            return;
        }
        const base = this.resolveMaterial();
        if (!base) {
            print("SignalChainLabCableController: no line material available.");
            return;
        }
        this.lines = [];
        this.lineMats = [];
        this.startAnchors = [];
        this.endAnchors = [];
        this.startTargets = [];
        this.endTargets = [];

        for (let i = 0; i < CABLE_COUNT; i++) {
            const sObj = global.scene.createSceneObject("CableStart_" + i);
            sObj.setParent(this.cableRoot);
            const eObj = global.scene.createSceneObject("CableEnd_" + i);
            eObj.setParent(this.cableRoot);
            this.startAnchors.push(sObj);
            this.endAnchors.push(eObj);
            this.startTargets.push(vec3.zero());
            this.endTargets.push(vec3.zero());

            const mat = base.clone();
            this.prepareGlowPass(mat, DRY_CABLE_COLOR);
            const line = BezierLine.createBezierLine(this.cableRoot, mat);
            line.camera = this.camera;
            line.width = this.cableThicknessCm;
            line.segments = 24;
            line.faceCamera = true;
            line.setControlOffsets(4.5, -4.5);
            line.setEndpoints(sObj, eObj);
            line.markDirty();
            this.raiseRenderOrder(line.getSceneObject());
            this.lines.push(line);
            this.lineMats.push(mat);
        }
        this.ensureWaveforms(base);
        this.built = this.lines.length === CABLE_COUNT;
        print("SignalChainLabCableController: built smooth patch cables + dual-layer sound ribbon.");
    }

    private updateTargetEndpoints(snapshot: ChainSnapshot, snapNow: boolean): void {
        if (this.lines.length !== CABLE_COUNT) {
            return;
        }
        const p0 = this.pedalObject(snapshot.order[0]);
        const p1 = this.pedalObject(snapshot.order[1]);
        const p2 = this.pedalObject(snapshot.order[2]);

        const gPos = this.guitarInput.getTransform().getWorldPosition().add(new vec3(0, 2.5, 0));
        const aPos = this.amp.getTransform().getWorldPosition().add(new vec3(0, 2.5, 0));

        const p0In = this.jackWorldPos(p0, snapshot.order[0], true);
        const p0Out = this.jackWorldPos(p0, snapshot.order[0], false);
        const p1In = this.jackWorldPos(p1, snapshot.order[1], true);
        const p1Out = this.jackWorldPos(p1, snapshot.order[1], false);
        const p2In = this.jackWorldPos(p2, snapshot.order[2], true);
        const p2Out = this.jackWorldPos(p2, snapshot.order[2], false);

        const pairs: [vec3, vec3][] = [
            [gPos, p0In],
            [p0Out, p1In],
            [p1Out, p2In],
            [p2Out, aPos],
        ];

        for (let i = 0; i < CABLE_COUNT; i++) {
            this.startTargets[i] = pairs[i][0];
            this.endTargets[i] = pairs[i][1];
            if (snapNow) {
                this.startAnchors[i].getTransform().setWorldPosition(pairs[i][0]);
                this.endAnchors[i].getTransform().setWorldPosition(pairs[i][1]);
                this.lines[i].markDirty();
                this.lines[i].forceRebuild();
            }
        }
        this.anchorsInitialized = true;
    }

    private stepSmoothAnchors(dt: number): boolean {
        const alpha = 1 - Math.exp(-REROUTE_SMOOTH_SPEED * dt);
        let anyMoved = false;
        for (let i = 0; i < CABLE_COUNT; i++) {
            const st = this.startAnchors[i].getTransform();
            const et = this.endAnchors[i].getTransform();
            const sCur = st.getWorldPosition();
            const eCur = et.getWorldPosition();
            const sDst = this.startTargets[i];
            const eDst = this.endTargets[i];
            const sDist = sCur.distance(sDst);
            const eDist = eCur.distance(eDst);
            if (sDist > 0.02 || eDist > 0.02) {
                st.setWorldPosition(sDist > 0.02 ? vec3.lerp(sCur, sDst, alpha) : sDst);
                et.setWorldPosition(eDist > 0.02 ? vec3.lerp(eCur, eDst, alpha) : eDst);
                this.lines[i].markDirty();
                this.lines[i].forceRebuild();
                anyMoved = true;
            }
        }
        return anyMoved;
    }

    private jackWorldPos(pedal: SceneObject, id: PedalId, isInputRight: boolean): vec3 {
        const halfX = PEDAL_JACK_HALF_X[id] || 5.5;
        const local = new vec3(isInputRight ? halfX : -halfX, 2.3, 0.5);
        return pedal.getTransform().getWorldTransform().multiplyPoint(local);
    }

    private applySegmentTints(snapshot: ChainSnapshot): void {
        for (let i = 0; i < CABLE_COUNT; i++) {
            const tint = this.segmentColor(snapshot, i);
            this.tint(this.lineMats[i], tint);
        }
    }

    private segmentColor(snapshot: ChainSnapshot, segmentIndex: number): vec4 {
        if (segmentIndex <= 0) {
            return DRY_CABLE_COLOR;
        }
        const pedalId = snapshot.order[segmentIndex - 1];
        const pedal = snapshot.pedals[pedalId];
        if (pedal && pedal.active) {
            return PEDAL_GLOW[pedalId];
        }
        if (segmentIndex === CABLE_COUNT - 1) {
            return AMP_CABLE_COLOR;
        }
        return BYPASS_CABLE_COLOR;
    }

    private ensureWaveforms(base: Material): void {
        if (this.waveReady) {
            return;
        }
        // Primary sound ribbon
        const primary = this.createRibbonLayer("WaveformRibbon", base, DRY_CABLE_COLOR, CABLE_RENDER_ORDER + 1);
        this.waveObj = primary.obj;
        this.waveMat = primary.mat;
        this.waveBuilder = primary.builder;

        // Secondary ghostly trailing echo ribbon (visible when Delay is active)
        const echo = this.createRibbonLayer("DelayEchoRibbon", base, PEDAL_GLOW.MomentaryDelay, CABLE_RENDER_ORDER + 2);
        this.echoObj = echo.obj;
        this.echoMat = echo.mat;
        this.echoBuilder = echo.builder;

        this.rebuildWaveforms();
        primary.rmv.mesh = this.waveBuilder.getMesh();
        echo.rmv.mesh = this.echoBuilder.getMesh();
        this.waveReady = true;
    }

    private createRibbonLayer(
        name: string,
        base: Material,
        color: vec4,
        renderOrder: number
    ): { obj: SceneObject; mat: Material; builder: MeshBuilder; rmv: RenderMeshVisual } {
        const obj = global.scene.createSceneObject(name);
        obj.setParent(this.cableRoot);
        obj.getTransform().setLocalPosition(vec3.zero());
        obj.getTransform().setLocalRotation(quat.quatIdentity());
        const rmv = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
        const mat = base.clone();
        this.prepareGlowPass(mat, color);
        rmv.mainMaterial = mat;
        rmv.setRenderOrder(renderOrder);
        const builder = new MeshBuilder([
            { name: "position", components: 3 },
            { name: "normal", components: 3, normalized: true },
            { name: "texture0", components: 2 },
        ]);
        builder.topology = MeshTopology.Triangles;
        builder.indexType = MeshIndexType.UInt16;
        return { obj: obj, mat: mat, builder: builder, rmv: rmv };
    }

    private rebuildWaveforms(): void {
        if (!this.waveBuilder || !this.echoBuilder || this.lines.length !== CABLE_COUNT) {
            return;
        }
        const activeEnergy = this.playing || this.liveMode;
        const time = getTime();
        const travel = activeEnergy ? (time * this.pulseSpeed) % 1 : (time * 0.12) % 1;
        this.lastTravel = travel;
        this.lastActive = activeEnergy;

        // Tint primary ribbon to match the dominant active effect in the chain
        if (this.waveMat && this.snapshot) {
            this.tint(this.waveMat, this.dominantRibbonColor(this.snapshot));
        }

        // Build primary glowing signal ribbon across all 4 segments
        this.fillRibbonMesh(this.waveBuilder, this.waveObj, travel, WAVE_LIFT_CM, WAVE_HALF_WIDTH_CM, false, activeEnergy);

        // Show trailing echo ribbon only when MomentaryDelay is active
        const delayActive = this.snapshot !== null && this.snapshot.pedals.MomentaryDelay.active;
        if (this.echoObj) {
            this.echoObj.enabled = delayActive;
        }
        if (delayActive) {
            if (this.echoMat) {
                const c = PEDAL_GLOW.MomentaryDelay;
                this.tint(this.echoMat, new vec4(c.x * 0.7, c.y * 0.7, c.z * 0.7, 0.75));
            }
            const echoTravel = (travel - 0.18 + 1) % 1;
            this.fillRibbonMesh(this.echoBuilder, this.echoObj, echoTravel, ECHO_LIFT_CM, ECHO_HALF_WIDTH_CM, true, activeEnergy);
        }
    }

    private fillRibbonMesh(
        builder: MeshBuilder,
        hostObj: SceneObject | null,
        travel: number,
        liftCm: number,
        halfWidthCm: number,
        isEcho: boolean,
        activeEnergy: boolean
    ): void {
        const existing = builder.getVerticesCount();
        if (existing > 0) {
            builder.eraseIndices(0, builder.getIndicesCount());
            builder.eraseVertices(0, existing);
        }
        const verts: number[] = [];
        const indices: number[] = [];
        let vertIndex = 0;

        for (let c = 0; c < CABLE_COUNT; c++) {
            const line = this.lines[c];
            for (let s = 0; s <= WAVE_SAMPLES; s++) {
                const t = s / WAVE_SAMPLES;
                const point = line.getPointAtT(t);
                const tangent = line.getTangentAtT(t);
                if (!point || !tangent) {
                    continue;
                }
                const disp = this.waveDisplacement(c, t, travel, isEcho, activeEnergy);
                if (!this.liveMode) {
                    const u0 = (c + t) / CABLE_COUNT;
                    const amp = activeEnergy ? 1.0 : 0.3;
                    disp.y = 0.6 + amp * (0.9 * Math.sin(u0 * Math.PI * 8 - getTime() * 5.0)
                        + 0.35 * Math.sin(u0 * Math.PI * 14 - getTime() * 3.1));
                }
            if (this.liveMix > 0) {
                const idx = Math.min(63, Math.floor(((c + t) / CABLE_COUNT) * 64));
                const real = this.livePeaks[idx] * (1.4 + 1.6 * this.liveLevel) * (isEcho ? 0.65 : 1);
                disp.y = disp.y * (1 - this.liveMix) + real * this.liveMix;
                disp.z *= 1 - this.liveMix;
            }
                // One continuous, camera-facing ribbon across the front of the board,
                // clear of the pedal bodies.
                const u = (c + t) / CABLE_COUNT;
                const envelope = Math.sin(Math.PI * u);
                const wave = Math.max(-1.0, Math.min(1.0, (disp.y - 0.6) * 0.38));
                const x = -20.0 + 40.0 * u;
                const y = -17.0 + (isEcho ? 0.45 : 0) + wave * 0.65 * envelope;
                const z = -56.5;
                const center = new vec3(x, y, z);
                const hw = (isEcho ? 0.10 : 0.16) * (0.35 + 0.65 * envelope);
                const left = this.toLocal(hostObj, center.add(new vec3(0, hw, 0)));
                const right = this.toLocal(hostObj, center.sub(new vec3(0, hw, 0)));

                verts.push(left.x, left.y, left.z, 0, 1, 0, 0, t);
                verts.push(right.x, right.y, right.z, 0, 1, 0, 1, t);
                if (s < WAVE_SAMPLES) {
                    const i0 = vertIndex;
                    indices.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
                }
                vertIndex += 2;
            }
        }
        if (verts.length === 0) {
            return;
        }
        builder.appendVerticesInterleaved(verts);
        builder.appendIndices(indices);
        builder.updateMesh();
    }

    /** Sample the same signal that drives WaveformRibbon. */
    sampleWallSignal(u: number, echo: boolean): number {
        const scaled = Math.max(0, Math.min(0.99999, u)) * CABLE_COUNT;
        const c = Math.floor(scaled);
        const t = scaled - c;
        const travel = echo ? (this.lastTravel - 0.18 + 1) % 1 : this.lastTravel;
        const d = this.waveDisplacement(c, t, travel, echo, this.lastActive);
        return d.y * Math.sin(u * Math.PI * 10 - this.lastTravel * Math.PI * 2);
    }

    getVisualizationSnapshot(): ChainSnapshot | null {
        return this.snapshot;
    }

    isVisualizationActive(): boolean {
        return this.playing || this.liveMode;
    }

    private waveDisplacement(
        segmentIndex: number,
        t: number,
        travel: number,
        isEcho: boolean,
        activeEnergy: boolean
    ): { y: number; z: number } {
        const now = getTime();
        const phase = t + travel;
        const baseScale = activeEnergy ? 1.0 : 0.3;
        let y = baseScale * (0.45 + 0.35 * Math.sin(phase * Math.PI * 4 - now * 5.0));
        let z = 0;

        if (!this.snapshot) {
            return { y: y, z: z };
        }
        const order = this.snapshot.order;
        for (let i = 0; i < order.length; i++) {
            if (segmentIndex < i + 1) {
                break;
            }
            const id = order[i];
            const pedal = this.snapshot.pedals[id];
            if (!pedal || !pedal.active) {
                continue;
            }
            const inten = Math.max(0.15, pedal.intensity / 100);
            if (id === "Wah") {
                // Resonant sweeping formant hump that glides back and forth
                const sweepCenter = 0.5 + 0.4 * Math.sin(now * 2.6 + inten * 3.14);
                const dist = Math.abs(t - sweepCenter);
                const bell = Math.exp(-dist * dist * 18.0);
                y += baseScale * (1.8 * inten * bell + 0.45 * inten * Math.sin(phase * Math.PI * 6));
                z += baseScale * 1.1 * inten * Math.sin(phase * Math.PI * 2 + now * 3.2);
            } else if (id === "FuzzWar") {
                // High-frequency jagged hard-clipped distortion spikes
                const raw = Math.sin(phase * 38.0 - now * 16.0) + 0.55 * Math.sin(phase * 71.0 + now * 23.0);
                const clipped = Math.max(-0.85, Math.min(0.85, raw * 2.2));
                y += baseScale * 1.55 * inten * Math.abs(clipped);
                z += baseScale * 0.65 * inten * (clipped > 0 ? 1 : -1) * Math.sin(t * 29.0);
            } else if (id === "MomentaryDelay") {
                // Repeating decaying echo ripples
                const ripple = Math.max(0, Math.sin(phase * Math.PI * 8 - now * 6.5));
                const decay = isEcho ? 0.85 : 1.0;
                y += baseScale * 1.25 * inten * ripple * decay;
                if (isEcho) {
                    z += baseScale * 0.9 * inten * Math.cos(phase * Math.PI * 6 - now * 4.5);
                }
            }
        }
        return { y: y, z: z };
    }

    private dominantRibbonColor(snapshot: ChainSnapshot): vec4 {
        // Pick the last active pedal in the signal chain so color reflects final tone
        for (let i = snapshot.order.length - 1; i >= 0; i--) {
            const id = snapshot.order[i];
            if (snapshot.pedals[id] && snapshot.pedals[id].active) {
                return PEDAL_GLOW[id];
            }
        }
        return DRY_CABLE_COLOR;
    }

    private toLocal(hostObj: SceneObject | null, world: vec3): vec3 {
        if (!hostObj) {
            return world;
        }
        return hostObj.getTransform().getInvertedWorldTransform().multiplyPoint(world);
    }

    private sideVector(tangent: vec3): vec3 {
        const n = tangent.normalize();
        let side = n.cross(vec3.up());
        if (side.length < 0.001) {
            side = n.cross(vec3.right());
        }
        return side.normalize();
    }

    private resolveMaterial(): Material | null {
        if (this.lineMaterial) {
            return this.lineMaterial;
        }
        return CABLE_LINE_MATERIAL;
    }

    private prepareGlowPass(mat: Material, color: vec4): void {
        if (!mat || !mat.mainPass) {
            return;
        }
        mat.mainPass.blendMode = BlendMode.Add;
        mat.mainPass.depthWrite = false;
        mat.mainPass.twoSided = true;
        mat.mainPass.baseColor = new vec4(0.30, 0.20, 0.13, 0.7);
    }

    private tint(mat: Material, color: vec4): void {
        if (mat && mat.mainPass) {
            // Dark, warm patch cables keep the board readable under the moody light.
            mat.mainPass.blendMode = BlendMode.Normal;
            mat.mainPass.depthWrite = false;
            mat.mainPass.twoSided = true;
            if (mat === this.waveMat) {
                mat.mainPass.blendMode = BlendMode.Add;
                mat.mainPass.baseColor = new vec4(0.62, 0.43, 0.25, 0.85);
            } else {
                mat.mainPass.baseColor = new vec4(
                    0.10 + color.x * 0.10,
                    0.075 + color.y * 0.07,
                    0.065 + color.z * 0.05,
                    1.0);
            }
        }
    }

    private raiseRenderOrder(obj: SceneObject): void {
        const rmv = obj.getComponent("Component.RenderMeshVisual") as RenderMeshVisual | null;
        if (rmv) {
            rmv.setRenderOrder(CABLE_RENDER_ORDER);
        }
    }

    private pedalObject(id: PedalId): SceneObject {
        if (id === "Wah") {
            return this.wahPedal;
        }
        if (id === "FuzzWar") {
            return this.fuzzWarPedal;
        }
        return this.momentaryDelayPedal;
    }
}
