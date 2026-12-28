/**
 * SignalChainLabPedalVisuals — PBR material polish, emissive jewel LEDs + additive halos,
 * visibly rotating 3D knob pointers (Fuzz War & Quickstep), Cry Baby treadle tilt & sweep bar,
 * and tactile stomp press-down animations.
 */

import {
    CABLE_LINE_MATERIAL,
    PEDAL_LED_OFF,
    PEDAL_LED_ON,
    PedalId,
} from "./SignalChainLabAssetManifest";
import { ChainSnapshot } from "./SignalChainLabState";

interface LedRig {
    mat: Material | null;
    haloObj: SceneObject | null;
    haloMat: Material | null;
    onColor: vec4;
    offColor: vec4;
    active: boolean;
}

interface KnobRig {
    pivot: SceneObject;
    baseAngleRad: number;
    sensitivity: number;
}

interface StompAnim {
    target: SceneObject;
    baseY: number;
    startTime: number;
    duration: number;
}

const PEDAL_IDS: readonly PedalId[] = ["Wah", "FuzzWar", "MomentaryDelay"];
const STOMP_DURATION_SEC = 0.16;
const STOMP_DIP_CM = 0.6;

@component
export class SignalChainLabPedalVisuals extends BaseScriptComponent {
    @input
    @allowUndefined
    wahPedal!: SceneObject;

    @input
    @allowUndefined
    fuzzWarPedal!: SceneObject;

    @input
    @allowUndefined
    momentaryDelayPedal!: SceneObject;

    @input
    @allowUndefined
    pedalboard!: SceneObject;

    private leds: { [id: string]: LedRig } = {};
    private knobs: { [id: string]: KnobRig[] } = {
        Wah: [],
        FuzzWar: [],
        MomentaryDelay: [],
    };
    private meshRoots: { [id: string]: SceneObject } = {};
    private wahMeshRoot: SceneObject | null = null;
    private wahSweepFill: SceneObject | null = null;
    private wahSweepMat: Material | null = null;
    private stompAnims: { [id: string]: StompAnim } = {};
    private initialized: boolean = false;
    private lastSnapshot: ChainSnapshot | null = null;

    onAwake(): void {
        this.createEvent("OnStartEvent").bind(() => this.initialize());
        this.createEvent("UpdateEvent").bind(() => this.onUpdate());
    }

    initialize(): void {
        if (this.initialized) {
            return;
        }
        this.resolveRefs();
        if (!this.wahPedal || !this.fuzzWarPedal || !this.momentaryDelayPedal) {
            return;
        }
        this.polishPedalboard();
        this.setupPedal("Wah", this.wahPedal, "CryBabyWahMesh", "CryBaby_LED", new vec3(0.0, 2.4, 10.65), 0.75);
        this.setupPedal("FuzzWar", this.fuzzWarPedal, "FuzzWarRealMesh", "FW_RedLED", new vec3(2.6, 4.45, 3.9), 0.85);
        this.setupPedal("MomentaryDelay", this.momentaryDelayPedal, "QuickstepDelayMesh", "QS_RedLED", new vec3(0.0, 4.35, -2.9), 0.80);

        this.buildFuzzWarKnobPointers();
        this.buildQuickstepKnobPointers();
        this.buildCryBabySweepBar();

        this.initialized = true;
        if (this.lastSnapshot) {
            this.applyState(this.lastSnapshot);
        }
        print("[SignalChainLabPedalVisuals] PBR materials, emissive LEDs, and rotating knobs ready.");
    }

    applyState(snapshot: ChainSnapshot): void {
        this.lastSnapshot = snapshot;
        if (!this.initialized) {
            this.initialize();
        }
        if (!this.initialized) {
            return;
        }
        for (let i = 0; i < PEDAL_IDS.length; i++) {
            const id = PEDAL_IDS[i];
            const runtime = snapshot.pedals[id];
            if (!runtime) {
                continue;
            }
            const norm = Math.max(0, Math.min(1, runtime.intensity / 100));
            this.applyLed(id, runtime.active);
            this.applyKnobs(id, norm);
            if (id === "Wah") {
                this.applyWahTreadle(norm, runtime.active);
            }
        }
    }

    triggerStomp(id: PedalId): void {
        if (!this.initialized) {
            return;
        }
        const target = this.activeMeshRoot(id);
        if (!target) {
            return;
        }
        const existing = this.stompAnims[id];
        const baseY = existing ? existing.baseY : target.getTransform().getLocalPosition().y;
        this.stompAnims[id] = {
            target: target,
            baseY: baseY,
            startTime: getTime(),
            duration: STOMP_DURATION_SEC,
        };
    }

    private onUpdate(): void {
        if (!this.initialized) {
            return;
        }
        const now = getTime();
        for (let i = 0; i < PEDAL_IDS.length; i++) {
            const id = PEDAL_IDS[i];
            const rig = this.leds[id];
            if (rig && rig.haloObj && rig.active) {
                const pulse = 1.0 + 0.14 * Math.sin(now * 4.5 + i * 1.4);
                rig.haloObj.getTransform().setLocalScale(new vec3(pulse, pulse, pulse));
            }
            const anim = this.stompAnims[id];
            if (anim) {
                const elapsed = now - anim.startTime;
                const t = this.clamp01(elapsed / anim.duration);
                let offset = 0;
                if (t < 0.3) {
                    const p = t / 0.3;
                    offset = -STOMP_DIP_CM * (p * p);
                } else {
                    const p = (t - 0.3) / 0.7;
                    const spring = Math.sin(p * Math.PI) * 0.14 * (1 - p);
                    offset = -STOMP_DIP_CM * (1 - p) * (1 - p) + spring;
                }
                const tr = anim.target.getTransform();
                const pos = tr.getLocalPosition();
                if (t >= 1) {
                    tr.setLocalPosition(new vec3(pos.x, anim.baseY, pos.z));
                    delete this.stompAnims[id];
                } else {
                    tr.setLocalPosition(new vec3(pos.x, anim.baseY + offset, pos.z));
                }
            }
        }
    }

    private resolveRefs(): void {
        if (!this.wahPedal || isNull(this.wahPedal)) {
            this.wahPedal = this.findSceneObject("Wah") as SceneObject;
        }
        if (!this.fuzzWarPedal || isNull(this.fuzzWarPedal)) {
            this.fuzzWarPedal = this.findSceneObject("FuzzWar") as SceneObject;
        }
        if (!this.momentaryDelayPedal || isNull(this.momentaryDelayPedal)) {
            this.momentaryDelayPedal = this.findSceneObject("MomentaryDelay") as SceneObject;
        }
        if (!this.pedalboard || isNull(this.pedalboard)) {
            this.pedalboard = this.findSceneObject("Pedalboard") as SceneObject;
        }
    }

    private polishPedalboard(): void {
        if (!this.pedalboard) {
            return;
        }
        const pbMesh = this.findEnabledChildByName(this.pedalboard, "PedalboardCleanMesh");
        if (!pbMesh) {
            return;
        }
        this.walkRmvs(pbMesh, (rmv: RenderMeshVisual) => {
            if (!rmv.mainMaterial) {
                return;
            }
            const name = rmv.mainMaterial.name;
            if (
                name.indexOf("PB_Gunmetal") < 0 &&
                name.indexOf("PB_Rail") < 0 &&
                name.indexOf("PB_Velcro") < 0 &&
                name.indexOf("PB_Chrome") < 0
            ) {
                return;
            }
            const mat = rmv.mainMaterial.clone();
            const pass = mat.mainPass as any;
            if (name.indexOf("PB_Gunmetal") >= 0) {
                pass.baseColor = new vec4(0.14, 0.15, 0.18, 1.0);
                pass.metallic = 0.78;
                pass.roughness = 0.32;
            } else if (name.indexOf("PB_Rail") >= 0) {
                pass.baseColor = new vec4(0.28, 0.30, 0.34, 1.0);
                pass.metallic = 0.85;
                pass.roughness = 0.26;
            } else if (name.indexOf("PB_Velcro") >= 0) {
                pass.baseColor = new vec4(0.05, 0.05, 0.06, 1.0);
                pass.metallic = 0.0;
                pass.roughness = 0.96;
            } else if (name.indexOf("PB_Chrome") >= 0) {
                pass.baseColor = new vec4(0.92, 0.94, 0.97, 1.0);
                pass.metallic = 0.96;
                pass.roughness = 0.10;
            }
            rmv.mainMaterial = mat;
        });
    }

    private setupPedal(
        id: PedalId,
        pedalObj: SceneObject,
        meshName: string,
        ledMatName: string,
        haloPos: vec3,
        haloRadius: number
    ): void {
        const meshRoot = this.findEnabledChildByName(pedalObj, meshName);
        if (!meshRoot) {
            return;
        }
        this.meshRoots[id] = meshRoot;
        if (id === "Wah") {
            this.wahMeshRoot = meshRoot;
        }

        let ledMat: Material | null = null;
        this.walkRmvs(meshRoot, (rmv: RenderMeshVisual) => {
            if (!rmv.mainMaterial) {
                return;
            }
            const name = rmv.mainMaterial.name;
            if (
                name !== ledMatName &&
                name.indexOf("Crinkle") < 0 &&
                name.indexOf("Rubber") < 0 &&
                name.indexOf("Treadle") < 0 &&
                name.indexOf("Chrome") < 0 &&
                name.indexOf("FW_Aluminum") < 0 &&
                name.indexOf("QS_Body") < 0 &&
                name.indexOf("Faceplate") < 0 &&
                name.indexOf("KnobBody") < 0
            ) {
                return;
            }
            const mat = rmv.mainMaterial.clone();
            const pass = mat.mainPass as any;

            if (name === ledMatName) {
                ledMat = mat;
            } else if (name.indexOf("Crinkle") >= 0) {
                pass.baseColor = new vec4(0.07, 0.075, 0.085, 1.0);
                pass.metallic = 0.18;
                pass.roughness = 0.62;
            } else if (name.indexOf("Rubber") >= 0) {
                pass.baseColor = new vec4(0.05, 0.05, 0.055, 1.0);
                pass.metallic = 0.0;
                pass.roughness = 0.92;
            } else if (name.indexOf("Treadle") >= 0) {
                pass.metallic = 0.55;
                pass.roughness = 0.36;
            } else if (name.indexOf("Chrome") >= 0) {
                pass.baseColor = new vec4(0.95, 0.96, 0.99, 1.0);
                pass.metallic = 0.96;
                pass.roughness = 0.10;
            } else if (name.indexOf("FW_Aluminum") >= 0) {
                pass.baseColor = new vec4(0.76, 0.78, 0.81, 1.0);
                pass.metallic = 0.88;
                pass.roughness = 0.24;
            } else if (name.indexOf("QS_Body") >= 0) {
                pass.baseColor = new vec4(0.16, 0.17, 0.20, 1.0);
                pass.metallic = 0.68;
                pass.roughness = 0.34;
            } else if (name.indexOf("Faceplate") >= 0) {
                pass.metallic = 0.12;
                pass.roughness = 0.28;
            } else if (name.indexOf("KnobBody") >= 0) {
                pass.baseColor = new vec4(0.07, 0.07, 0.08, 1.0);
                pass.metallic = 0.12;
                pass.roughness = 0.32;
            }
            rmv.mainMaterial = mat;
        });

        const halo = this.createLedHalo(pedalObj, id + "LedHalo", haloPos, haloRadius, PEDAL_LED_ON[id]);
        this.leds[id] = {
            mat: ledMat,
            haloObj: halo ? halo.obj : null,
            haloMat: halo ? halo.mat : null,
            onColor: PEDAL_LED_ON[id],
            offColor: PEDAL_LED_OFF[id],
            active: true,
        };
    }

    private applyLed(id: PedalId, active: boolean): void {
        const rig = this.leds[id];
        if (!rig) {
            return;
        }
        rig.active = active;
        if (rig.mat && rig.mat.mainPass) {
            const pass = rig.mat.mainPass as any;
            const c = active ? rig.onColor : rig.offColor;
            pass.baseColor = c;
            if (pass.emissiveColor !== undefined) {
                pass.emissiveColor = active ? new vec3(c.x * 2.2, c.y * 2.2, c.z * 2.2) : new vec3(0.02, 0.01, 0.01);
            }
            if (pass.emissiveIntensity !== undefined) {
                pass.emissiveIntensity = active ? 3.5 : 0.05;
            }
        }
        if (rig.haloObj) {
            rig.haloObj.enabled = active;
        }
        if (rig.haloMat && rig.haloMat.mainPass) {
            rig.haloMat.mainPass.baseColor = active ? rig.onColor : rig.offColor;
        }
    }

    private buildFuzzWarKnobPointers(): void {
        const specs = [
            { name: "FW_KnobFuzz", pos: new vec3(-2.75, 5.36, -3.25), radius: 1.25, base: -0.3, sens: 1.0 },
            { name: "FW_KnobVol", pos: new vec3(0.0, 5.36, -4.65), radius: 0.90, base: 0.15, sens: 0.7 },
            { name: "FW_KnobTone", pos: new vec3(2.75, 5.36, -3.25), radius: 1.25, base: -0.1, sens: 0.85 },
        ];
        for (let i = 0; i < specs.length; i++) {
            const s = specs[i];
            const pivot = this.createKnobPointer(this.fuzzWarPedal, s.name, s.pos, s.radius, new vec4(1.0, 0.96, 0.92, 1.0));
            if (pivot) {
                this.knobs.FuzzWar.push({ pivot: pivot, baseAngleRad: s.base, sensitivity: s.sens });
            }
        }
    }

    private buildQuickstepKnobPointers(): void {
        const specs = [
            { name: "QS_KnobTL", pos: new vec3(-2.05, 5.26, -4.15), radius: 0.88, base: -0.4, sens: 0.8 },
            { name: "QS_KnobTR", pos: new vec3(2.05, 5.26, -4.15), radius: 0.88, base: -0.2, sens: 1.0 },
            { name: "QS_KnobBL", pos: new vec3(-2.05, 5.26, -1.60), radius: 0.88, base: 0.0, sens: 0.9 },
            { name: "QS_KnobBR", pos: new vec3(2.05, 5.26, -1.60), radius: 0.88, base: -0.1, sens: 1.0 },
        ];
        for (let i = 0; i < specs.length; i++) {
            const s = specs[i];
            const pivot = this.createKnobPointer(this.momentaryDelayPedal, s.name, s.pos, s.radius, new vec4(1.0, 0.84, 0.35, 1.0));
            if (pivot) {
                this.knobs.MomentaryDelay.push({ pivot: pivot, baseAngleRad: s.base, sensitivity: s.sens });
            }
        }
    }

    private buildCryBabySweepBar(): void {
        if (!CABLE_LINE_MATERIAL) {
            return;
        }
        const barObj = global.scene.createSceneObject("WahSweepIndicator");
        barObj.setParent(this.wahPedal);
        barObj.getTransform().setLocalPosition(new vec3(4.2, 6.2, 0.0));
        const rmv = barObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
        const mat = CABLE_LINE_MATERIAL.clone();
        mat.mainPass.blendMode = BlendMode.Add;
        mat.mainPass.depthWrite = false;
        mat.mainPass.twoSided = true;
        mat.mainPass.baseColor = PEDAL_LED_ON.Wah;
        rmv.mainMaterial = mat;
        rmv.mesh = this.buildBoxStripMesh(0.45, 0.35, 12.0);
        rmv.setRenderOrder(18);
        this.wahSweepFill = barObj;
        this.wahSweepMat = mat;
    }

    private applyKnobs(id: PedalId, norm: number): void {
        const list = this.knobs[id];
        if (!list) {
            return;
        }
        const travel = ((norm - 0.5) * 270 * Math.PI) / 180;
        for (let i = 0; i < list.length; i++) {
            const k = list[i];
            const angle = k.baseAngleRad - travel * k.sensitivity;
            k.pivot.getTransform().setLocalRotation(quat.angleAxis(angle, vec3.up()));
        }
    }

    private applyWahTreadle(norm: number, active: boolean): void {
        if (this.wahMeshRoot) {
            const deg = (norm - 0.5) * 11.0;
            const rad = (deg * Math.PI) / 180;
            this.wahMeshRoot.getTransform().setLocalRotation(quat.angleAxis(rad, vec3.right()));
        }
        if (this.wahSweepFill) {
            this.wahSweepFill.enabled = active;
            const zScale = 0.15 + 0.85 * norm;
            this.wahSweepFill.getTransform().setLocalScale(new vec3(1, 1, zScale));
        }
        if (this.wahSweepMat && this.wahSweepMat.mainPass) {
            this.wahSweepMat.mainPass.baseColor = active ? PEDAL_LED_ON.Wah : PEDAL_LED_OFF.Wah;
        }
    }

    private createLedHalo(
        parent: SceneObject,
        name: string,
        pos: vec3,
        radius: number,
        color: vec4
    ): { obj: SceneObject; mat: Material } | null {
        if (!CABLE_LINE_MATERIAL) {
            return null;
        }
        const obj = global.scene.createSceneObject(name);
        obj.setParent(parent);
        obj.getTransform().setLocalPosition(pos);
        const rmv = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
        const mat = CABLE_LINE_MATERIAL.clone();
        mat.mainPass.blendMode = BlendMode.Add;
        mat.mainPass.depthWrite = false;
        mat.mainPass.twoSided = true;
        mat.mainPass.baseColor = color;
        rmv.mainMaterial = mat;
        rmv.mesh = this.buildDiscMesh(radius, 16);
        rmv.setRenderOrder(19);
        return { obj: obj, mat: mat };
    }

    private createKnobPointer(
        parent: SceneObject,
        name: string,
        pos: vec3,
        length: number,
        color: vec4
    ): SceneObject | null {
        if (!CABLE_LINE_MATERIAL) {
            return null;
        }
        const pivot = global.scene.createSceneObject(name);
        pivot.setParent(parent);
        pivot.getTransform().setLocalPosition(pos);
        const needle = global.scene.createSceneObject(name + "Needle");
        needle.setParent(pivot);
        needle.getTransform().setLocalPosition(new vec3(0, 0.08, -length * 0.42));
        const rmv = needle.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
        const mat = CABLE_LINE_MATERIAL.clone();
        mat.mainPass.blendMode = BlendMode.Normal;
        mat.mainPass.twoSided = true;
        mat.mainPass.baseColor = color;
        rmv.mainMaterial = mat;
        rmv.mesh = this.buildBoxStripMesh(0.24, 0.12, length * 0.78);
        rmv.setRenderOrder(17);
        return pivot;
    }

    private buildDiscMesh(radius: number, segs: number): RenderMesh {
        const mb = new MeshBuilder([
            { name: "position", components: 3 },
            { name: "normal", components: 3, normalized: true },
            { name: "texture0", components: 2 },
        ]);
        mb.topology = MeshTopology.Triangles;
        mb.indexType = MeshIndexType.UInt16;
        const verts: number[] = [0, 0, 0, 0, 1, 0, 0.5, 0.5];
        const idx: number[] = [];
        for (let i = 0; i <= segs; i++) {
            const a = (i / segs) * Math.PI * 2;
            const x = Math.cos(a) * radius;
            const z = Math.sin(a) * radius;
            verts.push(x, 0, z, 0, 1, 0, 0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
            if (i < segs) {
                idx.push(0, i + 1, i + 2);
            }
        }
        mb.appendVerticesInterleaved(verts);
        mb.appendIndices(idx);
        mb.updateMesh();
        return mb.getMesh();
    }

    private buildBoxStripMesh(w: number, h: number, l: number): RenderMesh {
        const mb = new MeshBuilder([
            { name: "position", components: 3 },
            { name: "normal", components: 3, normalized: true },
            { name: "texture0", components: 2 },
        ]);
        mb.topology = MeshTopology.Triangles;
        mb.indexType = MeshIndexType.UInt16;
        const hw = w * 0.5;
        const hh = h * 0.5;
        const hl = l * 0.5;
        const verts: number[] = [
            -hw, hh, -hl, 0, 1, 0, 0, 0,
             hw, hh, -hl, 0, 1, 0, 1, 0,
             hw, hh,  hl, 0, 1, 0, 1, 1,
            -hw, hh,  hl, 0, 1, 0, 0, 1,
             hw, -hh, -hl, 1, 0, 0, 0, 0,
             hw,  hh, -hl, 1, 0, 0, 0, 1,
             hw,  hh,  hl, 1, 0, 0, 1, 1,
             hw, -hh,  hl, 1, 0, 0, 1, 0,
            -hw, -hh,  hl, -1, 0, 0, 0, 0,
            -hw,  hh,  hl, -1, 0, 0, 0, 1,
            -hw,  hh, -hl, -1, 0, 0, 1, 1,
            -hw, -hh, -hl, -1, 0, 0, 1, 0,
        ];
        const idx: number[] = [
            0, 1, 2, 0, 2, 3,
            4, 5, 6, 4, 6, 7,
            8, 9, 10, 8, 10, 11,
        ];
        mb.appendVerticesInterleaved(verts);
        mb.appendIndices(idx);
        mb.updateMesh();
        return mb.getMesh();
    }

    private activeMeshRoot(id: PedalId): SceneObject | null {
        const cached = this.meshRoots[id];
        if (cached && !isNull(cached)) {
            return cached;
        }
        if (id === "Wah") {
            return this.findEnabledChildByName(this.wahPedal, "CryBabyWahMesh");
        }
        if (id === "FuzzWar") {
            return this.findEnabledChildByName(this.fuzzWarPedal, "FuzzWarRealMesh");
        }
        return this.findEnabledChildByName(this.momentaryDelayPedal, "QuickstepDelayMesh");
    }

    private findEnabledChildByName(parent: SceneObject, name: string): SceneObject | null {
        for (let i = 0; i < parent.getChildrenCount(); i++) {
            const c = parent.getChild(i);
            if (c.name === name && c.enabled) {
                return c;
            }
        }
        return null;
    }

    private walkRmvs(obj: SceneObject, fn: (rmv: RenderMeshVisual) => void): void {
        const rmvs = obj.getComponents("Component.RenderMeshVisual") as RenderMeshVisual[];
        for (let i = 0; i < rmvs.length; i++) {
            fn(rmvs[i]);
        }
        for (let i = 0; i < obj.getChildrenCount(); i++) {
            this.walkRmvs(obj.getChild(i), fn);
        }
    }

    private findSceneObject(name: string): SceneObject | null {
        const count = global.scene.getRootObjectsCount();
        for (let i = 0; i < count; i++) {
            const found = this.findRec(global.scene.getRootObject(i), name);
            if (found) {
                return found;
            }
        }
        return null;
    }

    private findRec(o: SceneObject, name: string): SceneObject | null {
        if (o.name === name) {
            return o;
        }
        for (let i = 0; i < o.getChildrenCount(); i++) {
            const found = this.findRec(o.getChild(i), name);
            if (found) {
                return found;
            }
        }
        return null;
    }

    private clamp01(v: number): number {
        return v < 0 ? 0 : v > 1 ? 1 : v;
    }
}
