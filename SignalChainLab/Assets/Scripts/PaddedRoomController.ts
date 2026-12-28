/**
 * PaddedRoomController — toggles the red padded dome, moody lighting, and audio visualizations.
 * Attach to an always-enabled object so the room can be switched back on.
 */
import { CABLE_LINE_MATERIAL } from "./SignalChainLabAssetManifest";
import { SignalChainLabBridgeClient } from "./SignalChainLabBridgeClient";
import { SignalChainLabCableController } from "./SignalChainLabCableController";
import { SignalChainLabVisualization as Vis } from "./SignalChainLabVisualization";
import { findInScene } from "./SignalChainLabUIHelpers";

const R = 225;
const FLOOR = -150;
const HEIGHT = 300;
const BANDS = 32;
const RING_SEGMENTS = 72;
const PANEL_W = 148;
const PANEL_H = 34.5;
// Curved inset display on the upper far wall. Must match PaddedDome.glb.
const PANEL_PHI = 0.488;
const PANEL_SX = 0.86;
const PANEL_SY = 1.18;
const PANEL_ARC = R * Math.cos(PANEL_PHI);

const PALETTES: readonly [number, number, number][] = [
    [1.0, 0.97, 0.92],
    [1.0, 0.30, 0.64],
    [1.0, 0.055, 0.075],
    [0.0, 0.0, 0.0],
    [1.0, 0.80, 0.08],
];

const RING_SIN: number[] = [];
const RING_COS: number[] = [];
for (let i = 0; i <= RING_SEGMENTS; i++) {
    const th = i / RING_SEGMENTS * Math.PI * 2;
    RING_SIN.push(Math.sin(th));
    RING_COS.push(Math.cos(th));
}

function clamp01(v: number): number {
    return Math.max(0, Math.min(1, v));
}

class DynamicLayer {
    obj: SceneObject;
    builder: MeshBuilder;
    mat: Material;
    data: number[] = [];
    indices: number[] = [];
    count: number = 0;
    initialized: boolean = false;
    private vertex: number[] = [0, 0, 0, 0, 0, 1, 0, 0];
    curved: boolean = false;
    subdivideLines: boolean = false;
    private lastR: number = -1;
    private lastG: number = -1;
    private lastB: number = -1;
    private lastA: number = -1;
    private lastOpaque: boolean = false;

    constructor(parent: SceneObject, name: string, order: number) {
        this.obj = global.scene.createSceneObject(name);
        this.obj.setParent(parent);
        const rmv = this.obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
        this.mat = CABLE_LINE_MATERIAL.clone();
        this.mat.mainPass.blendMode = BlendMode.Add;
        this.mat.mainPass.depthWrite = false;
        this.mat.mainPass.depthTest = true;
        this.mat.mainPass.twoSided = true;
        this.mat.mainPass.baseColor = new vec4(1, 1, 1, 1);
        rmv.mainMaterial = this.mat;
        rmv.setRenderOrder(order);
        this.builder = new MeshBuilder([
            { name: "position", components: 3 },
            { name: "normal", components: 3, normalized: true },
            { name: "texture0", components: 2 },
        ]);
        this.builder.topology = MeshTopology.Triangles;
        this.builder.indexType = MeshIndexType.UInt16;
        rmv.mesh = this.builder.getMesh();
    }

    begin(): void {
        this.count = 0;
    }

    vertex3(x: number, y: number, z: number): void {
        if (this.curved) {
            const th = x * PANEL_SX / PANEL_ARC;
            const ph = PANEL_PHI + y * PANEL_SY / 270;
            const cp = Math.cos(ph);
            const px = R * cp * Math.sin(th);
            const py = FLOOR + HEIGHT * Math.sin(ph);
            const pz = -R * cp * Math.cos(th);
            const nx = px / (R * R), ny = (py - FLOOR) / (HEIGHT * HEIGHT), nz = pz / (R * R);
            const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
            const inset = 2.0 + z;
            x = px - nx / len * inset;
            y = py - ny / len * inset;
            z = pz - nz / len * inset;
        }
        const i = this.count * 8;
        const d = this.data;
        d[i] = x;
        d[i + 1] = y;
        d[i + 2] = z;
        if (!this.initialized) {
            d[i + 3] = 0;
            d[i + 4] = 0;
            d[i + 5] = 1;
            d[i + 6] = 0;
            d[i + 7] = 0;
        }
        this.count++;
    }

    quad(ax: number, ay: number, az: number, bx: number, by: number, bz: number,
         cx: number, cy: number, cz: number, dx: number, dy: number, dz: number): void {
        const i = this.count;
        this.vertex3(ax, ay, az);
        this.vertex3(bx, by, bz);
        this.vertex3(cx, cy, cz);
        this.vertex3(dx, dy, dz);
        if (!this.initialized) {
            this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
        }
    }

    // Dynamic panels use a fixed subdivision count so mesh topology never changes.
    segments(x: number, y: number, w: number, h: number, z: number, n: number): void {
        for (let k = 0; k < n; k++) {
            this.rect(x, y - h / 2 + h * (k + 0.5) / n, w, h / n, z);
        }
    }

    rect(x: number, y: number, w: number, h: number, z: number = 0): void {
        const a = x - w / 2, b = x + w / 2, c = y - h / 2, d = y + h / 2;
        this.quad(a, c, z, b, c, z, b, d, z, a, d, z);
    }

    line(x0: number, y0: number, x1: number, y1: number, width: number, z: number = 0): void {
        if (this.curved && this.subdivideLines) {
            const length = Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0));
            if (length > 12) {
                const n = Math.ceil(length / 12);
                for (let k = 0; k < n; k++) {
                    const a = k / n, b = (k + 1) / n;
                    this.line(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a,
                              x0 + (x1 - x0) * b, y0 + (y1 - y0) * b, width, z);
                }
                return;
            }
        }
        const dx = x1 - x0, dy = y1 - y0;
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        const nx = -dy / len * width / 2, ny = dx / len * width / 2;
        this.quad(x0 + nx, y0 + ny, z, x1 + nx, y1 + ny, z,
                  x1 - nx, y1 - ny, z, x0 - nx, y0 - ny, z);
    }

    end(): void {
        if (!this.initialized) {
            this.builder.appendVerticesInterleaved(this.data);
            this.builder.appendIndices(this.indices);
            this.initialized = true;
        } else {
            const v = this.vertex;
            const d = this.data;
            for (let i = 0; i < this.count; i++) {
                const j = i * 8;
                v[0] = d[j];
                v[1] = d[j + 1];
                v[2] = d[j + 2];
                this.builder.setVertexInterleaved(i, v);
            }
        }
        this.builder.updateMesh();
    }

    color(r: number, g: number, b: number, a: number = 1, opaque: boolean = false): void {
        const qr = Math.round(r * 1000);
        const qg = Math.round(g * 1000);
        const qb = Math.round(b * 1000);
        const qa = Math.round(a * 1000);
        if (qr === this.lastR && qg === this.lastG && qb === this.lastB && qa === this.lastA && opaque === this.lastOpaque) {
            return;
        }
        this.lastR = qr;
        this.lastG = qg;
        this.lastB = qb;
        this.lastA = qa;
        this.lastOpaque = opaque;
        this.mat.mainPass.blendMode = opaque ? BlendMode.Normal : BlendMode.Add;
        this.mat.mainPass.baseColor = new vec4(r, g, b, a);
    }
}

interface SavedLight {
    light: LightSource;
    intensity: number;
    color: vec3;
    enabled: boolean;
}

@component
export class PaddedRoomController extends BaseScriptComponent {
    @input
    showRoom: boolean = true;

    @input
    @allowUndefined
    paddedRoom!: SceneObject;

    /** White, Pink, Red, Black, or Yellow. */
    @input
    ringsColor: string = "White";

    @input
    spotlightIntensity: number = 2.8;

    @input
    wallLightIntensity: number = 0.85;

    private ready: boolean = false;
    private appliedVisible: boolean = true;
    private lastColorInput: string = "";
    private saved: SavedLight[] = [];
    private lightsChanged: boolean = false;

    private ringRoot!: SceneObject;
    private panelRoot!: SceneObject;
    private cores: DynamicLayer[] = [];
    private halos: DynamicLayer[] = [];
    private ringPhi: number[] = [];
    private ringWidth: number[] = [];

    private waveRoot!: SceneObject;
    private spectrumRoot!: SceneObject;
    private vuRoot!: SceneObject;
    private displayShell: SceneObject[] = [];
    private panelBacking!: DynamicLayer;
    private panelBezel!: DynamicLayer;
    private barGlow!: DynamicLayer;
    private vuGlow!: DynamicLayer;
    private grid!: DynamicLayer;
    private wave!: DynamicLayer;
    private waveGlow!: DynamicLayer;
    private echo!: DynamicLayer;
    private bars!: DynamicLayer;
    private barCaps!: DynamicLayer;
    private vuFace!: DynamicLayer;
    private vuNeedle!: DynamicLayer;
    private vuLeds!: DynamicLayer;
    private vuHolds!: DynamicLayer;

    private bands: number[] = new Array(BANDS).fill(0);
    private holds: number[] = new Array(BANDS).fill(0);
    private holdTimes: number[] = new Array(BANDS).fill(0);
    private waveData: number[] = new Array(65).fill(0);
    private echoData: number[] = new Array(65).fill(0);
    private level: number = 0;
    private peak: number = 0;
    private vu: number = 0;
    private vuRight: number = 0;
    private vuHold: number = 0;
    private vuHoldTime: number = 0;
    private accumulator: number = 0;
    private lastView: number = -1;
    private lastColor: number = -1;

    onAwake(): void {
        this.createEvent("OnStartEvent").bind(() => this.start());
        this.createEvent("UpdateEvent").bind(() => this.update());
    }

    private child(parent: SceneObject, name: string): SceneObject {
        const o = global.scene.createSceneObject(name);
        o.setParent(parent);
        return o;
    }

    private start(): void {
        if (!this.paddedRoom || isNull(this.paddedRoom)) {
            this.paddedRoom = findInScene("PaddedRoom") as SceneObject;
        }
        if (!this.paddedRoom) {
            print("PaddedRoomController: PaddedRoom not found.");
            return;
        }
        Vis.set(Vis.view, Vis.colorIndex(this.ringsColor));
        this.lastColorInput = this.ringsColor;

        const lighting = findInScene("Lighting");
        if (lighting) {
            const lights = lighting.getComponentsInDescendants("Component.LightSource") as LightSource[];
            for (let i = 0; i < lights.length; i++) {
                const l = lights[i];
                this.saved.push({ light: l, intensity: l.intensity, color: l.color, enabled: l.enabled });
            }
        }

        this.buildLights();
        this.buildRings();
        this.buildPanel();
        this.ready = true;
        this.applyVisibility(this.showRoom);
    }

    private buildLights(): void {
        const root = this.child(this.paddedRoom, "DomeLighting");
        // Focused warm overhead lamp on the pedalboard.
        const spot = this.makeLight(root, "WarmBoardSpotlight", LightType.Spot,
            new vec3(-8, 65, 25), new vec3(0, -20, 0), new vec3(1.0, 0.68, 0.38), this.spotlightIntensity * 0.13);
        spot.innerConeAngleDegrees = 16;
        spot.outerConeAngleDegrees = 32;

        // A low, asymmetric amber wash reveals the tufting and leaves the sides in shadow.
        const wallLight = this.makeLight(root, "WarmDomeWash", LightType.Spot,
            new vec3(-30, 55, -65), new vec3(-20, -20, -205), new vec3(1.0, 0.58, 0.32), this.wallLightIntensity);
        wallLight.innerConeAngleDegrees = 8;
        wallLight.outerConeAngleDegrees = 43;

        const rightWash = this.makeLight(root, "SoftDomeFill", LightType.Point,
            new vec3(125, -65, -125), new vec3(125, -65, -220), new vec3(1.0, 0.45, 0.28), 0.22);
        rightWash.falloffType = FalloffType.Quadratic;
        rightWash.falloffRange = 260;

        // Subtle cool separation behind the pedals.
        const rim = this.makeLight(root, "SoftPedalRim", LightType.Spot,
            new vec3(15, 35, -75), new vec3(0, -18, 0), new vec3(0.72, 0.80, 1.0), 0.25);
        rim.innerConeAngleDegrees = 18;
        rim.outerConeAngleDegrees = 50;

        // Localized warm pool above and slightly in front of the pedalboard.
        const fill = this.makeLight(root, "WarmBoardPool", LightType.Point,
            new vec3(-4, 8, 28), new vec3(0, -18, 0), new vec3(1.0, 0.65, 0.34), this.spotlightIntensity * 0.09);
        fill.falloffType = FalloffType.Quadratic;
        fill.falloffRange = 115;
    }

    private makeLight(parent: SceneObject, name: string, type: LightType, pos: vec3,
                      target: vec3, color: vec3, intensity: number): LightSource {
        const o = this.child(parent, name);
        const t = o.getTransform();
        t.setLocalPosition(pos);
        const dir = target.sub(pos).normalize();
        // Lens Studio lights shine along local -Z.
        t.setLocalRotation(quat.lookAt(dir.uniformScale(-1), vec3.up()));
        const l = o.createComponent("Component.LightSource") as LightSource;
        l.lightType = type;
        l.color = color;
        l.intensity = intensity;
        l.falloffType = FalloffType.None;
        return l;
    }

    private applyVisibility(visible: boolean): void {
        this.appliedVisible = visible;
        this.paddedRoom.enabled = visible;
        if (visible && !this.lightsChanged) {
            for (let i = 0; i < this.saved.length; i++) {
                const s = this.saved[i];
                const name = s.light.getSceneObject().name;
                if (s.light.lightType === LightType.Ambient) {
                    s.light.intensity = 0.025;
                    s.light.color = new vec3(1.0, 0.80, 0.72);
                } else if (name === "Light") {
                    s.light.intensity = 0.02;
                    s.light.color = new vec3(1.0, 0.85, 0.70);
                } else {
                    s.light.enabled = false;
                }
            }
            this.lightsChanged = true;
        } else if (!visible && this.lightsChanged) {
            for (let i = 0; i < this.saved.length; i++) {
                const s = this.saved[i];
                s.light.intensity = s.intensity;
                s.light.color = s.color;
                s.light.enabled = s.enabled;
            }
            this.lightsChanged = false;
        }
    }

    setRoomVisible(visible: boolean): void {
        this.showRoom = visible;
        if (this.ready) {
            this.applyVisibility(visible);
        }
    }

    private buildRings(): void {
        this.ringRoot = this.child(this.paddedRoom, "DomeSpectrumRings");
        for (let b = 0; b < BANDS; b++) {
            // Bass at the base, high frequencies toward the crown.
            const u = b / (BANDS - 1);
            const phi = 0.045 + (1.46 - 0.045) * Math.pow(u, 1.18);
            this.ringPhi.push(phi);
            this.ringWidth.push(-1);
            const suffix = b < 10 ? "0" + b : "" + b;
            this.halos.push(new DynamicLayer(this.ringRoot, "DomeRingGlow_" + suffix, 4));
            this.cores.push(new DynamicLayer(this.ringRoot, "DomeRing_" + suffix, 5));
            this.updateRing(b, 0.15);
        }
    }

    private ringVertex(layer: DynamicLayer, i: number, phi: number, inset: number): void {
        const cp = Math.cos(phi);
        const x = R * cp * RING_SIN[i];
        const y = FLOOR + HEIGHT * Math.sin(phi);
        const z = -R * cp * RING_COS[i];
        const nx = x / (R * R), ny = (y - FLOOR) / (HEIGHT * HEIGHT), nz = z / (R * R);
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        layer.vertex3(x - nx / len * inset, y - ny / len * inset, z - nz / len * inset);
    }

    private writeRing(layer: DynamicLayer, phi: number, width: number): void {
        layer.begin();
        const half = width / 2 / 260;
        for (let i = 0; i <= RING_SEGMENTS; i++) {
            this.ringVertex(layer, i, phi - half, 7.0);
            this.ringVertex(layer, i, phi + half, 7.0);
            if (!layer.initialized && i < RING_SEGMENTS) {
                const a = i * 2;
                layer.indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
            }
        }
        layer.end();
    }

    private ringFrame: number = 0;

    private updateRing(b: number, energy: number): void {
        const width = 0.45 + energy * 1.25;
        // Spread geometry updates across frames; brightness still updates every time.
        if (this.ringWidth[b] >= 0 && (b + this.ringFrame) % 3 !== 0) {
            return;
        }
        if (Math.abs(width - this.ringWidth[b]) < 0.15 && this.ringWidth[b] >= 0) {
            return;
        }
        this.ringWidth[b] = width;
        this.writeRing(this.cores[b], this.ringPhi[b], width);
        this.writeRing(this.halos[b], this.ringPhi[b], width + 1.8 + energy * 3.2);
    }

    private panelLayer(parent: SceneObject, name: string, order: number): DynamicLayer {
        const layer = new DynamicLayer(parent, name, order);
        layer.curved = true;
        return layer;
    }

    private buildPanel(): void {
        this.panelRoot = this.child(this.paddedRoom, "InsetSoundDisplay");
        // Panel layers write directly in PaddedRoom coordinates, following the dome curvature.
        const names = ["DomeDisplayBack", "DomeDisplayScreen"];
        for (let i = 0; i < names.length; i++) {
            const o = this.findDescendant(this.paddedRoom, names[i]);
            if (o) {
                this.displayShell.push(o);
            }
        }

        this.waveRoot = this.child(this.panelRoot, "WaveformView");
        this.spectrumRoot = this.child(this.panelRoot, "SpectrumView");
        this.vuRoot = this.child(this.panelRoot, "VUView");

        this.panelBacking = this.panelLayer(this.panelRoot, "DisplayBlackBacking", 3);
        this.panelBacking.begin();
        for (let i = 0; i < 24; i++) {
            const w = (PANEL_W - 1) / 24;
            this.panelBacking.segments(-PANEL_W / 2 + 0.5 + w * (i + 0.5), 0, w, PANEL_H - 1, -0.5, 4);
        }
        this.panelBacking.end();
        this.panelBacking.color(0.30, 0.25, 0.22, 1, true);
        this.panelBacking.obj.enabled = false;

        this.panelBezel = this.panelLayer(this.panelRoot, "DisplayBronzeBezel", 6);
        this.panelBezel.subdivideLines = true;
        this.panelBezel.begin();
        const bx = PANEL_W / 2 + 0.8, by = PANEL_H / 2 + 0.8;
        this.panelBezel.line(-bx, -by, bx, -by, 0.65, 2.0);
        this.panelBezel.line(-bx, by, bx, by, 0.65, 2.0);
        this.panelBezel.line(-bx, -by, -bx, by, 0.65, 2.0);
        this.panelBezel.line(bx, -by, bx, by, 0.65, 2.0);
        this.panelBezel.end();
        this.panelBezel.color(0.30, 0.18, 0.09, 1, true);

        this.grid = this.panelLayer(this.panelRoot, "DisplayGrid", 6);
        this.grid.subdivideLines = true;
        this.grid.begin();
        for (let i = 0; i <= 12; i++) {
            const x = -70 + i * 140 / 12;
            this.grid.line(x, -15, x, 15, 0.16);
        }
        for (let j = 0; j <= 4; j++) {
            const y = -14 + j * 7;
            this.grid.line(-70, y, 70, y, j === 2 ? 0.3 : 0.16);
        }
        this.grid.end();

        this.waveGlow = this.panelLayer(this.waveRoot, "WallWaveGlow", 7);
        this.echo = this.panelLayer(this.waveRoot, "WallWaveEcho", 7);
        this.wave = this.panelLayer(this.waveRoot, "WallWaveform", 8);

        this.bars = this.panelLayer(this.spectrumRoot, "SpectrumBars", 8);
        this.barGlow = this.panelLayer(this.spectrumRoot, "SpectrumGlow", 7);
        this.barCaps = this.panelLayer(this.spectrumRoot, "SpectrumPeaks", 8);

        this.vuFace = this.panelLayer(this.vuRoot, "VUFace", 7);
        this.vuGlow = this.panelLayer(this.vuRoot, "VUGlow", 7);
        this.vuNeedle = this.panelLayer(this.vuRoot, "VUNeedles", 9);
        this.vuLeds = this.panelLayer(this.vuRoot, "VUMeters", 8);
        this.vuHolds = this.panelLayer(this.vuRoot, "VUPeakHold", 9);
        this.buildVUFace();
        this.drawPanel();
    }

    private findDescendant(parent: SceneObject, name: string): SceneObject | null {
        for (let i = 0; i < parent.getChildrenCount(); i++) {
            const c = parent.getChild(i);
            if (c.name === name) {
                return c;
            }
            const found = this.findDescendant(c, name);
            if (found) {
                return found;
            }
        }
        return null;
    }

    private buildVUFace(): void {
        const f = this.vuFace;
        f.begin();
        for (let m = 0; m < 2; m++) {
            const cx = m === 0 ? -43 : 43;
            const cy = -12;
            for (let i = 0; i < 24; i++) {
                const a0 = Math.PI * (0.82 - 0.64 * i / 24);
                const a1 = Math.PI * (0.82 - 0.64 * (i + 1) / 24);
                f.line(cx + Math.cos(a0) * 25, cy + Math.sin(a0) * 25,
                       cx + Math.cos(a1) * 25, cy + Math.sin(a1) * 25, 0.35);
            }
            for (let i = 0; i <= 10; i++) {
                const a = Math.PI * (0.82 - 0.64 * i / 10);
                const inner = i % 5 === 0 ? 21.5 : 23;
                f.line(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner,
                       cx + Math.cos(a) * 26.5, cy + Math.sin(a) * 26.5, 0.45);
            }
            f.rect(cx, cy, 3.0, 3.0);
        }
        f.end();
    }

    private update(): void {
        if (!this.ready) {
            return;
        }
        if (this.showRoom !== this.appliedVisible) {
            this.applyVisibility(this.showRoom);
        }
        if (this.ringsColor !== this.lastColorInput) {
            this.lastColorInput = this.ringsColor;
            Vis.set(Vis.view, Vis.colorIndex(this.ringsColor));
        }
        if (!this.appliedVisible) {
            return;
        }
        const dt = Math.min(0.1, Math.max(0.001, getDeltaTime()));
        this.accumulator += dt;
        const changed = this.lastView !== Vis.view || this.lastColor !== Vis.color;
        if (this.accumulator < 1 / 24 && !changed) {
            return;
        }
        const step = this.accumulator;
        this.accumulator = 0;
        this.updateSignal(step);
        this.render(changed);
    }

    private updateSignal(dt: number): void {
        const cable = SignalChainLabCableController.instance;
        const snap = cable ? cable.getVisualizationSnapshot() : null;
        const live = snap !== null && snap.liveMode;
        const audio = live ? SignalChainLabBridgeClient.getFreshAudio() : null;
        const active = cable ? cable.isVisualizationActive() : false;
        const time = getTime();

        let wah = 0, fuzz = 0, delay = 0;
        if (snap) {
            const p = snap.pedals;
            wah = p.Wah.active ? p.Wah.intensity / 100 : 0;
            fuzz = p.FuzzWar.active ? p.FuzzWar.intensity / 100 : 0;
            delay = p.MomentaryDelay.active ? p.MomentaryDelay.intensity / 100 : 0;
        }

        const beatPhase = (time * 1.85) % 1;
        const beat = Math.exp(-beatPhase * 4.2);
        const echoPhase = (time * 1.85 + 0.62) % 1;
        const delayed = Math.exp(-echoPhase * 5.0) * delay;
        const sweep = 0.5 + 0.5 * Math.sin(time * 1.7);
        const energy = active ? 1 : 0.16;

        for (let b = 0; b < BANDS; b++) {
            let target: number;
            if (audio) {
                target = audio.bands[b];
            } else if (live) {
                target = 0;
            } else {
                const u = b / (BANDS - 1);
                const base = 0.72 - 0.43 * u;
                const wobble = 0.5 + 0.5 * Math.sin(time * (2.1 + (b % 7) * 0.37) + b * 1.73);
                const resonance = Math.exp(-Math.pow((u - (0.18 + 0.38 * sweep)) / 0.13, 2)) * wah;
                const grit = fuzz * (0.12 + 0.22 * u) * (0.5 + 0.5 * Math.sin(time * 7.3 + b * 2.4));
                target = energy * (base * (0.25 + 0.55 * beat) * (0.65 + 0.35 * wobble)
                    + resonance * 0.32 + grit + delayed * 0.22 * (1 - u));
                target = clamp01(target);
            }
            const rate = target > this.bands[b] ? 20 : 7;
            this.bands[b] += (target - this.bands[b]) * (1 - Math.exp(-dt * rate));

            if (this.bands[b] >= this.holds[b]) {
                this.holds[b] = this.bands[b];
                this.holdTimes[b] = 0.45;
            } else {
                this.holdTimes[b] -= dt;
                if (this.holdTimes[b] <= 0) {
                    this.holds[b] = Math.max(this.bands[b], this.holds[b] - dt * 0.65);
                }
            }
        }

        const targetLevel = audio ? audio.level : (live ? 0 : (active ? clamp01(0.30 + 0.38 * beat + 0.12 * delayed + 0.08 * fuzz) : 0.08));
        const targetPeak = audio ? audio.peak : clamp01(targetLevel * 1.25);
        this.level += (targetLevel - this.level) * (1 - Math.exp(-dt * (targetLevel > this.level ? 18 : 6)));
        this.peak += (targetPeak - this.peak) * (1 - Math.exp(-dt * (targetPeak > this.peak ? 24 : 5)));

        const vuTarget = audio ? clamp01(Math.max(audio.level, audio.peak * 0.72)) : this.level;
        this.vu += (vuTarget - this.vu) * (1 - Math.exp(-dt * 9));
        const rightTarget = audio ? clamp01(vuTarget * 0.96 + this.bands[8] * 0.04)
            : clamp01(this.level * (0.94 + 0.06 * Math.sin(time * 2.3)));
        this.vuRight += (rightTarget - this.vuRight) * (1 - Math.exp(-dt * 9));
        if (this.peak >= this.vuHold) {
            this.vuHold = this.peak;
            this.vuHoldTime = 0.7;
        } else {
            this.vuHoldTime -= dt;
            if (this.vuHoldTime <= 0) {
                this.vuHold = Math.max(0, this.vuHold - dt * 0.5);
            }
        }

        const alpha = 1 - Math.exp(-dt * 24);
        for (let i = 0; i <= 64; i++) {
            const u = i / 64;
            let w = 0, e = 0;
            if (audio) {
                w = audio.peaks[Math.min(63, i)];
                e = audio.peaks[Math.max(0, Math.min(63, i - 8))] * (delay > 0 ? 0.55 : 0.25);
            } else if (live) {
                w = 0;
                e = 0;
            } else if (cable) {
                w = cable.sampleWallSignal(u, false) / 4.5;
                e = delay > 0 ? cable.sampleWallSignal(u, true) / 5.5 : 0;
            }
            const envelope = Math.sin(Math.PI * u);
            w = Math.max(-1, Math.min(1, w)) * (0.25 + 0.75 * Math.sqrt(Math.max(0, envelope)));
            e = Math.max(-1, Math.min(1, e)) * (0.25 + 0.75 * Math.sqrt(Math.max(0, envelope)));
            this.waveData[i] += (w - this.waveData[i]) * alpha;
            this.echoData[i] += (e - this.echoData[i]) * alpha;
        }
    }

    private palette(): readonly [number, number, number] {
        return PALETTES[Vis.color] || PALETTES[0];
    }

    private paint(layer: DynamicLayer, brightness: number, hot: number = 0): void {
        const c = this.palette();
        if (Vis.color === 3) {
            layer.color(0.008, 0.006, 0.007, 0.96, true);
            return;
        }
        const h = clamp01(hot);
        const k = Math.max(0, brightness);
        layer.color(
            (c[0] + (1 - c[0]) * h) * k,
            (c[1] + (1 - c[1]) * h) * k,
            (c[2] + (1 - c[2]) * h) * k,
            1
        );
    }

    private paintGlow(layer: DynamicLayer, brightness: number): void {
        if (Vis.color === 3) {
            layer.color(0.95 * brightness, 0.78 * brightness, 0.62 * brightness, 1);
        } else {
            const c = this.palette();
            layer.color(c[0] * brightness, c[1] * brightness, c[2] * brightness, 1);
        }
    }

    private render(changed: boolean): void {
        const view = Vis.view;
        if (changed) {
            this.ringRoot.enabled = view === 0;
            this.panelRoot.enabled = view !== 0;
            for (let i = 0; i < this.displayShell.length; i++) {
                this.displayShell[i].enabled = view !== 0;
            }
            this.grid.obj.enabled = view === 1 || view === 2;
            this.panelBacking.obj.enabled = Vis.color === 3;
            this.waveRoot.enabled = view === 1;
            this.spectrumRoot.enabled = view === 2;
            this.vuRoot.enabled = view === 3;
            this.lastView = view;
            this.lastColor = Vis.color;
        }
        if (view === 0) {
            this.ringFrame = (this.ringFrame + 1) % 3;
            for (let b = 0; b < BANDS; b++) {
                const e = clamp01(this.bands[b]);
                this.updateRing(b, e);
                // Red needs a slightly hotter core to separate from the red upholstery.
                const hot = clamp01((e - 0.55) / 0.45) * (Vis.color === 2 ? 0.85 : 0.75)
                    + (Vis.color === 2 ? 0.12 : 0);
                this.paint(this.cores[b], 0.14 + 0.86 * e, hot);
                if (Vis.color === 3) {
                    const edge = clamp01((e - 0.35) / 0.65);
                    this.paintGlow(this.halos[b], 0.30 * edge * edge);
                } else {
                    this.paintGlow(this.halos[b], 0.02 + 0.22 * e * e);
                }
            }
        } else {
            this.drawPanel();
            const black = Vis.color === 3;
            if (black) {
                this.grid.color(0.12, 0.10, 0.09, 0.45, true);
            } else {
                this.paintGlow(this.grid, 0.10);
            }
            const glow = 0.45 + 0.55 * this.level;
            const hot = clamp01((this.peak - 0.55) / 0.45) * 0.65;
            if (view === 1) {
                this.paint(this.wave, 0.78 + 0.22 * this.level, hot);
                this.paintGlow(this.waveGlow, (black ? 0.22 : 0.16) * glow);
                this.paintGlow(this.echo, black ? 0.12 : 0.38);
            } else if (view === 2) {
                this.paint(this.bars, 0.78 + 0.22 * this.level, hot * 0.35);
                this.paintGlow(this.barGlow, black ? 0.20 * hot : 0.08 + 0.12 * this.level);
                this.paint(this.barCaps, 1.0, 0.55);
            } else if (view === 3) {
                this.paintGlow(this.vuFace, 0.48);
                this.paint(this.vuNeedle, 1.0, hot);
                this.paint(this.vuLeds, 0.85, hot * 0.35);
                this.paint(this.vuHolds, 1.0, 0.65);
                this.paintGlow(this.vuGlow, black ? 0.25 * hot : 0.10 + 0.10 * this.level);
            }
        }
    }

    private writeWave(layer: DynamicLayer, data: number[], width: number): void {
        layer.begin();
        for (let i = 0; i < 64; i++) {
            const x0 = -69 + 138 * i / 64;
            const x1 = -69 + 138 * (i + 1) / 64;
            layer.line(x0, data[i] * 14.5, x1, data[i + 1] * 14.5, width, 0.15);
        }
        layer.end();
    }

    private drawPanel(): void {
        const view = Vis.view;
        if (view === 1 || !this.wave.initialized) {
            this.writeWave(this.waveGlow, this.waveData, 2.4);
            this.writeWave(this.wave, this.waveData, 0.75);
            this.writeWave(this.echo, this.echoData, 0.45);
        }
        if (view === 2 || !this.bars.initialized) {
            this.bars.begin();
            this.barGlow.begin();
            this.barCaps.begin();
            for (let b = 0; b < BANDS; b++) {
                const x = -67.5 + b * 135 / 31;
                const h = 0.5 + clamp01(this.bands[b]) * 28;
                this.bars.segments(x, -14.5 + h / 2, 2.9, h, 0.1, 4);
                this.barGlow.segments(x, -14.5 + h / 2, 4.0, h + 0.8, 0.0, 4);
                this.barCaps.rect(x, -14.5 + clamp01(this.holds[b]) * 28 + 0.8, 2.9, 0.65, 0.2);
            }
            this.bars.end();
            this.barGlow.end();
            this.barCaps.end();
        }
        if (view === 3 || !this.vuNeedle.initialized) {
            this.vuNeedle.begin();
            this.vuGlow.begin();
            this.vuLeds.begin();
            this.vuHolds.begin();
            for (let m = 0; m < 2; m++) {
                const cx = m === 0 ? -43 : 43;
                const value = clamp01(m === 0 ? this.vu : this.vuRight);
                const a = Math.PI * (0.82 - 0.64 * value);
                this.vuNeedle.line(cx, -12, cx + Math.cos(a) * 24, -12 + Math.sin(a) * 24, 0.85, 0.3);
                this.vuGlow.line(cx, -12, cx + Math.cos(a) * 24, -12 + Math.sin(a) * 24, 2.2, 0.05);

                // Two central vertical LED meters with peak-hold markers.
                const mx = m === 0 ? -6 : 6;
                for (let s = 0; s < 14; s++) {
                    const on = value >= (s + 0.5) / 14;
                    this.vuLeds.rect(mx, -14 + s * 2.1, on ? 7.5 : 0.0, on ? 1.35 : 0.0, 0.1);
                }
                const hold = clamp01(this.vuHold);
                this.vuHolds.rect(mx, -14 + Math.min(13, Math.floor(hold * 14)) * 2.1, 7.5, 0.8, 0.25);
            }
            this.vuNeedle.end();
            this.vuGlow.end();
            this.vuLeds.end();
            this.vuHolds.end();
        }
    }
}
