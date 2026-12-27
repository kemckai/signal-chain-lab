/**
 * SignalChainLabInteractions — Interactable pinch-select and drag-to-slot on the three pedals.
 * Includes glowing additive target-slot highlight pads during drag and smooth ease-out-back
 * bounce animations when pedals snap into slots on drop or reorder.
 */

import { Interactable } from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable";
import { InteractableManipulation } from "InteractionKit.lspkg/Components/Interaction/InteractableManipulation/InteractableManipulation";
import {
    AABB_SLOT,
    CABLE_LINE_MATERIAL,
    PEDAL_AABB,
    PEDAL_CENTER_Y,
    PedalId,
} from "./SignalChainLabAssetManifest";

interface SnapAnim {
    pedal: SceneObject;
    startLocal: vec3;
    targetLocal: vec3;
    startTime: number;
    duration: number;
}

const SNAP_DURATION_SEC = 0.24;

@component
export class SignalChainLabInteractions extends BaseScriptComponent {
    @input
    wahPedal!: SceneObject;

    @input
    fuzzWarPedal!: SceneObject;

    @input
    momentaryDelayPedal!: SceneObject;

    @input
    slot1!: SceneObject;

    @input
    slot2!: SceneObject;

    @input
    slot3!: SceneObject;

    @input
    dragLiftCm: number = 2.4;

    private onSelect: ((id: PedalId) => void) | null = null;
    private onDropToSlot: ((id: PedalId, slotIndex: number) => void) | null = null;
    private draggingId: PedalId | null = null;
    private hoveredSlot: number = -1;
    private hoveredPedalId: PedalId | null = null;
    private triggerArmedId: PedalId | null = null;
    private selectedId: PedalId | null = null;
    private wired: boolean = false;
    private slotScale: vec3[] = [];
    private slotHighlights: SceneObject[] = [];
    private snapAnims: { [id: string]: SnapAnim } = {};

    onAwake(): void {
        if (
            !this.wahPedal ||
            !this.fuzzWarPedal ||
            !this.momentaryDelayPedal ||
            !this.slot1 ||
            !this.slot2 ||
            !this.slot3
        ) {
            print("SignalChainLabInteractions: required @input not wired.");
            return;
        }
        this.buildPedalHost("Wah", this.wahPedal);
        this.buildPedalHost("FuzzWar", this.fuzzWarPedal);
        this.buildPedalHost("MomentaryDelay", this.momentaryDelayPedal);
        this.buildSlotHost(0, this.slot1);
        this.buildSlotHost(1, this.slot2);
        this.buildSlotHost(2, this.slot3);
        this.createEvent("OnStartEvent").bind(() => this.onStart());
        this.createEvent("UpdateEvent").bind(() => this.onUpdate());
    }

    setIntentHandlers(
        onSelect: (id: PedalId) => void,
        onDropToSlot: (id: PedalId, slotIndex: number) => void
    ): void {
        this.onSelect = onSelect;
        this.onDropToSlot = onDropToSlot;
    }

    placePedals(order: PedalId[], animate: boolean = false): void {
        const slots = this.slotObjects();
        const now = getTime();
        for (let i = 0; i < order.length && i < slots.length; i++) {
            const id = order[i];
            const pedal = this.pedalObject(id);
            const prevWorld = pedal.getTransform().getWorldPosition();
            pedal.setParent(slots[i]);
            const t = pedal.getTransform();
            t.setLocalRotation(quat.quatIdentity());
            const targetY = this.selectedId === id ? 0.4 : 0;
            const targetLocal = new vec3(0, targetY, 0);

            if (animate) {
                const startLocal = slots[i].getTransform().getInvertedWorldTransform().multiplyPoint(prevWorld);
                if (startLocal.distance(targetLocal) > 0.25) {
                    t.setLocalPosition(startLocal);
                    this.snapAnims[id] = {
                        pedal: pedal,
                        startLocal: startLocal,
                        targetLocal: targetLocal,
                        startTime: now,
                        duration: SNAP_DURATION_SEC,
                    };
                    continue;
                }
            }
            delete this.snapAnims[id];
            t.setLocalPosition(targetLocal);
        }
    }

    setSelected(id: PedalId | null): void {
        this.selectedId = id;
        this.applySelectionLift();
    }

    setHoveredSlot(slotIndex: number): void {
        this.hoveredSlot = slotIndex;
        const slots = this.slotObjects();
        for (let i = 0; i < slots.length; i++) {
            const base = this.slotScale[i] ? this.slotScale[i] : slots[i].getTransform().getLocalScale();
            const scale = i === slotIndex ? base.uniformScale(1.06) : base;
            slots[i].getTransform().setLocalScale(scale);
            if (this.slotHighlights[i]) {
                this.slotHighlights[i].enabled = i === slotIndex;
            }
        }
    }

    private onStart(): void {
        if (this.wired) {
            return;
        }
        this.slotScale = [
            this.slot1.getTransform().getLocalScale(),
            this.slot2.getTransform().getLocalScale(),
            this.slot3.getTransform().getLocalScale(),
        ];
        this.slotHighlights = [
            this.createSlotHighlight(this.slot1, "SlotHighlight_0"),
            this.createSlotHighlight(this.slot2, "SlotHighlight_1"),
            this.createSlotHighlight(this.slot3, "SlotHighlight_2"),
        ];
        this.bindPedal("Wah", this.wahPedal);
        this.bindPedal("FuzzWar", this.fuzzWarPedal);
        this.bindPedal("MomentaryDelay", this.momentaryDelayPedal);
        this.bindSlot(0, this.slot1);
        this.bindSlot(1, this.slot2);
        this.bindSlot(2, this.slot3);
        this.wired = true;
    }

    private onUpdate(): void {
        const now = getTime();
        const ids: PedalId[] = ["Wah", "FuzzWar", "MomentaryDelay"];
        for (let i = 0; i < ids.length; i++) {
            const id = ids[i];
            const anim = this.snapAnims[id];
            if (!anim) {
                continue;
            }
            const rawT = Math.max(0, Math.min(1, (now - anim.startTime) / anim.duration));
            if (rawT >= 1) {
                anim.pedal.getTransform().setLocalPosition(anim.targetLocal);
                delete this.snapAnims[id];
                continue;
            }
            // Ease-out back curve with tactile hop arc on Y
            const c1 = 1.70158;
            const c3 = c1 + 1;
            const u = rawT - 1;
            const easeBack = 1 + c3 * u * u * u + c1 * u * u;
            const pos = vec3.lerp(anim.startLocal, anim.targetLocal, easeBack);
            const hopY = Math.sin(rawT * Math.PI) * 1.35;
            anim.pedal.getTransform().setLocalPosition(new vec3(pos.x, pos.y + hopY, pos.z));
        }
    }

    private createSlotHighlight(slot: SceneObject, name: string): SceneObject {
        const obj = global.scene.createSceneObject(name);
        obj.setParent(slot);
        obj.getTransform().setLocalPosition(new vec3(0, 0.25, 0));
        if (CABLE_LINE_MATERIAL) {
            const rmv = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
            const mat = CABLE_LINE_MATERIAL.clone();
            mat.mainPass.blendMode = BlendMode.Add;
            mat.mainPass.depthWrite = false;
            mat.mainPass.twoSided = true;
            mat.mainPass.baseColor = new vec4(0.25, 0.92, 1.0, 0.85);
            rmv.mainMaterial = mat;
            rmv.mesh = this.buildSlotFrameMesh(13.6, 22.0, 0.85);
            rmv.setRenderOrder(16);
        }
        obj.enabled = false;
        return obj;
    }

    private buildSlotFrameMesh(w: number, d: number, border: number): RenderMesh {
        const mb = new MeshBuilder([
            { name: "position", components: 3 },
            { name: "normal", components: 3, normalized: true },
            { name: "texture0", components: 2 },
        ]);
        mb.topology = MeshTopology.Triangles;
        mb.indexType = MeshIndexType.UInt16;
        const hw = w * 0.5;
        const hd = d * 0.5;
        const iw = hw - border;
        const id = hd - border;
        const verts: number[] = [
            // Outer 0..3
            -hw, 0, -hd, 0, 1, 0, 0, 0,
             hw, 0, -hd, 0, 1, 0, 1, 0,
             hw, 0,  hd, 0, 1, 0, 1, 1,
            -hw, 0,  hd, 0, 1, 0, 0, 1,
            // Inner 4..7
            -iw, 0, -id, 0, 1, 0, 0.1, 0.1,
             iw, 0, -id, 0, 1, 0, 0.9, 0.1,
             iw, 0,  id, 0, 1, 0, 0.9, 0.9,
            -iw, 0,  id, 0, 1, 0, 0.1, 0.9,
        ];
        const idx: number[] = [
            0, 1, 5, 0, 5, 4,
            1, 2, 6, 1, 6, 5,
            2, 3, 7, 2, 7, 6,
            3, 0, 4, 3, 4, 7,
        ];
        mb.appendVerticesInterleaved(verts);
        mb.appendIndices(idx);
        mb.updateMesh();
        return mb.getMesh();
    }

    private buildPedalHost(id: PedalId, pedal: SceneObject): void {
        const hostName = id + "Hit";
        let host = this.findChild(pedal, hostName);
        if (!host) {
            host = global.scene.createSceneObject(hostName);
            host.setParent(pedal);
        }
        host.getTransform().setLocalPosition(new vec3(0, PEDAL_CENTER_Y[id], 0));
        this.ensureBoxCollider(host, this.tightHitSize(PEDAL_AABB[id]));
        let interactable = host.getComponent(Interactable.getTypeName()) as Interactable | null;
        if (!interactable) {
            interactable = host.createComponent(Interactable.getTypeName()) as Interactable;
        }
        interactable.targetingMode = 3;
        interactable.enableInstantDrag = true;
        let manipulation = host.getComponent(InteractableManipulation.getTypeName()) as InteractableManipulation | null;
        if (!manipulation) {
            manipulation = host.createComponent(InteractableManipulation.getTypeName()) as InteractableManipulation;
        }
        manipulation.setManipulateRoot(pedal.getTransform());
        manipulation.setCanTranslate(true);
        manipulation.setCanRotate(false);
        manipulation.setCanScale(false);
        manipulation.enableXTranslation = true;
        manipulation.enableYTranslation = false;
        manipulation.enableZTranslation = true;
    }

    private buildSlotHost(index: number, slot: SceneObject): void {
        this.ensureBoxCollider(slot, AABB_SLOT);
        let interactable = slot.getComponent(Interactable.getTypeName()) as Interactable | null;
        if (!interactable) {
            interactable = slot.createComponent(Interactable.getTypeName()) as Interactable;
        }
        interactable.targetingMode = 3;
        interactable.enableInstantDrag = false;
        void index;
    }

    private bindPedal(id: PedalId, pedal: SceneObject): void {
        const host = this.findChild(pedal, id + "Hit");
        if (!host) {
            return;
        }
        const interactable = host.getComponent(Interactable.getTypeName()) as Interactable | null;
        if (!interactable) {
            return;
        }
        interactable.onHoverEnter.add((event) => {
            if (!this.isDirectTarget(event, interactable)) {
                return;
            }
            this.hoveredPedalId = id;
        });
        interactable.onHoverExit.add((event) => {
            if (!this.isDirectTarget(event, interactable)) {
                return;
            }
            if (this.hoveredPedalId === id) {
                this.hoveredPedalId = null;
            }
        });
        interactable.onTriggerStart.add((event) => {
            if (!this.isDirectTarget(event, interactable)) {
                return;
            }
            this.triggerArmedId = id;
        });
        interactable.onDragStart.add((event) => {
            if (!this.isDirectTarget(event, interactable)) {
                return;
            }
            delete this.snapAnims[id];
            this.draggingId = id;
            const t = pedal.getTransform();
            const p = t.getLocalPosition();
            t.setLocalPosition(new vec3(p.x, this.dragLiftCm, p.z));
        });
        interactable.onDragUpdate.add(() => {
            this.setHoveredSlot(this.nearestSlotIndex(pedal));
        });
        interactable.onDragEnd.add(() => {
            const slotIndex = this.nearestSlotIndex(pedal);
            this.draggingId = null;
            this.triggerArmedId = null;
            this.setHoveredSlot(-1);
            if (this.onDropToSlot) {
                this.onDropToSlot(id, slotIndex);
            }
        });
        interactable.onTriggerEnd.add((event) => {
            const armed = this.triggerArmedId === id && this.hoveredPedalId === id;
            this.triggerArmedId = null;
            if (this.draggingId === id) {
                return;
            }
            if (!armed || !this.isDirectTarget(event, interactable)) {
                return;
            }
            if (interactable.hoveringInteractor === 0) {
                return;
            }
            if (this.onSelect) {
                this.onSelect(id);
            }
        });
        interactable.onTriggerEndOutside.add(() => {
            if (this.triggerArmedId === id) {
                this.triggerArmedId = null;
            }
        });
        interactable.onTriggerCanceled.add(() => {
            if (this.triggerArmedId === id) {
                this.triggerArmedId = null;
            }
        });
    }

    private isDirectTarget(event: { target?: Interactable; interactable?: Interactable } | undefined, interactable: Interactable): boolean {
        if (!event) {
            return false;
        }
        return event.target === interactable && event.interactable === interactable;
    }

    private tightHitSize(size: vec3): vec3 {
        return new vec3(size.x * 0.82, size.y * 0.9, size.z * 0.82);
    }

    private bindSlot(index: number, slot: SceneObject): void {
        const interactable = slot.getComponent(Interactable.getTypeName()) as Interactable | null;
        if (!interactable) {
            return;
        }
        interactable.onHoverEnter.add(() => {
            if (this.draggingId !== null) {
                this.setHoveredSlot(index);
            }
        });
        interactable.onHoverExit.add(() => {
            if (this.hoveredSlot === index && this.draggingId === null) {
                this.setHoveredSlot(-1);
            }
        });
    }

    private nearestSlotIndex(pedal: SceneObject): number {
        const pos = pedal.getTransform().getWorldPosition();
        const slots = this.slotObjects();
        let best = 0;
        let bestDist = 1e9;
        for (let i = 0; i < slots.length; i++) {
            const sp = slots[i].getTransform().getWorldPosition();
            const dx = pos.x - sp.x;
            const dz = pos.z - sp.z;
            const dist = Math.sqrt(dx * dx + dz * dz);
            if (dist < bestDist) {
                bestDist = dist;
                best = i;
            }
        }
        return best;
    }

    private applySelectionLift(): void {
        const ids: PedalId[] = ["Wah", "FuzzWar", "MomentaryDelay"];
        for (let i = 0; i < ids.length; i++) {
            const id = ids[i];
            if (this.snapAnims[id]) {
                continue;
            }
            const pedal = this.pedalObject(id);
            const t = pedal.getTransform();
            const p = t.getLocalPosition();
            const y = this.selectedId === id ? 0.4 : 0;
            t.setLocalPosition(new vec3(p.x, y, p.z));
        }
    }

    private ensureBoxCollider(obj: SceneObject, size: vec3): void {
        let collider = obj.getComponent("Physics.ColliderComponent") as ColliderComponent | null;
        if (!collider) {
            collider = obj.createComponent("Physics.ColliderComponent") as ColliderComponent;
        }
        const shape = Shape.createBoxShape();
        shape.size = size;
        collider.shape = shape;
    }

    private findChild(parent: SceneObject, name: string): SceneObject | null {
        for (let i = 0; i < parent.getChildrenCount(); i++) {
            const child = parent.getChild(i);
            if (child.name === name) {
                return child;
            }
        }
        return null;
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

    private slotObjects(): SceneObject[] {
        return [this.slot1, this.slot2, this.slot3];
    }
}
